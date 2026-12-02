"""The warm offline recogniser.

Reads one JSON line per request (``{"wav": "/path/to.wav"}``) and answers with
``{"text": ..., "ms": ...}``.  The model is loaded once, on the first request,
so later turns only pay for the decode.  Errors come back as ``{"error": ...}``
so the caller can show them instead of pretending the user said nothing.
"""

from __future__ import annotations

import json
import os
import sys
import time
import traceback

MODEL = os.environ.get("MUSELET_STT_MODEL", "mlx-community/whisper-base.en-mlx")
_model = None


def _load():
    global _model
    if _model is None:
        import mlx_whisper  # imported lazily so startup is instant
        _model = mlx_whisper
    return _model


def main() -> int:
    print(json.dumps({"ready": True, "model": MODEL}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        started = time.monotonic()
        try:
            request = json.loads(line)
            path = request["wav"]
            engine = _load()
            result = engine.transcribe(path, path_or_hf_repo=MODEL, language="en", verbose=None)
            text = (result.get("text") or "").strip()
            print(json.dumps({"text": text,
                              "ms": round((time.monotonic() - started) * 1000, 1),
                              "model": MODEL}), flush=True)
        except Exception as exc:  # reported to the caller, never swallowed
            print(json.dumps({"error": f"{exc.__class__.__name__}: {exc}",
                              "trace": traceback.format_exc()[-800:]}), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
