"""One timed performance stream per reply.

Meta's Muse Realtime Avatar drives audio and video from the same speech-token
stream, so lip movement and voice cannot disagree.  Offline we have no speech
tokens, so the equivalent is a single timeline computed *against the measured
duration of the audio we actually synthesised*: viseme segments, emphasis
accents, gesture cue points and an expression target.  The page plays the audio
and consumes this timeline, which is why the mouth and the hands agree.

Everything here is pure: text and audio facts in, JSON out.  Nothing touches
the network, the filesystem or the host.
"""

from __future__ import annotations

import random
import re
from dataclasses import dataclass, field

# --- vocabularies shared with web/avatar.js ---------------------------------
VISEMES: tuple[str, ...] = ("rest", "AA", "E", "I", "O", "U", "MBP", "FV", "L")

EXPRESSIONS: tuple[str, ...] = (
    "neutral",
    "warm",
    "delighted",
    "curious",
    "thinking",
    "concerned",
    "amused",
    "surprised",
    "focused",
    "apologetic",
    "excited",
    "listening",
)

GESTURES: tuple[str, ...] = (
    "wave",
    "offer",
    "point_up",
    "chin_think",
    "shrug",
    "open_both",
    "emphasis",
    "hand_chest",
    "nod",
    "lean_in",
)

ENERGIES: tuple[str, ...] = ("calm", "normal", "up")

# --- letter -> viseme ------------------------------------------------------
_LABIAL = set("mbp")
_LABIODENTAL = set("fv")
_OPEN = set("a")
_ROUND = set("ou")
_ROUND_GLIDE = set("w")
_FRONT = set("i")
_SEMI = set("ye")
_MID = set("e")
_LIQUID = set("l")
_SIBILANT = set("szc")
_PLOSIVE = set("tdkgq")
_FRICATIVE = set("fhvxj")
_NASAL = set("n")
_VOWEL_LETTERS = set("aeiouy")

_PAUSE = {",": 0.16, ";": 0.18, ":": 0.18, "\u2014": 0.2, "-": 0.08,
          ".": 0.3, "!": 0.3, "?": 0.3, "\u2026": 0.36}

# Average mouth time per unit; consonants snap shut faster than vowels open.
_UNIT = {"MBP": 0.062, "FV": 0.06, "L": 0.062, "AA": 0.098, "E": 0.082,
         "I": 0.078, "O": 0.096, "U": 0.092, "rest": 0.05}

# Weight = how strongly the shape reads (used to blend adjacent segments).
_WEIGHT = {"MBP": 0.18, "FV": 0.35, "L": 0.55, "AA": 1.0, "E": 0.85,
           "I": 0.8, "O": 0.95, "U": 0.9, "rest": 0.05}


def _viseme_for(letter: str, previous: str) -> str:
    if letter in _LABIAL:
        return "MBP"
    if letter in _LABIODENTAL:
        return "FV"
    if letter in _LIQUID:
        return "L"
    if letter in _OPEN:
        return "AA"
    if letter in _ROUND:
        return "O"
    if letter in _ROUND_GLIDE:
        return "U"
    if letter in _FRONT:
        return "I"
    if letter in _SEMI:
        # "y" after a consonant is a glide, after a vowel it closes the syllable
        return "I" if previous and previous not in _VOWEL_LETTERS else "E"
    if letter in _NASAL:
        return "MBP" if previous in _LABIAL else "E"
    if letter in _SIBILANT:
        return "E"
    if letter in _PLOSIVE:
        return "E"
    if letter in _FRICATIVE:
        return "FV" if letter == "v" else "E"
    if letter in _MID:
        return "E"
    return "E"


@dataclass
class _Word:
    text: str
    visemes: list[str]
    syllables: int
    emphasised: bool = False
    start: float = 0.0
    end: float = 0.0


@dataclass
class Performance:
    duration: float
    segments: list[dict] = field(default_factory=list)
    words: list[dict] = field(default_factory=list)
    accents: list[dict] = field(default_factory=list)
    gestures: list[dict] = field(default_factory=list)
    expression: str = "warm"
    energy: str = "normal"

    def as_dict(self) -> dict:
        return {
            "duration": round(self.duration, 3),
            "segments": self.segments,
            "words": self.words,
            "accents": self.accents,
            "gestures": self.gestures,
            "expression": self.expression,
            "energy": self.energy,
        }


