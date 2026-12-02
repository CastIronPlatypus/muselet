#!/usr/bin/env bash
# Build the offline recogniser Muselet uses for speech input.
#
# Creates .stt-venv (mlx-whisper on Apple Silicon) and .stt-cache (model
# weights).  Re-run any time; it is idempotent.  The plugin refuses to pretend
# it can hear until this succeeds, and names this script in the error.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

MODEL="${MUSELET_STT_MODEL:-mlx-community/whisper-base.en-mlx}"
PYTHON="${MUSELET_STT_PYTHON:-3.12}"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv is required (brew install uv)." >&2
  exit 1
fi

if [[ ! -x .stt-venv/bin/python ]]; then
  echo "==> creating .stt-venv (python $PYTHON)"
  uv venv .stt-venv --python "$PYTHON"
fi

echo "==> installing mlx-whisper"
VIRTUAL_ENV="$ROOT/.stt-venv" uv pip install --python "$ROOT/.stt-venv/bin/python" --upgrade mlx-whisper

echo "==> warming $MODEL into .stt-cache"
HF_HOME="$ROOT/.stt-cache" MUSELET_STT_MODEL="$MODEL" "$ROOT/.stt-venv/bin/python" - <<'PY'
import os
import mlx_whisper
model = os.environ["MUSELET_STT_MODEL"]
import numpy as np
import soundfile as sf  # noqa: F401  (mlx-whisper dependency)
path = "/tmp/muselet-stt-warm.wav"
import wave, struct, math
rate, seconds = 16000, 1.0
with wave.open(path, "wb") as handle:
    handle.setnchannels(1); handle.setsampwidth(2); handle.setframerate(rate)
    handle.writeframes(b"".join(struct.pack("<h", int(2000 * math.sin(2 * math.pi * 220 * i / rate))) for i in range(int(rate * seconds))))
mlx_whisper.transcribe(path, path_or_hf_repo=model, language="en", verbose=None)
print("model ready:", model)
PY

echo "==> offline recogniser ready"
echo "    python: .stt-venv/bin/python"
echo "    model : $MODEL (cached in .stt-cache)"
