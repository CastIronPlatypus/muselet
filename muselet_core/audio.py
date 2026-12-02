"""Read and measure WAV audio without numpy.

The presence engine needs three facts about the audio it just synthesised:
how long it is (the timeline is fitted to it), where the loud parts are (so
gesture accents land on speech and not on silence) and a coarse loudness
envelope the page can compare against its own analyser.  A plain RIFF parser
over ``wave`` covers every file ``say`` + ``ffmpeg`` produce here.
"""

from __future__ import annotations

import array
import math
import wave
from dataclasses import dataclass


@dataclass
class AudioFacts:
    duration: float
    sample_rate: int
    channels: int
    envelope: list[float]
    speech_start: float
    speech_end: float
    mean_level: float

    def as_dict(self) -> dict:
        return {
            "duration": round(self.duration, 3),
            "sample_rate": self.sample_rate,
            "speech_start": round(self.speech_start, 3),
            "speech_end": round(self.speech_end, 3),
            "mean_level": round(self.mean_level, 3),
            "envelope": [round(v, 3) for v in self.envelope],
        }


def measure(path: str, hop_seconds: float = 0.02, envelope_points: int = 64) -> AudioFacts:
    """Measure a 16-bit PCM WAV.  Raises on anything else: no silent guessing."""
    with wave.open(path, "rb") as handle:
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        rate = handle.getframerate()
        frames = handle.getnframes()
        if width != 2:
            raise ValueError(f"expected 16-bit PCM, got {width * 8}-bit: {path}")
        raw = handle.readframes(frames)

    samples = array.array("h")
    samples.frombytes(raw)
    if channels > 1:
        samples = array.array("h", samples[0::channels])

    total = len(samples)
    duration = total / float(rate) if rate else 0.0
    hop = max(1, int(rate * hop_seconds))
    levels: list[float] = []
    peak = 0.0
    for start in range(0, total, hop):
        chunk = samples[start:start + hop]
        if not chunk:
            break
        energy = 0
        for value in chunk:
            energy += value * value
        rms = math.sqrt(energy / len(chunk)) / 32768.0
        levels.append(rms)
        peak = max(peak, rms)

    normaliser = peak or 1.0
    normalised = [min(1.0, level / normaliser) for level in levels] or [0.0]
    mean_level = sum(normalised) / len(normalised)

    # Speech bounds: first/last frame above a fraction of the peak.
    threshold = max(0.08, mean_level * 0.55)
    loud = [i for i, level in enumerate(normalised) if level >= threshold]
    speech_start = (loud[0] * hop_seconds) if loud else 0.0
    speech_end = (loud[-1] * hop_seconds + hop_seconds) if loud else duration

    # Downsample the envelope for transport.
    step = max(1, len(normalised) // envelope_points)
    envelope = [max(normalised[i:i + step]) for i in range(0, len(normalised), step)]

    return AudioFacts(
        duration=duration,
        sample_rate=rate,
        channels=channels,
        envelope=envelope,
        speech_start=speech_start,
        speech_end=min(duration, speech_end),
        mean_level=mean_level,
    )