def _word_visemes(word: str) -> list[str]:
    letters = [c for c in word.lower() if c.isalpha()]
    out: list[str] = []
    previous = ""
    for letter in letters:
        viseme = _viseme_for(letter, previous)
        if out and out[-1] == viseme:
            continue
        out.append(viseme)
        previous = letter
    if not out:
        out = ["rest"]
    return out


def _syllables(word: str) -> int:
    groups = re.findall(r"[aeiouy]+", word.lower())
    count = len(groups)
    if count == 0:
        count = 1
    if word.lower().endswith("e") and count > 1 and not word.lower().endswith(("le", "ee")):
        count -= 1
    return max(1, count)


def _split_words(text: str) -> tuple[list[_Word], list[tuple[float, str]]]:
    """Return words and the pause plan, in order, with pause lengths."""
    words: list[_Word] = []
    pauses: list[tuple[int, float]] = []  # (word index the pause follows, seconds)
    tokens = re.findall(r"[A-Za-z0-9']+|[^\sA-Za-z0-9']", text)
    for token in tokens:
        if re.fullmatch(r"[A-Za-z0-9']+", token):
            words.append(_Word(token, _word_visemes(token), _syllables(token)))
        else:
            seconds = _PAUSE.get(token, 0.05 if token.strip() else 0.0)
            if seconds and words:
                pauses.append((len(words) - 1, seconds))
    return words, [(float(i), s) for i, s in pauses]


def _pick_emphasis(words: list[_Word], limit: int) -> None:
    """Emphasise the longest word of every clause, plus any ALL-CAPS word."""
    if not words:
        return
    picks = 0
    best = max(words, key=lambda w: (len(w.text), -words.index(w)))
    for word in words:
        if word.text.isupper() and len(word.text) > 2 and picks < limit:
            word.emphasised = True
            picks += 1
    if picks < limit and best is not None:
        best.emphasised = True


def _merge_tiny(segments: list[dict], minimum: float = 0.045) -> list[dict]:
    merged: list[dict] = []
    for seg in segments:
        if merged and seg["t1"] - seg["t0"] < minimum:
            merged[-1]["t1"] = seg["t1"]
            continue
        if merged and merged[-1]["v"] == seg["v"]:
            merged[-1]["t1"] = seg["t1"]
            continue
        merged.append(dict(seg))
    return merged


