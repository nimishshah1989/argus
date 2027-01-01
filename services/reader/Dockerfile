# The manual reader (ADR 0166): reads scanned manuals page by page and makes meaning vectors. Built for arm64 (Cosmos
# m6g, demo t4g). Models are fetched and the 8-bit BGE-M3 made at build time, so the running box never downloads.
FROM python:3.12-slim-bookworm AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng tesseract-ocr-osd libgl1 libglib2.0-0 libgomp1 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

# Models are plain files (ONNX, weights), the same on every CPU: fetch and quantize them on the build machine's own
# platform, not under arm64 emulation, which would take far longer.
FROM --platform=$BUILDPLATFORM python:3.12-slim-bookworm AS models
ENV PIP_NO_CACHE_DIR=1
# ONNX Runtime needs the OpenMP library, in this stage (quantizing) as in the image.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY requirements.txt models.py ./
RUN pip install -r requirements.txt && MODELS_DIR=/models python models.py

FROM base
COPY --from=models /models /models
COPY app.py reading.py embedding.py ./
RUN useradd --system --uid 10001 reader && mkdir -p /tmp/reader && chown reader /tmp/reader
USER reader
ENV READER_DOCLING_MODELS=/models/docling READER_EMBED_MODEL=/models/bge-m3-int8 READER_THREADS=1 \
  HF_HUB_OFFLINE=1 OMP_NUM_THREADS=1
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --retries=5 CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8090/health',timeout=4)"
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8090", "--workers", "1"]
