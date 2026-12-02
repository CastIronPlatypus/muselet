"""Muselet core: the presence engine behind the Hermes plugin.

Modules
-------
session     per-call rolling state and measurements
presence    one turn: heard -> thought -> spoken -> performed
performance the single timed performance stream (visemes, accents, gestures)
voice       local synthesis (say + ffmpeg) and the warm offline recogniser
audio       pure-python WAV measurement
server      the loopback HTTP surface
personas    persona cards (assets/personas.json)
"""

__version__ = "1.0.0"

__all__ = ["session", "presence", "performance", "voice", "audio", "server", "personas"]