def plan_performance(
    text: str,
    audio_duration: float,
    *,
    expression: str | None = None,
    gestures: list[str] | None = None,
    energy: str | None = None,
    emphasised_words: list[str] | None = None,
    turn_index: int = 0,
) -> Performance:
    """Build the timeline for one spoken reply.

    ``audio_duration`` is measured from the synthesised audio, so the timeline
    is fitted to what the user will actually hear rather than to an estimate.
    """
    spoken = (text or "").strip()
    duration = max(0.4, float(audio_duration))
    words, pauses = _split_words(spoken)
    if not words:
        return Performance(duration=duration, segments=[], words=[],
                           expression=(expression or "warm"),
                           energy=(energy if energy in ENERGIES else "normal"))

    emphasised = {w.lower().strip(".,!?;:") for w in (emphasised_words or [])}
    for word in words:
        if word.text.lower().strip(".,!?;:") in emphasised:
            word.emphasised = True
    if not emphasised:
        _pick_emphasis(words, limit=max(1, len(words) // 6))

    # Raw units: letters (via visemes) plus syllable weight plus punctuation.
    raw: list[float] = []
    for word in words:
        units = sum(_UNIT.get(v, 0.07) for v in word.visemes)
        raw.append(units + 0.012 * max(0, word.syllables - 1))
    pause_after = {int(i): s for i, s in pauses}
    raw_with_pauses = 0.0
    for i, units in enumerate(raw):
        raw_with_pauses += units + pause_after.get(i, 0.0)

    # Leave a little silence at each end: TTS pads its own audio.
    speaking_window = duration * 0.94
    scale = speaking_window / raw_with_pauses if raw_with_pauses > 0 else 1.0
    cursor = duration * 0.02

    segments: list[dict] = []
    word_spans: list[dict] = []
    accent_positions: list[float] = []

    for index, word in enumerate(words):
        word.start = cursor
        per_viseme = (raw[index] * scale) / max(1, len(word.visemes))
        for viseme in word.visemes:
            t0 = cursor
            t1 = min(duration, cursor + per_viseme)
            if t1 <= t0:
                t1 = t0 + 0.02
            segments.append({"t0": round(t0, 4), "t1": round(t1, 4),
                             "v": viseme, "w": round(_WEIGHT[viseme], 3)})
            cursor = t1
        word.end = min(duration, cursor)
        word_spans.append({"w": word.text, "t0": round(word.start, 3),
                           "t1": round(word.end, 3)})
        if word.emphasised:
            accent_positions.append(round(word.start + (word.end - word.start) * 0.35, 3))
        cursor = min(duration, cursor + pause_after.get(index, 0.0) * scale)
        if cursor >= duration:
            break

    segments = _merge_tiny(segments)
    # Guarantee coverage of the tail so the mouth never freezes mid-word.
    if segments:
        segments[-1]["t1"] = round(duration, 4)

    gestures_plan = _plan_gestures(segments, duration, gestures, turn_index)
    resolved_expression = expression if expression in EXPRESSIONS else _expression_for(spoken)
    resolved_energy = energy if energy in ENERGIES else _energy_for(spoken)

    return Performance(
        duration=duration,
        segments=segments,
        words=word_spans,
        accents=[{"t": t, "strength": 1.0} for t in accent_positions][:8],
        gestures=gestures_plan,
        expression=resolved_expression,
        energy=resolved_energy,
    )


def _plan_gestures(
    segments: list[dict],
    duration: float,
    requested: list[str] | None,
    turn_index: int,
) -> list[dict]:
    """Place 1-3 gestures on speech onsets, at least 0.9s apart."""
    if duration < 0.8 or not segments:
        return []
    wanted = [g for g in (requested or []) if g in GESTURES][:3]
    rotation = ["open_both", "nod", "emphasis", "offer", "lean_in", "point_up"]
    filler = rotation[turn_index % len(rotation):] + rotation[: turn_index % len(rotation)]
    while len(wanted) < (2 if duration > 2.4 else 1):
        candidate = filler[len(wanted) % len(filler)]
        if candidate not in wanted:
            wanted.append(candidate)
        else:
            filler = filler[1:] + filler[:1]
            wanted.append(filler[0])

    slots = [0.12, 0.52, 0.84] if duration > 3.0 else [0.18, 0.66]
    chosen: list[dict] = []
    for index, name in enumerate(wanted):
        target = duration * slots[min(index, len(slots) - 1)]
        onset = _nearest_onset(segments, target)
        if chosen and onset - chosen[-1]["t"] < 0.85:
            onset = min(duration - 0.2, chosen[-1]["t"] + 0.9)
        if onset <= 0.05:
            continue
        chosen.append({"t": round(onset, 3), "name": name})
    return chosen


def _nearest_onset(segments: list[dict], target: float) -> float:
    """Nearest segment start to *target* that opens a vowel (a natural beat)."""
    onsets = [seg["t0"] for seg in segments if seg["v"] in ("AA", "E", "O", "U", "I")]
    if not onsets:
        onsets = [seg["t0"] for seg in segments]
    return min(onsets, key=lambda t: abs(t - target))


def _expression_for(text: str) -> str:
    lowered = text.lower()
    if text.endswith("!"):
        return "excited"
    if "?" in text:
        return "curious"
    if any(word in lowered for word in ("sorry", "apolog")):
        return "apologetic"
    if any(word in lowered for word in ("great", "wonderful", "love", "lovely", "nice")):
        return "delighted"
    if any(word in lowered for word in ("careful", "risk", "problem", "worried")):
        return "concerned"
    if any(word in lowered for word in ("hmm", "let me think", "maybe")):
        return "thinking"
    return "warm"


def _energy_for(text: str) -> str:
    if text.count("!") >= 2 or text.isupper():
        return "up"
    if len(text) < 60 and text.endswith("."):
        return "calm"
    return "normal"


def greeting_performance(text: str, audio_duration: float, expression: str = "delighted") -> Performance:
    """The opening line: always a wave, always warm."""
    return plan_performance(text, audio_duration, expression=expression,
                            gestures=["wave"], energy="up", turn_index=0)


def deterministic_choice(seed_text: str, options: list[str]) -> str:
    """Stable pick for a given text (keeps repeated demos reproducible)."""
    if not options:
        return ""
    rng = random.Random(seed_text)
    return options[rng.randrange(len(options))]
