"""One turn of the call: heard -> thought -> spoken -> performed.

The reply comes from the host model through ``ctx.llm`` (no second credential,
no separate provider config).  It is asked for one JSON object that carries the
spoken words *and* the performance intent - expression, gestures, energy and the
words to lean on - so the avatar's body is directed by the same call that
generates its speech instead of being guessed afterwards.
"""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any

from . import audio, performance, personas, voice

MAX_SPEECH_CHARS = 900


class TurnError(RuntimeError):
    """A turn could not be completed.  Always surfaced, never papered over."""


PERFORM_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "speech": {
            "type": "string",
            "description": "What you say out loud: 1-3 short spoken sentences, no markdown, no lists.",
        },
        "expression": {
            "type": "string",
            "enum": list(performance.EXPRESSIONS),
            "description": "The face you make while saying it.",
        },
        "gestures": {
            "type": "array",
            "items": {"type": "string", "enum": list(performance.GESTURES)},
            "description": "0-3 hand gestures, in the order they should happen. Use few.",
        },
        "energy": {"type": "string", "enum": list(performance.ENERGIES)},
        "emphasis": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Up to 3 single words from `speech` to lean on.",
        },
    },
    "required": ["speech", "expression"],
}

_CONTRACT = (
    "Return one JSON object. `speech` is what a person would SAY out loud on a video call, "
    "not prose for reading. Everything else directs the performance of that speech: your "
    "face (`expression`), up to three hand gestures, how much energy to spend, and up to "
    "three individual words to stress. Keep `speech` under {limit} characters."
).format(limit=MAX_SPEECH_CHARS)

_MARKUP = re.compile(r"[*_`#>|]+")
_SPACES = re.compile(r"\s+")


def clean_speech(text: str) -> str:
    """Turn model output into something a voice can say, without changing it."""
    cleaned = _MARKUP.sub("", text or "")
    cleaned = cleaned.replace("\u2014", ", ").replace("\u2013", ", ")
    cleaned = re.sub(r"^\s*[-•]\s*", "", cleaned, flags=re.MULTILINE)
    cleaned = _SPACES.sub(" ", cleaned).strip()
    cleaned = cleaned.strip("\"' ")
    if cleaned and cleaned[-1] not in ".!?":
        cleaned += "."
    return cleaned


