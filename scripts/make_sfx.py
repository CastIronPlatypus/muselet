#!/usr/bin/env python3
"""Generate Muselet's sound cues.

Cues are synthesised here rather than downloaded so the repo owns its assets
and the whole audio path stays offline.  Run with any Python 3:

    python3 scripts/make_sfx.py
"""

from __future__ import annotations

import math
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path(__file__).resolve().parent.parent / "assets" / "sfx"


def envelope(i: int, total: int, attack: float = 0.06, release: float = 0.5) -> float:
    x = i / max(1, total - 1)
    if x < attack:
        return x / attack
    if x > 1 - release:
        return max(0.0, (1 - x) / release)
    return 1.0


def tone(freq: float, seconds: float, gain: float = 0.25, harmonics=(1.0, 0.35, 0.12)) -> list[float]:
    total = int(RATE * seconds)
    out: list[float] = []
    for i in range(total):
        t = i / RATE
        value = 0.0
        for index, weight in enumerate(harmonics, start=1):
            value += weight * math.sin(2 * math.pi * freq * index * t)
        out.append(gain * value * envelope(i, total))
    return out


def silence(seconds: float) -> list[float]:
    return [0.0] * int(RATE * seconds)


def mix(*layers: list[float]) -> list[float]:
    length = max(len(layer) for layer in layers)
    out = [0.0] * length
    for layer in layers:
        for i, sample in enumerate(layer):
            out[i] += sample
    return out


def glide(start: float, end: float, seconds: float, gain: float = 0.22) -> list[float]:
    total = int(RATE * seconds)
    out: list[float] = []
    phase = 0.0
    for i in range(total):
        freq = start + (end - start) * (i / max(1, total - 1))
        phase += 2 * math.pi * freq / RATE
        out.append(gain * math.sin(phase) * envelope(i, total, attack=0.04, release=0.6))
    return out


def write(name: str, samples: list[float]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    frames = b"".join(
        struct.pack("<h", max(-32767, min(32767, int(sample * 32767)))) for sample in samples
    )
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(frames)
    print(f"{path.name:16} {len(samples) / RATE:.2f}s  {path.stat().st_size / 1024:.0f} KiB")


def main() -> None:
    # Connecting: a warm rising third, like two notes of a studio chime.
    write("connect.wav", mix(tone(523.25, 0.16, 0.20), silence(0.10) + tone(783.99, 0.26, 0.20)))
    # Listening: the smallest audible acknowledgement.
    write("listen.wav", tone(880.0, 0.09, 0.10, harmonics=(1.0, 0.2)))
    # Thinking: a low, soft pulse that does not demand attention.
    write("thinking.wav", mix(tone(196.0, 0.22, 0.07), silence(0.06) + tone(261.6, 0.18, 0.05)))
    # Interrupt: a short downward blip, the sound of making room.
    write("interrupt.wav", glide(660.0, 330.0, 0.12, 0.16))
    # Hanging up: a descending fifth, resolved.
    write("hangup.wav", mix(tone(392.0, 0.18, 0.16), silence(0.09) + tone(261.63, 0.34, 0.16)))


if __name__ == "__main__":
    main()
