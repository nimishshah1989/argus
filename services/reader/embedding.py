"""Meaning vectors (ADR 0166): BGE-M3 (MIT licence, 100+ languages including Hindi and Gujarati), quantized to 8-bit
ONNX so it needs about 0.6 GB of memory and answers a question in tens of milliseconds on one CPU core. Dense vectors
only, 1,024 numbers, normalised, so cosine distance in pgvector equals 1 - dot product."""

from __future__ import annotations

import os
import threading
import time

import numpy as np

MODEL_DIR = os.environ.get("READER_EMBED_MODEL", "/models/bge-m3-int8")
MODEL_NAME = "bge-m3-int8"
DIM = 1024
MAX_TOKENS = 512


class Embedder:
    def __init__(self) -> None:
        import onnxruntime as ort
        from transformers import AutoTokenizer

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = int(os.environ.get("READER_THREADS", "1"))
        opts.inter_op_num_threads = 1
        self._tok = AutoTokenizer.from_pretrained(MODEL_DIR)
        self._session = ort.InferenceSession(
            os.path.join(MODEL_DIR, "model.int8.onnx"), opts, providers=["CPUExecutionProvider"]
        )
        self._lock = threading.Lock()

    def encode(self, texts: list[str], batch: int = 4, deadline: float | None = None) -> list[list[float]]:
        """Vectors for the texts. Past `deadline` (time.monotonic()) it stops between parts with TimeoutError, so a
        call the server has given up on does not keep the one CPU and the lock from the next call (2 Jan 2027)."""
        vectors: list[np.ndarray] = []
        with self._lock:
            if deadline is not None and time.monotonic() > deadline:  # waited out its time behind another call
                raise TimeoutError("embed ran past its deadline")
            for start in range(0, len(texts), batch):
                part = self._tok(
                    texts[start : start + batch],
                    padding=True,
                    truncation=True,
                    max_length=MAX_TOKENS,
                    return_tensors="np",
                )
                tokens = self._session.run(
                    ["token_embeddings"], {"input_ids": part["input_ids"], "attention_mask": part["attention_mask"]}
                )[0]
                cls = tokens[:, 0]
                vectors.append(cls / np.linalg.norm(cls, axis=1, keepdims=True))
                if deadline is not None and time.monotonic() > deadline:
                    raise TimeoutError("embed ran past its deadline")
        if not vectors:
            return []
        return [[round(float(x), 6) for x in row] for row in np.vstack(vectors)]
