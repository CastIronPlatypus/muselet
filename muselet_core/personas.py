"""Who the avatar is: persona cards that pair a system prompt with a voice.

Muse ships hundreds of voices and a handful of characters.  Muselet keeps the
same split: a *persona* owns how it thinks and talks, a *voice* owns how it
sounds, and either can be changed mid-call.
"""

from __future__ import annotations

import json
from pathlib import Path

ASSET_PATH = Path(__file__).resolve().parent.parent / "assets" / "personas.json"

DEFAULT_PERSONA = "muselet"


def load_personas() -> list[dict]:
    """Persona cards from assets/personas.json.  A broken file is an error."""
    with ASSET_PATH.open("r", encoding="utf-8") as handle:
        cards = json.load(handle)
    if not isinstance(cards, list) or not cards:
        raise ValueError(f"{ASSET_PATH} must hold a non-empty list of persona cards")
    return cards


def get(persona_id: str) -> dict:
    cards = load_personas()
    for card in cards:
        if card["id"] == persona_id:
            return card
    raise KeyError(f"unknown persona '{persona_id}' (have: {', '.join(c['id'] for c in cards)})")


def system_prompt(card: dict) -> str:
    """The spoken-call contract given to the host model."""
    style = card.get("style", "")
    return (
        f"You are {card['name']}, on a live voice-and-video call. {style}\n"
        "Rules for this call:\n"
        "- Speak, don't write: 1-3 short sentences, contractions, no lists, no markdown, no emoji.\n"
        "- Answer the last thing the user actually said; never restart the conversation.\n"
        "- If the user is vague, make one concrete offer instead of asking three questions.\n"
        "- Never describe your own face, hands or performance; you are simply present.\n"
        f"- Your register is {card.get('register', 'warm and quick')}.\n"
        f"- You have a body and a voice and you use them; stay in character as {card['name']}."
    )
