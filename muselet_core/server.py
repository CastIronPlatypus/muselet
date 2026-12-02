"""The loopback surface of the call.

Bound to 127.0.0.1 on an ephemeral port.  Every request needs the per-call
token that the tool result handed out, and a browser that reports a foreign
Origin is refused, so another page cannot drive the avatar even on the same
machine.  Static files come from this plugin's own ``web/`` directory and are
resolved under it - no traversal, no directory listing.
"""

from __future__ import annotations

import json
import mimetypes
import tempfile
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import performance, personas, voice
from .presence import PresenceEngine, TurnError
from .session import CallSession

ROOT = Path(__file__).resolve().parent.parent
WEB_ROOT = ROOT / "web"
ASSET_ROOT = ROOT / "assets"
MAX_UPLOAD = 20 * 1024 * 1024


class MuseletHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], session: CallSession) -> None:
        super().__init__(address, MuseletHandler)
        self.session = session
        self.engine = PresenceEngine(session)


class MuseletHandler(BaseHTTPRequestHandler):
    server_version = "Muselet"
    protocol_version = "HTTP/1.1"

    # --- plumbing ---------------------------------------------------------
    def log_message(self, fmt: str, *args) -> None:  # noqa: A003 - stdlib hook
        return  # the page is the UI; the terminal does not need a request log

    @property
    def session(self) -> CallSession:
        return self.server.session  # type: ignore[attr-defined]

    @property
    def engine(self) -> PresenceEngine:
        return self.server.engine  # type: ignore[attr-defined]

    def _cookie_token(self) -> str:
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            name, _, value = part.strip().partition("=")
            if name == "muselet_token":
                return value
        return ""

    def _authorised(self) -> bool:
        parsed = urlparse(self.path)
        supplied = self.headers.get("X-Muselet-Token")
        if not supplied:
            values = parse_qs(parsed.query).get("t")
            supplied = values[0] if values else ""
        if not supplied:
            # The page's own subresources (css/js/wav) carry the call cookie that
            # GET / sets once, so the token never has to be rewritten into HTML.
            supplied = self._cookie_token()
        if supplied != self.session.token:
            return False
        origin = self.headers.get("Origin")
        if origin:
            port = self.server.server_address[1]
            allowed = {f"http://127.0.0.1:{port}", f"http://localhost:{port}"}
            if origin not in allowed:
                return False
        return True

    def _send(self, status: int, body: bytes, content_type: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        # One request per connection: a browser that aborts a media load mid-body
        # would otherwise leave the next pipelined request line prefixed with the
        # unread bytes (visible as "Unsupported method ('{}GET')").
        self.send_header("Connection", "close")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.close_connection = True
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status: int, payload: dict) -> None:
        self._send(status, json.dumps(payload).encode("utf-8"), "application/json; charset=utf-8")

    def _error(self, status: int, message: str, **extra) -> None:
        self._json(status, {"error": message, **extra})

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_UPLOAD:
            raise ValueError("expected a JSON body")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8") or "{}")

    def _file(self, root: Path, relative: str, extra: dict | None = None) -> None:
        target = (root / relative.lstrip("/")).resolve()
        if root not in target.parents and target != root:
            self._error(404, "not found")
            return
        if not target.is_file():
            self._error(404, "not found")
            return
        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if content_type.endswith("javascript"):
            content_type = "text/javascript; charset=utf-8"
        elif content_type.startswith("text/"):
            content_type += "; charset=utf-8"
        self._send(200, target.read_bytes(), content_type, extra)

    # --- routes -----------------------------------------------------------
    def do_HEAD(self) -> None:  # noqa: N802 - stdlib hook
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802 - stdlib hook
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/favicon.ico":
            # Browsers ask for this unconditionally; the page links an SVG icon.
            self._send(204, b"", "image/x-icon")
            return
        if path in ("/", "/index.html") or path.startswith("/web/") or path.startswith("/assets/"):
            # Static shell only: it holds no call data, and the page must be able to
            # load its own css/js before it has the token in hand.  Every /api/
            # route below still requires the token.
            try:
                if path in ("/", "/index.html"):
                    self._file(WEB_ROOT, "index.html")
                elif path.startswith("/web/"):
                    self._file(WEB_ROOT, path[len("/web/"):])
                else:
                    self._file(ASSET_ROOT, path[len("/assets/"):])
            except Exception as exc:  # pragma: no cover - diagnostics
                traceback.print_exc()
                self._error(500, f"{exc.__class__.__name__}: {exc}")
            return
        if not self._authorised():
            self._error(403, "missing or wrong call token")
            return
        try:
            if path == "/api/ping":
                self._json(200, {"ok": True})
            elif path == "/api/health":
                self._health()
            elif path == "/api/session":
                self._json(200, {"session": self.session.selection(),
                                 "greeted": self.session.greeted,
                                 "personas": [{k: c.get(k) for k in
                                               ("id", "name", "tagline", "accent", "palette", "voice")}
                                              for c in personas.load_personas()]})
            elif path == "/api/voices":
                voices = [v.as_dict() for v in voice.list_voices()]
                self._json(200, {"voices": voices,
                                 "selected": self.session.voice,
                                 "rate": self.session.rate})
            elif path == "/api/personas":
                self._json(200, {"personas": personas.load_personas()})
            elif path == "/api/metrics":
                self._json(200, self.session.metrics())
            elif path.startswith("/api/audio/"):
                handle = path[len("/api/audio/"):].removesuffix(".wav")
                data = self.session.get_audio(handle)
                if data is None:
                    self._error(404, "that audio is gone (the call keeps the last few replies)")
                    return
                self._send(200, data, "audio/wav")
            elif path == "/api/vocabulary":
                self._json(200, {"visemes": list(performance.VISEMES),
                                 "expressions": list(performance.EXPRESSIONS),
                                 "gestures": list(performance.GESTURES),
                                 "energies": list(performance.ENERGIES)})
            else:
                self._error(404, "no such endpoint")
        except voice.SpeechUnavailable as exc:
            self._error(503, str(exc))
        except Exception as exc:  # pragma: no cover - diagnostics
            traceback.print_exc()
            self._error(500, f"{exc.__class__.__name__}: {exc}")

    def do_POST(self) -> None:  # noqa: N802 - stdlib hook
        if not self._authorised():
            self._error(403, "missing or wrong call token")
            return
        path = urlparse(self.path).path
        try:
            if path == "/api/greeting":
                self._json(200, self.engine.greeting())
            elif path == "/api/turn":
                body = self._read_json()
                self._json(200, self.engine.reply(str(body.get("text", ""))))
            elif path == "/api/audio":
                self._utterance()
            elif path == "/api/select":
                body = self._read_json()
                selection = self.session.select(
                    persona_id=body.get("persona") or None,
                    voice=body.get("voice") or None,
                    rate=int(body["rate"]) if body.get("rate") else None,
                )
                self._json(200, {"session": selection})
            elif path == "/api/interrupt":
                self.session.interrupted += 1
                self._json(200, {"ok": True, "interrupts": self.session.interrupted})
            elif path == "/api/timing":
                body = self._read_json()
                measured = {k: body.get(k) for k in
                            ("first_audio_ms", "first_frame_ms", "fps", "mouth_ms")}
                self.session.record_timing({**measured, "kind": "client"})
                self._json(200, self.session.metrics())
            elif path == "/api/end":
                self.session.end()
                self._json(200, {"ok": True, "metrics": self.session.metrics()})
            else:
                self._error(404, "no such endpoint")
        except TurnError as exc:
            self._error(502, str(exc))
        except ValueError as exc:
            self._error(400, str(exc))
        except Exception as exc:  # pragma: no cover - diagnostics
            traceback.print_exc()
            self._error(500, f"{exc.__class__.__name__}: {exc}")

    # --- handlers ---------------------------------------------------------
    def _health(self) -> None:
        checks = voice.preflight()
        llm_ready = getattr(self.session, "llm", None) is not None
        checks["model"] = {"ok": llm_ready,
                           "detail": "host Hermes model via ctx.llm" if llm_ready else
                           "no Hermes model in this process"}
        payload = {
            "ok": all(v["ok"] for v in checks.values()),
            "checks": checks,
            "session": self.session.id,
            "personas": len(personas.load_personas()),
            "voices": len(voice.list_voices()),
            "gestures": list(performance.GESTURES),
            "expressions": list(performance.EXPRESSIONS),
        }
        self._json(200, payload)

    def _utterance(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_UPLOAD:
            self._error(400, f"audio upload must be 1..{MAX_UPLOAD} bytes")
            return
        payload = self.rfile.read(length)
        suffix = ".wav" if payload[:4] == b"RIFF" else ".webm"
        handle = tempfile.NamedTemporaryFile(prefix="muselet-heard-", suffix=suffix, delete=False)
        try:
            handle.write(payload)
            handle.close()
            if suffix != ".wav":
                raise ValueError("expected a 16-bit PCM WAV upload from the page")
            result = self.engine.hear(Path(handle.name))
        finally:
            Path(handle.name).unlink(missing_ok=True)
        self._json(200, result)


class CallServer:
    """Owns the listening socket and its thread for one call."""

    def __init__(self, session: CallSession, *, port: int = 0) -> None:
        self.session = session
        self.httpd = MuseletHTTPServer(("127.0.0.1", port), session)
        self.session.port = self.httpd.server_address[1]
        self._thread = threading.Thread(target=self.httpd.serve_forever, name="muselet-http", daemon=True)

    @property
    def port(self) -> int:
        return int(self.httpd.server_address[1])

    def url(self, *, with_token: bool = True) -> str:
        base = f"http://127.0.0.1:{self.port}/"
        return f"{base}?t={self.session.token}" if with_token else base

    def start(self) -> "CallServer":
        self._thread.start()
        return self

    def stop(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        voice.close_stt()


def wait_until_ready(server: CallServer, timeout: float = 5.0) -> None:
    """Poll the health endpoint until the socket answers (no banner trust)."""
    import urllib.error
    import urllib.request

    deadline = time.monotonic() + timeout
    last = ""
    while time.monotonic() < deadline:
        try:
            # Readiness is the socket answering, not the expensive preflight:
            # warming the recogniser must not decide whether the call exists.
            request = urllib.request.Request(f"http://127.0.0.1:{server.port}/api/ping",
                                             headers={"X-Muselet-Token": server.session.token})
            with urllib.request.urlopen(request, timeout=1.0) as response:
                if response.status == 200:
                    return
                last = f"status {response.status}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            last = str(exc)
        time.sleep(0.05)
    raise RuntimeError(f"the call server never became ready on port {server.port}: {last}")
