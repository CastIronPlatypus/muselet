#!/usr/bin/env python3
"""Run the call surface without a Hermes session, for development only.

This is a *test harness*, not a product path: it starts the same HTTP server,
the same presence engine, the same voice and the same page, but answers turns
with a scripted reply instead of calling a model.  The plugin itself has no
scripted path — `muselet_call` always goes through `ctx.llm` and fails loudly
when there is no host model.

    python3 scripts/harness.py --port 8760 --token devtoken
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from muselet_core.server import CallServer  # noqa: E402
from muselet_core.session import CallSession  # noqa: E402


class ScriptedLlm:
    """Stands in for ctx.llm: same result shape, no provider call."""

    class Result:
        def __init__(self, parsed):
            self.parsed = parsed
            self.text = str(parsed)
            self.provider = "harness"
            self.model = "scripted/harness-reply"

    REPLIES = [
        {"speech": "Right, so this is me actually talking. My mouth is fitted to the audio you're hearing, "
                   "not to a guess about the words.",
         "expression": "delighted", "gestures": ["open_both", "nod"], "energy": "up",
         "emphasis": ["mouth"]},
        {"speech": "Ask me anything you'd ask a person on a call. I keep the thread, and I keep my hands busy "
                   "while I think.",
         "expression": "curious", "gestures": ["offer", "chin_think"], "energy": "normal",
         "emphasis": ["anything"]},
        {"speech": "That's the whole trick: one timeline drives the voice and the body at the same time.",
         "expression": "focused", "gestures": ["point_up"], "energy": "normal", "emphasis": ["one"]},
    ]

    def __init__(self):
        self.index = 0

    def complete_structured(self, **_kwargs):
        reply = self.REPLIES[self.index % len(self.REPLIES)]
        self.index += 1
        return self.Result(reply)

    def complete(self, **_kwargs):  # pragma: no cover - parity with ctx.llm
        return self.Result({"speech": "Hello."})


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8760)
    parser.add_argument("--token", default="devtoken")
    parser.add_argument("--persona", default="muselet")
    args = parser.parse_args()

    session = CallSession(ScriptedLlm(), persona_id=args.persona)
    session.token = args.token
    server = CallServer(session, port=args.port).start()
    print(f"harness call live: {server.url()}", flush=True)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        server.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
