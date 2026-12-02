"""Per-call state: the rolling window that keeps the avatar continuous.

Meta carries a rolling window of recent video latents so a long conversation
does not drift.  The equivalent here is the call session: recent turns, the
current persona/voice, the last expression and gesture targets, and every
measurement we have taken.  Nothing in here is global, so two calls in one
Hermes process cannot see each other.
"""

from __future__ import annotations

import secrets
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from . import personas


@dataclass
class Turn:
    role: str
    text: str
    at: float = field(default_factory=time.time)
    meta: dict[str, Any] = field(default_factory=dict)


class CallSession:
    """One live call.  Thread-safe: the HTTP server is threaded."""

    def __init__(self, llm: Any, *, persona_id: str = personas.DEFAULT_PERSONA) -> None:
        self.id = uuid.uuid4().hex[:12]
        self.token = secrets.token_urlsafe(24)
        self.started_at = time.time()
        self.ended_at: float | None = None
        self.llm = llm
        self.lock = threading.RLock()
        self.persona = personas.get(persona_id)
        self.voice = self.persona["voice"]
        self.rate = int(self.persona.get("rate", 176))
        self.palette = self.persona.get("palette", "amber")
        self.turns: list[Turn] = []
        self.audio: dict[str, bytes] = {}
        self.audio_facts: dict[str, dict] = {}
        self.timings: list[dict] = []
        self.turn_count = 0
        self.last_expression = "listening"
        self.last_gesture = ""
        self.greeted = False
        self.interrupted = 0
        self.port: int | None = None
        self.stt_model = ""

    # --- conversation ------------------------------------------------------
    def add_turn(self, role: str, text: str, **meta: Any) -> None:
        with self.lock:
            self.turns.append(Turn(role=role, text=text, meta=meta))
            if role == "assistant":
                self.turn_count += 1

    def conversation_block(self, limit: int = 8) -> str:
        """The rolling window: the last few exchanges, oldest first."""
        with self.lock:
            recent = self.turns[-limit:]
        if not recent:
            return "(the call has just connected; nothing has been said yet)"
        label = {"user": "Them", "assistant": self.persona["name"], "system": "Note"}
        return "\n".join(f"{label.get(t.role, t.role)}: {t.text}" for t in recent)

    def last_user_text(self) -> str:
        with self.lock:
            for turn in reversed(self.turns):
                if turn.role == "user":
                    return turn.text
        return ""

    # --- media ------------------------------------------------------------
    def put_audio(self, data: bytes, facts: dict) -> str:
        handle = uuid.uuid4().hex[:16]
        with self.lock:
            self.audio[handle] = data
            self.audio_facts[handle] = facts
            while len(self.audio) > 12:  # bounded: a call can run for hours
                oldest = next(iter(self.audio))
                self.audio.pop(oldest, None)
                self.audio_facts.pop(oldest, None)
        return handle

    def get_audio(self, handle: str) -> bytes | None:
        with self.lock:
            return self.audio.get(handle)

    # --- measurements -----------------------------------------------------
    def record_timing(self, timing: dict) -> None:
        with self.lock:
            self.timings.append(timing)
            if len(self.timings) > 60:
                self.timings = self.timings[-60:]

    def metrics(self) -> dict:
        with self.lock:
            timings = list(self.timings)
            turns = list(self.turns)
            interrupted = self.interrupted
        def mean(key: str) -> float | None:
            values = [t[key] for t in timings if isinstance(t.get(key), (int, float))]
            return round(sum(values) / len(values), 1) if values else None
        return {
            "session": self.id,
            "turns": self.turn_count,
            "utterances": len([t for t in turns if t.role == "user"]),
            "interrupts": interrupted,
            "duration_s": round((self.ended_at or time.time()) - self.started_at, 1),
            "last": timings[-1] if timings else None,
            "mean": {
                "stt_ms": mean("stt_ms"),
                "model_ms": mean("model_ms"),
                "synth_ms": mean("synth_ms"),
                "plan_ms": mean("plan_ms"),
                "server_ms": mean("server_ms"),
                "first_audio_ms": mean("first_audio_ms"),
                "first_frame_ms": mean("first_frame_ms"),
            },
        }

    def selection(self) -> dict:
        return {
            "persona": {
                "id": self.persona["id"],
                "name": self.persona["name"],
                "tagline": self.persona.get("tagline", ""),
                "accent": self.persona.get("accent", "#F5A524"),
                "palette": self.palette,
            },
            "voice": self.voice,
            "rate": self.rate,
            "stt_model": self.stt_model,
        }

    def select(self, *, persona_id: str | None = None, voice: str | None = None,
               rate: int | None = None) -> dict:
        with self.lock:
            if persona_id:
                self.persona = personas.get(persona_id)
                self.palette = self.persona.get("palette", self.palette)
                if voice is None:
                    self.voice = self.persona["voice"]
                    self.rate = int(self.persona.get("rate", self.rate))
            if voice:
                self.voice = voice
            if rate:
                self.rate = max(120, min(260, int(rate)))
        return self.selection()

    def end(self) -> None:
        with self.lock:
            self.ended_at = time.time()
