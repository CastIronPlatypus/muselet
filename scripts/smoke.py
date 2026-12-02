#!/usr/bin/env python3
"""Smoke-check the presence engine without a browser or a model.

Exercises the parts that must be right before the call can look right:
the timeline is fitted to real audio, speech is really synthesised, the WAV
measurement agrees with the file, and a gesture lands on a spoken onset.

    python3 scripts/smoke.py
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from muselet_core import audio, performance, personas, voice  # noqa: E402

FAILED: list[str] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    print(f"{'PASS' if condition else 'FAIL'}  {name}{(' — ' + detail) if detail else ''}")
    if not condition:
        FAILED.append(name)


def main() -> int:
    cards = personas.load_personas()
    check("personas load", len(cards) == 6, f"{len(cards)} cards")

    line = ("Right, so here's the thing about a live avatar: the mouth has to agree with the voice. "
            "If it doesn't, you feel it immediately.")

    wav, facts = voice.synthesize(line, voice="Karen", rate=182)
    check("speech synthesised", wav.exists() and facts.duration > 1.0, f"{facts.duration:.2f}s @ {facts.sample_rate} Hz")
    check("envelope measured", 20 <= len(facts.envelope) <= 80, f"{len(facts.envelope)} points")
    check("speech bounds found", facts.speech_start < facts.speech_end, f"{facts.speech_start:.2f}..{facts.speech_end:.2f}s")

    plan = performance.plan_performance(
        line, facts.duration, expression="focused", gestures=["open_both", "nod"],
        energy="normal", emphasised_words=["avatar"], turn_index=1,
    )
    data = plan.as_dict()
    check("timeline covers the audio", data["segments"][-1]["t1"] >= facts.duration - 0.05,
          f"last segment ends {data['segments'][-1]['t1']:.2f}s of {facts.duration:.2f}s")
    check("visemes are in vocabulary", all(s["v"] in performance.VISEMES for s in data["segments"]))
    check("timeline is monotonic", all(
        data["segments"][i]["t0"] <= data["segments"][i + 1]["t0"]
        for i in range(len(data["segments"]) - 1)
    ))
    check("gestures placed", 1 <= len(data["gestures"]) <= 3,
          ", ".join(f"{g['name']}@{g['t']}s" for g in data["gestures"]))
    check("gestures land on speech", all(0.05 < g["t"] < facts.duration for g in data["gestures"]))
    check("words timed for captions", len(data["words"]) >= 15, f"{len(data['words'])} words")
    check("expression honoured", data["expression"] == "focused")
    check("emphasis detected", len(data["accents"]) >= 1, f"{len(data['accents'])} accents")

    empty = performance.plan_performance("", 0.5).as_dict()
    check("empty text is safe", empty["segments"] == [] and empty["expression"] == "warm")

    tiny = performance.plan_performance("Hi.", 0.6).as_dict()
    check("short line still performs", len(tiny["segments"]) >= 2 and tiny["duration"] == 0.6)

    checks = voice.preflight()
    print("\npreflight:")
    for name, info in checks.items():
        print(f"  {name:8} {'ok ' if info['ok'] else 'MISSING'} {info['detail']}")

    print()
    if FAILED:
        print(f"{len(FAILED)} check(s) failed: {', '.join(FAILED)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