class PresenceEngine:
    def __init__(self, session: "Any") -> None:
        self.session = session

    # --- helpers ----------------------------------------------------------
    def _require_llm(self):
        llm = getattr(self.session, "llm", None)
        if llm is None:
            raise TurnError(
                "the host model is unavailable: Muselet needs a live Hermes session "
                "(ctx.llm). Start the call from a Hermes chat, not from a bare shell."
            )
        return llm

    def _compose_input(self, user_text: str) -> str:
        return (
            f"Conversation so far:\n{self.session.conversation_block()}\n\n"
            f"Them (just now): {user_text}\n\n"
            f"Answer them as {self.session.persona['name']}. One thought, spoken."
        )

    def _perform(self, *, parsed: dict, timings: dict, source: str) -> dict:
        """Synthesise the line, measure it, fit the performance to that audio."""
        speech = clean_speech(str(parsed.get("speech", "")))
        if not speech:
            raise TurnError("the model returned an empty `speech` field")

        synth_started = time.monotonic()
        try:
            wav_path, facts = voice.synthesize(speech, voice=self.session.voice, rate=self.session.rate)
        except voice.SpeechUnavailable as exc:
            raise TurnError(str(exc)) from exc
        timings["synth_ms"] = round((time.monotonic() - synth_started) * 1000, 1)

        plan_started = time.monotonic()
        result = performance.plan_performance(
            speech,
            facts.duration,
            expression=parsed.get("expression"),
            gestures=[g for g in parsed.get("gestures") or [] if isinstance(g, str)],
            energy=parsed.get("energy"),
            emphasised_words=[w for w in parsed.get("emphasis") or [] if isinstance(w, str)],
            turn_index=self.session.turn_count,
        )
        timings["plan_ms"] = round((time.monotonic() - plan_started) * 1000, 1)

        data = wav_path.read_bytes()
        handle = self.session.put_audio(data, facts.as_dict())
        self.session.last_expression = result.expression
        if result.gestures:
            self.session.last_gesture = result.gestures[0]["name"]
        self.session.add_turn("assistant", speech, source=source, handle=handle)

        return {
            "speech": speech,
            "audio_url": f"/api/audio/{handle}.wav",
            "audio": facts.as_dict(),
            "performance": result.as_dict(),
            "timings": timings,
        }

    # --- public -----------------------------------------------------------
    def greeting(self) -> dict:
        """The first thing the avatar says: authored, instant, no model wait."""
        started = time.monotonic()
        line = self.session.persona.get("greeting") or "I'm here."
        parsed = {"speech": line, "expression": "delighted", "gestures": ["wave"], "energy": "up"}
        timings = {"source": "greeting"}
        payload = self._perform(parsed=parsed, timings=timings, source="greeting")
        payload["timings"]["server_ms"] = round((time.monotonic() - started) * 1000, 1)
        self.session.greeted = True
        self.session.record_timing({"kind": "greeting", **payload["timings"],
                                   "first_audio_ms": None, "first_frame_ms": None})
        return payload

    def reply(self, user_text: str) -> dict:
        text = (user_text or "").strip()
        if not text:
            raise TurnError("nothing was heard; say something first")
        llm = self._require_llm()
        started = time.monotonic()
        model_started = time.monotonic()
        try:
            result = llm.complete_structured(
                instructions=f"{personas.system_prompt(self.session.persona)}\n\n{_CONTRACT}",
                input=[{"type": "text", "text": self._compose_input(text)}],
                json_schema=PERFORM_SCHEMA,
                schema_name="muselet.performance",
                purpose="muselet.turn",
                temperature=0.75,
                max_tokens=420,
                timeout=120,
            )
        except TurnError:
            raise
        except Exception as exc:  # the provider's own failure, named as such
            raise TurnError(f"the host model call failed: {exc}") from exc
        model_ms = round((time.monotonic() - model_started) * 1000, 1)

        parsed = getattr(result, "parsed", None)
        if not isinstance(parsed, dict) or not parsed.get("speech"):
            raw = (getattr(result, "text", "") or "")[:400]
            raise TurnError(f"the model did not answer with the performance JSON: {raw!r}")

        self.session.add_turn("user", text)
        timings = {"model_ms": model_ms}
        payload = self._perform(parsed=parsed, timings=timings, source="model")
        payload["timings"]["server_ms"] = round((time.monotonic() - started) * 1000, 1)
        payload["attribution"] = {
            "provider": getattr(result, "provider", ""),
            "model": getattr(result, "model", ""),
        }
        self.session.record_timing({"kind": "turn", **payload["timings"],
                                    "first_audio_ms": None, "first_frame_ms": None})
        return payload

    def hear(self, wav_path: Path) -> dict:
        """Transcribe an utterance.  A silent clip says so; it never invents words."""
        started = time.monotonic()
        facts = audio.measure(str(wav_path))
        if facts.duration < 0.25:
            return {"transcript": "", "empty": True,
                    "reason": "that clip was too short to contain speech",
                    "audio": facts.as_dict(),
                    "timings": {"stt_ms": round((time.monotonic() - started) * 1000, 1)}}
        try:
            heard = voice.transcribe_wav(wav_path)
        except voice.SttUnavailable as exc:
            raise TurnError(str(exc)) from exc
        transcript = (heard.get("text") or "").strip()
        self.session.stt_model = heard.get("model", "")
        timings = {"stt_ms": round((time.monotonic() - started) * 1000, 1),
                   "stt_model_ms": heard.get("ms")}
        if not transcript:
            return {"transcript": "", "empty": True, "reason": "no words detected in that clip",
                    "audio": facts.as_dict(), "timings": timings}
        return {"transcript": transcript, "empty": False, "audio": facts.as_dict(),
                "timings": timings, "model": self.session.stt_model}
