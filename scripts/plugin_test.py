#!/usr/bin/env python3
"""Headless proof that the plugin wiring works without a Hermes REPL.

Registers the real plugin against a stub Hermes context (a recorded tool and
command, and a stub ``ctx.llm`` that returns a valid performance object), then
drives the live call server over HTTP: health, session, a whole turn, the reply
audio, status, and shutdown.

Run with the Hermes interpreter so the real dependencies are present:

    /Users/jeff/.hermes/tools/python-3.14.9+20261021-darwin-arm64/bin/python3 scripts/plugin_test.py

Exits non-zero and names the failing check; nothing is swallowed.
"""

from __future__ import annotations

import importlib.util
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
FAILS: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  — {detail}" if detail else ""))
    if not ok:
        FAILS.append(name)


class StubLlm:
    """Stands in for ctx.llm, answering the way the host model has to."""

    def complete_structured(self, **kwargs):
        speech = ("Right, so this is the real path. The plugin started a call server inside "
                  "a Hermes session and answered through the host model.")
        return SimpleNamespace(
            parsed={"speech": speech, "expression": "warm", "gestures": ["offer", "nod"],
                    "energy": "normal", "emphasis": ["real", "call"]},
            text=json.dumps({"speech": speech}),
            provider="stub",
            model="stub/plugin-test",
        )


class StubCtx:
    def __init__(self):
        self.llm = StubLlm()
        self.tools: dict[str, dict] = {}
        self.commands: dict[str, dict] = {}

    def register_tool(self, **kwargs):
        self.tools[kwargs["name"]] = kwargs

    def register_command(self, **kwargs):
        self.commands[kwargs["name"]] = kwargs


def http(url: str, token: str, method: str = "GET", body: bytes | None = None,
         content_type: str = "application/json", origin: str | None = None) -> tuple[int, bytes]:
    request = urllib.request.Request(url, data=body, method=method)
    request.add_header("X-Muselet-Token", token)
    request.add_header("Content-Type", content_type)
    if origin:
        request.add_header("Origin", origin)
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def main() -> int:
    spec = importlib.util.spec_from_file_location("muselet_plugin", ROOT / "__init__.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)

    ctx = StubCtx()
    module.register(ctx)
    check("register() adds the tool", "muselet_call" in ctx.tools,
          json.dumps(sorted(ctx.tools)))
    check("register() adds the command", "muselet" in ctx.commands, json.dumps(sorted(ctx.commands)))

    handler = ctx.tools["muselet_call"]["handler"]
    started = json.loads(handler({"action": "start", "open_browser": False}))
    check("start returns a url", bool(started.get("url")), started.get("detail", ""))
    check("start reports no blocked prerequisites", not started.get("blocked"),
          "; ".join(started.get("blocked") or []) or "all ok")
    if not started.get("url"):
        return 1

    url = started["url"]
    token = url.split("t=", 1)[1].split("&", 1)[0]
    base = url.split("?", 1)[0].rstrip("/")

    status, payload = http(f"{base}/api/health", token)
    health = json.loads(payload)
    check("health answers with checks", status == 200 and bool(health.get("checks")),
          json.dumps(sorted(health.get("checks", {}))))
    check("health reports the host model", health.get("checks", {}).get("model", {}).get("ok") is True)

    status, payload = http(f"{base}/api/session", token)
    check("session lists personas", status == 200 and len(json.loads(payload)["personas"]) >= 6,
          json.dumps([p["id"] for p in json.loads(payload)["personas"]][:6]))

    status, _ = http(f"{base}/api/session", "wrong-token")
    check("wrong token is refused", status == 403, str(status))

    status, _ = http(f"{base}/api/session", token, origin="http://evil.example")
    check("foreign origin is refused", status == 403, str(status))

    status, payload = http(f"{base}/api/turn", token, "POST", json.dumps({"text": "how does this work"}).encode())
    check("a turn answers", status == 200, payload[:160].decode(errors="replace"))
    if status != 200:
        return 1
    reply = json.loads(payload)
    check("reply carries speech", bool(reply.get("speech")), reply.get("speech", "")[:80])
    check("reply carries a viseme timeline",
          bool(reply.get("performance", {}).get("segments")), str(len(reply.get("performance", {}).get("segments", []))))
    check("reply carries gestures", bool(reply.get("performance", {}).get("gestures")),
          json.dumps([g["name"] for g in reply.get("performance", {}).get("gestures", [])]))
    timeline_end = reply.get("performance", {}).get("duration")
    audio_duration = reply.get("audio", {}).get("duration")
    check("timeline is fitted to the audio",
          bool(timeline_end) and bool(audio_duration) and abs(timeline_end - audio_duration) < 0.5,
          f"timeline {timeline_end}s vs audio {audio_duration}s")

    status, audio = http(f"{base}{reply['audio_url']}", token)
    check("reply audio is served", status == 200 and audio[:4] == b"RIFF", f"{status} {len(audio)} bytes")

    status, payload = http(f"{base}/api/status" if False else f"{base}/api/metrics", token)
    metrics = json.loads(payload)
    check("metrics recorded the turn", metrics.get("turns", 0) >= 1, json.dumps(metrics.get("mean", {})))

    stopped = json.loads(handler({"action": "status"}))
    check("status sees the running call", stopped.get("running") is True, stopped.get("url", ""))
    ended = json.loads(handler({"action": "stop"}))
    check("stop ends the call", ended.get("ok") is True, ended.get("detail", ""))

    print(f"\n{len(FAILS)} failing" if FAILS else "\nall checks passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
