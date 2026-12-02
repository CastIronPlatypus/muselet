"""Speech in and speech out, all local.

Out: the macOS ``say`` binary renders the reply into an AIFF, ``ffmpeg`` turns
it into a browser-playable WAV, and the file is measured so the performance
timeline is fitted to the audio that will actually be heard.

In: a long-lived worker process (``tools/stt_worker.py``) keeps mlx-whisper
warm and answers one JSON line per request.  If the worker or its virtualenv is
missing this module raises ``SttUnavailable`` naming the exact command to run —
it never returns an empty transcript and pretends it heard nothing.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from dataclasses import dataclass
from pathlib import Path

from . import audio

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
STT_VENV = PLUGIN_ROOT / ".stt-venv"
STT_PYTHON = STT_VENV / "bin" / "python"
STT_WORKER = PLUGIN_ROOT / "tools" / "stt_worker.py"
STT_CACHE = PLUGIN_ROOT / ".stt-cache"
STT_MODEL = os.environ.get("MUSELET_STT_MODEL", "mlx-community/whisper-base.en-mlx")

SETUP_STT = "bash scripts/setup_stt.sh"


class SttUnavailable(RuntimeError):
    """Raised when offline transcription cannot run.  Never swallowed."""


class SpeechUnavailable(RuntimeError):
    """Raised when local synthesis cannot run (no say/ffmpeg, bad voice)."""


@dataclass
class Voice:
    name: str
    language: str
    sample: str

    def as_dict(self) -> dict:
        return {"name": self.name, "language": self.language, "sample": self.sample}


_VOICE_LINE = re.compile(r"^(?P<name>.+?)\s{2,}(?P<lang>[a-z]{2,3}[-_][A-Za-z]{2,4})\s+#\s*(?P<sample>.*)$")


def list_voices() -> list[Voice]:
    """Parse ``say -v '?'`` into a voice catalogue, deduplicated."""
    binary = shutil.which("say")
    if not binary:
        raise SpeechUnavailable("macOS `say` is not on PATH; voice output needs it.")
    try:
        raw = subprocess.run([binary, "-v", "?"], capture_output=True, text=True, timeout=20)
    except subprocess.SubprocessError as exc:  # pragma: no cover - environment
        raise SpeechUnavailable(f"`say -v ?` failed: {exc}") from exc
    seen: set[tuple[str, str]] = set()
    voices: list[Voice] = []
    for line in raw.stdout.splitlines():
        match = _VOICE_LINE.match(line.rstrip())
        if not match:
            continue
        name = match.group("name").strip()
        language = match.group("lang").replace("_", "-")
        key = (name, language)
        if key in seen:
            continue
        seen.add(key)
        voices.append(Voice(name=name, language=language, sample=match.group("sample").strip()))
    voices.sort(key=lambda v: (not v.language.startswith("en"), v.language, v.name))
    return voices


def voice_exists(name: str) -> bool:
    return any(v.name == name for v in list_voices())


def synthesize(text: str, *, voice: str, rate: int = 175) -> tuple[Path, audio.AudioFacts]:
    """Render *text* to a WAV with the system voice and measure it."""
    say_binary = shutil.which("say")
    ffmpeg = shutil.which("ffmpeg")
    if not say_binary:
        raise SpeechUnavailable("macOS `say` is not on PATH; voice output needs it.")
    if not ffmpeg:
        raise SpeechUnavailable("`ffmpeg` is not on PATH (brew install ffmpeg); WAV transcoding needs it.")

    workdir = Path(tempfile.mkdtemp(prefix="muselet-voice-"))
    aiff = workdir / "reply.aiff"
    wav = workdir / "reply.wav"
    # Plain AIFF output: `say` rejects an explicit --data-format here, and
    # ffmpeg normalises the sample rate for the browser a moment later anyway.
    command = [say_binary, "-v", voice, "-r", str(int(rate)), "-o", str(aiff), "--", text]
    done = subprocess.run(command, capture_output=True, text=True, timeout=120)
    if done.returncode != 0:
        detail = (done.stderr or done.stdout or "").strip()
        raise SpeechUnavailable(f"`say -v {voice}` failed ({done.returncode}): {detail}")
    if not aiff.exists() or aiff.stat().st_size == 0:
        raise SpeechUnavailable(f"`say -v {voice}` produced no audio; check the voice name with `say -v '?'`.")

    convert = [ffmpeg, "-y", "-loglevel", "error", "-i", str(aiff),
               "-ac", "1", "-ar", "22050", "-acodec", "pcm_s16le", str(wav)]
    done = subprocess.run(convert, capture_output=True, text=True, timeout=120)
    if done.returncode != 0 or not wav.exists():
        raise SpeechUnavailable(f"ffmpeg could not transcode the voice track: {(done.stderr or '').strip()[:300]}")
    return wav, audio.measure(str(wav))


def stt_ready() -> tuple[bool, str]:
    """Is the offline recogniser installed?  Returns (ready, why-not)."""
    if not STT_PYTHON.exists():
        return False, f"offline recogniser not installed — run: {SETUP_STT}"
    if not STT_WORKER.exists():
        return False, f"missing {STT_WORKER}"
    try:
        probe = subprocess.run([str(STT_PYTHON), "-c", "import mlx_whisper"],
                               capture_output=True, text=True, timeout=60)
    except subprocess.SubprocessError as exc:
        return False, f"offline recogniser probe failed: {exc}"
    if probe.returncode != 0:
        tail = (probe.stderr or "").strip().splitlines()[-1:] or ["import mlx_whisper failed"]
        return False, f"offline recogniser broken ({tail[0]}) — rerun: {SETUP_STT}"
    return True, ""


class _SttWorker:
    """One warm mlx-whisper process, spoken to over stdin/stdout JSON lines."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._process: subprocess.Popen[str] | None = None

    def _spawn(self) -> subprocess.Popen[str]:
        ready, why = stt_ready()
        if not ready:
            raise SttUnavailable(why)
        env = dict(os.environ)
        env["HF_HOME"] = str(STT_CACHE)
        env["MUSELET_STT_MODEL"] = STT_MODEL
        env["TOKENIZERS_PARALLELISM"] = "false"
        process = subprocess.Popen(
            [str(STT_PYTHON), str(STT_WORKER)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, bufsize=1, env=env, cwd=str(PLUGIN_ROOT),
        )
        process.stdout.readline()  # the worker prints {"ready": true} once warm
        return process

    def transcribe(self, wav_path: Path) -> dict:
        with self._lock:
            if self._process is None or self._process.poll() is not None:
                self._process = self._spawn()
            assert self._process.stdin and self._process.stdout
            payload = json.dumps({"wav": str(wav_path)}) + "\n"
            try:
                self._process.stdin.write(payload)
                self._process.stdin.flush()
                reply = self._process.stdout.readline()
            except (BrokenPipeError, OSError) as exc:
                self._process = None
                raise SttUnavailable(f"offline recogniser stopped: {exc}") from exc
            if not reply:
                stderr = ""
                if self._process and self._process.stderr:
                    stderr = (self._process.stderr.read() or "").strip()[-400:]
                self._process = None
                raise SttUnavailable(f"offline recogniser returned nothing. {stderr}".strip())
            data = json.loads(reply)
            if "error" in data:
                raise SttUnavailable(f"offline recogniser error: {data['error']}")
            return data

    def close(self) -> None:
        with self._lock:
            if self._process and self._process.poll() is None:
                try:
                    if self._process.stdin:
                        self._process.stdin.close()
                    self._process.terminate()
                except OSError:  # pragma: no cover - shutdown race
                    pass
            self._process = None


_WORKER = _SttWorker()


def transcribe_wav(wav_path: Path) -> dict:
    """Transcribe a WAV file and report the model actually used."""
    result = _WORKER.transcribe(wav_path)
    result.setdefault("model", STT_MODEL)
    return result


def close_stt() -> None:
    _WORKER.close()


_PREFLIGHT: dict[str, object] = {"at": 0.0, "checks": None}
_PREFLIGHT_TTL = 120.0


def preflight(*, fresh: bool = False) -> dict:
    """Everything the call needs locally, with the exact remedy for each gap.

    Warming the recogniser costs seconds, so a successful result is cached for a
    couple of minutes; a failing result is never cached, because it is the thing
    the user is about to fix.
    """
    cached = _PREFLIGHT["checks"]
    if not fresh and cached is not None and (time.monotonic() - float(_PREFLIGHT["at"])) < _PREFLIGHT_TTL:
        return dict(cached)  # type: ignore[arg-type]

    checks: dict[str, dict] = {}
    checks["say"] = {"ok": shutil.which("say") is not None,
                     "detail": "macOS voice output" if shutil.which("say") else "missing `say`"}
    checks["ffmpeg"] = {"ok": shutil.which("ffmpeg") is not None,
                        "detail": "audio transcoding" if shutil.which("ffmpeg") else
                        "missing ffmpeg — brew install ffmpeg"}
    ready, why = stt_ready()
    checks["stt"] = {"ok": ready, "detail": "offline mlx-whisper" if ready else why}
    checks["python"] = {"ok": True, "detail": sys.version.split()[0]}
    if all(info["ok"] for info in checks.values()):
        _PREFLIGHT["at"] = time.monotonic()
        _PREFLIGHT["checks"] = dict(checks)
    return checks
