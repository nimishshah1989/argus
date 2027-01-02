"""The reader (ADR 0166): a small HTTP service beside the Uptimo worker, on the compose network only. It holds no data:
the server sends a manual's PDF and gets the pages back, or sends text and gets meaning vectors back.

  GET  /health                          -> {"ok": true, "embedModel": "bge-m3-int8", "dim": 1024}
  POST /embed   {"texts": [...], "budgetS"?}  -> {"model": ..., "dim": 1024, "vectors": [[...], ...]}   (at most 64 texts)
  POST /read?first=1&last=20  (PDF)     -> {"pages": N, "readings": [...]}                        (at most 40 pages)

Every call but /health needs the header `x-reader-token` equal to READER_TOKEN when that is set.
One reading runs at a time, in a child process that exits afterwards, so its models leave memory.
"""

from __future__ import annotations

import asyncio
import hmac
import multiprocessing as mp
import os
import tempfile
import threading
import time

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from embedding import DIM, MODEL_NAME, Embedder

MAX_PDF_BYTES = 52_428_800
MAX_PAGES_PER_CALL = 40
# Under the 300 s a Node fetch waits for a reply, so the server hears "too long" and the lock is free again.
READ_TIMEOUT_S = int(os.environ.get("READER_READ_TIMEOUT_S", "280"))

app = FastAPI(title="Uptimo reader", docs_url=None, redoc_url=None, openapi_url=None)
_embedder: Embedder | None = None
_embedder_lock = threading.Lock()
_reading = threading.Semaphore(1)


def _token(x_reader_token: str | None = Header(default=None)) -> None:
    expected = os.environ.get("READER_TOKEN", "")
    if expected and not hmac.compare_digest(expected, x_reader_token or ""):
        raise HTTPException(status_code=401, detail="bad reader token")


def embedder() -> Embedder:
    global _embedder
    with _embedder_lock:
        if _embedder is None:
            _embedder = Embedder()
        return _embedder


@app.get("/health")
def health() -> dict:
    return {"ok": True, "embedModel": MODEL_NAME, "dim": DIM}


class EmbedBody(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=64)
    # Seconds the caller will wait; past it the reader stops and answers 504 instead of working for nobody.
    budgetS: float | None = Field(default=None, gt=0, le=900)


@app.post("/embed", dependencies=[Depends(_token)])
def embed(body: EmbedBody) -> dict:
    texts = [t[:8000] for t in body.texts]
    deadline = None if body.budgetS is None else time.monotonic() + body.budgetS
    try:
        vectors = embedder().encode(texts, deadline=deadline)
    except TimeoutError:
        raise HTTPException(status_code=504, detail="embed took too long") from None
    return {"model": MODEL_NAME, "dim": DIM, "vectors": vectors}


def _child(path: str, first: int, last: int, out: mp.Queue) -> None:
    # Reading yields the CPU to /embed: on Cosmos (1 CPU for the reader) a question's vector and the vectors of a
    # finished manual timed out for the whole time another manual was being read (1 Jan 2027).
    os.nice(10)
    try:
        from reading import page_count, read_pages

        out.put(("ok", page_count(path), read_pages(path, first, last)))
    except Exception as error:  # reported to the server as a failed batch
        out.put(("error", 0, f"{type(error).__name__}: {error}"[:300]))


@app.post("/read", dependencies=[Depends(_token)])
async def read(request: Request, first: int = Query(ge=1), last: int = Query(ge=1)) -> dict:
    if last < first or last - first + 1 > MAX_PAGES_PER_CALL:
        raise HTTPException(status_code=400, detail=f"ask for 1 to {MAX_PAGES_PER_CALL} pages")
    body = await request.body()
    if len(body) > MAX_PDF_BYTES or body[:5] != b"%PDF-":
        raise HTTPException(status_code=400, detail="not a PDF, or over 50 MB")
    if not _reading.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="already reading another manual")
    try:
        status, pages, result = await asyncio.to_thread(_read_blocking, body, first, last)
    finally:
        _reading.release()
    if status == "timeout":
        raise HTTPException(status_code=504, detail="reading took too long")
    if status != "ok":
        raise HTTPException(status_code=422, detail=result)
    return {"pages": pages, "readings": result}


def _read_blocking(body: bytes, first: int, last: int) -> tuple:
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(body)
        f.flush()
        ctx = mp.get_context("spawn")
        queue = ctx.Queue()
        child = ctx.Process(target=_child, args=(f.name, first, last, queue))
        child.start()
        try:
            got = queue.get(timeout=READ_TIMEOUT_S)
        except Exception:
            got = ("timeout", 0, None)
            child.kill()
        finally:
            # The child is always gone before the one reading slot is given back: no second reading beside it.
            child.join(timeout=30)
            if child.is_alive():
                child.kill()
                child.join()
        return got
