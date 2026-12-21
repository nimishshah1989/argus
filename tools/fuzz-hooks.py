"""Schemathesis hooks for `pnpm openapi` descriptions (load with SCHEMATHESIS_HOOKS=tools/fuzz-hooks.py).

Schemathesis sends a binary body only for the media types it knows. The upload routes also take PDFs,
recorded audio and workbooks: send those as raw bytes too, so they are fuzzed instead of skipped.
Each call also gets its own Idempotency-Key (see `before_call`).
"""

import uuid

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


@schemathesis.hook
def before_call(ctx, case, **kwargs):
    """A fresh Idempotency-Key per call, like the web sends one per action.

    Generated keys repeat across calls, and a repeated key with another body is rightly refused
    ("key reused"), so the action itself would never be tried. A call without the header is left as it is.
    """
    headers = case.headers or {}
    for name in list(headers):
        if name.lower() == "idempotency-key":
            headers[name] = str(uuid.uuid4())
            # A fresh key is not an edit to the generated data. Without this, Schemathesis (4.x) revalidates the case
            # and can relabel a negative one (e.g. "missing Authorization") as positive, then report a false ST203.
            sync = getattr(case, "_sync_validated_hashes", None)
            if sync is not None:
                sync()
