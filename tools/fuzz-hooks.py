"""Schemathesis hooks for `pnpm openapi` descriptions (load with SCHEMATHESIS_HOOKS=tools/fuzz-hooks.py).

Schemathesis sends a binary body only for the media types it knows. The upload routes also take PDFs,
recorded audio and workbooks: send those as raw bytes too, so they are fuzzed instead of skipped.
"""

import schemathesis

schemathesis.serializer.alias(
    [
        "application/pdf",
        "audio/webm",
        "audio/ogg",
        "audio/mp4",
        "audio/wav",
        "audio/mpeg",
        "text/csv",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    "application/octet-stream",
)
