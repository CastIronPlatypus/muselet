"""Muselet - a live avatar video call inside your Hermes session.

`muselet_call` starts a loopback web surface for one call, hands back a
tokenised URL, and answers turns with the host model (``ctx.llm``) while a local
voice speaks and a parametric avatar performs.  The call lives and dies with
the Hermes process that started it.
"""

from __future__ import annotations

import atexit
import json
import sys
import threading
import webbrowser
from pathlib import Path

_PLUGIN_DIR = Path(__file__).resolve().parent
if str(_PLUGIN_DIR) not in sys.path:
    sys.path.insert(0, str(_PLUGIN_DIR))

from muselet_core import voice as core_voice  # noqa: E402
from muselet_core.server import CallServer, wait_until_ready  # noqa: E402
from muselet_core.session import CallSession  # noqa: E402

_STATE: dict[str, CallServer | None] = {"server": None}


def _shutdown() -> None:
    server = _STATE.get("server")
    if server is not None:
        try:
            server.stop()
        except Exception:  # pragma: no cover - interpreter shutdown
            pass
        _STATE["server"] = None


atexit.register(_shutdown)


def _start(ctx, params: dict) -> dict:
    existing = _STATE.get("server")
    if existing is not None and existing._thread.is_alive():
        return {
            "ok": True,
            "already_running": True,
            "url": existing.url(),
            "detail": "The call is already up; that URL is still live.",
        }

    session = CallSession(ctx.llm, persona_id=params.get("persona") or "muselet")
    if params.get("voice"):
        session.select(voice=str(params["voice"]))
    server = CallServer(session).start()
    wait_until_ready(server)
    _STATE["server"] = server

    checks = core_voice.preflight()
    blocked = [f"{name}: {info['detail']}" for name, info in checks.items() if not info["ok"]]
    if params.get("open_browser", True):
        threading.Thread(target=webbrowser.open, args=(server.url(),), daemon=True).start()
    return {
        "ok": not blocked,
        "url": server.url(),
        "port": server.port,
        "persona": session.selection()["persona"],
        "voice": session.voice,
        "checks": checks,
        "blocked": blocked,
        "detail": ("Call is live. Open the URL, allow camera and microphone, and talk; "
                   "the avatar answers out loud with a lip-synced mouth and gestures."
                   if not blocked else
                   "The call started, but these prerequisites are missing: " + "; ".join(blocked)),
    }


def _status() -> dict:
    server = _STATE.get("server")
    if server is None or not server._thread.is_alive():
        return {"ok": True, "running": False, "detail": "No call is running."}
    return {
        "ok": True,
        "running": True,
        "url": server.url(),
        "port": server.port,
        "voice": server.session.voice,
        "persona": server.session.selection()["persona"],
        "metrics": server.session.metrics(),
    }


def _handle(params: dict, **_kwargs) -> str:
    action = str(params.get("action") or "start").lower()
    if action in ("start", "open", "call"):
        return json.dumps(_start(_CURRENT_CTX, params))
    if action == "status":
        return json.dumps(_status())
    if action in ("stop", "hangup", "end"):
        _shutdown()
        return json.dumps({"ok": True, "detail": "Call ended."})
    return json.dumps({"ok": False, "error": f"unknown action '{action}' (start|status|stop)"})


SCHEMA = {
    "name": "muselet_call",
    "description": (
        "Start, inspect or end a live avatar video call. Muselet opens a local web call "
        "where the user talks into their microphone, hears the answer in a local voice, and "
        "watches an expressive avatar lip-sync and gesture as it speaks. Use action='start' "
        "and give the user the returned URL."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "action": {"type": "string", "enum": ["start", "status", "stop"],
                       "description": "start a call (default), check it, or end it"},
            "persona": {"type": "string",
                        "description": "persona id to open with (muselet, sonny, iris, marrow, rae, wren)"},
            "voice": {"type": "string",
                      "description": "macOS system voice name to open with, e.g. Karen or Moira"},
            "open_browser": {"type": "boolean",
                             "description": "open the call in the default browser (default true)"},
        },
        "required": [],
    },
}

_CURRENT_CTX = None


def register(ctx) -> None:
    global _CURRENT_CTX
    _CURRENT_CTX = ctx
    ctx.register_tool(name="muselet_call", toolset="muselet", schema=SCHEMA, handler=_handle)

    def command(raw: str) -> str:
        argument = (raw or "").strip().lower()
        if argument in ("stop", "end", "hangup"):
            _shutdown()
            return "Call ended."
        if argument in ("status", "stats"):
            state = _status()
            if not state.get("running"):
                return "No call is running."
            metrics = state["metrics"]
            return (f"Call live at {state['url']} - {metrics['turns']} turns, "
                    f"{metrics['duration_s']}s, mean server {metrics['mean'].get('server_ms')} ms.")
        result = _start(ctx, {"persona": argument} if argument else {})
        tail = "" if result["ok"] else "\n\nMISSING: " + "; ".join(result["blocked"])
        return f"Call live: {result['url']}\n{result['detail']}{tail}"

    ctx.register_command(name="muselet", handler=command,
                         description="Start a live avatar video call (voice + lip-synced avatar).",
                         args_hint="[persona|status|stop]")
