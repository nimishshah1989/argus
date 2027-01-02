"""Reads pages of a manual PDF (ADR 0166). Runs in a child process that exits after each batch, so the reading
models (about 2 GB) are not held in memory between manuals.

For every page: whether it has a text layer, is a scan, a drawing or blank; how it is turned; the text as markdown
(Docling, with RapidOCR for scans); the mean OCR confidence; for scans a second, independent reading (Tesseract) that
the server compares codes against; and the page picture, upright, as WebP.
"""

from __future__ import annotations

import base64
import io
import math
import os
import re
from dataclasses import asdict, dataclass

import pypdfium2 as pdfium
import pytesseract
from PIL import Image

MODELS = os.environ.get("READER_DOCLING_MODELS", "/models/docling")
THREADS = int(os.environ.get("READER_THREADS", "1"))
# A page with fewer letters and digits than this in its text layer is read as a picture.
MIN_TEXT_CHARS = 40
# Rendering: 200 dpi for the readers, 120 dpi for the picture people see (about 100-250 KB in WebP).
READ_SCALE = 200 / 72
SHOW_SCALE = 120 / 72
SHOW_MAX_BYTES = 700_000


@dataclass
class PageReading:
    page: int
    kind: str  # text | scan | drawing | blank
    rotation: int  # degrees clockwise the page was turned to stand upright
    confidence: float | None
    markdown: str
    second: str | None
    image: str | None  # base64 WebP
    image_type: str | None


def _readable(text: str) -> int:
    return len(re.findall(r"[^\W_]", text))


def _rotation(img: Image.Image) -> int:
    """Tesseract's orientation guess; 0 when it cannot tell (a blank page, a drawing with no words)."""
    try:
        osd = pytesseract.image_to_osd(img, config="--psm 0", output_type=pytesseract.Output.DICT)
        angle = int(osd.get("rotate", 0)) % 360
        return angle if float(osd.get("orientation_conf", 0)) >= 2.0 else 0
    except pytesseract.TesseractError:
        return 0


def _webp(img: Image.Image) -> tuple[str, str] | None:
    for quality in (55, 40, 28):
        out = io.BytesIO()
        img.convert("L").save(out, format="WEBP", quality=quality, method=4)
        if out.tell() <= SHOW_MAX_BYTES:
            return base64.b64encode(out.getvalue()).decode("ascii"), "image/webp"
    return None


def _converter():
    from docling.datamodel.accelerator_options import AcceleratorOptions
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, RapidOcrOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    opts = PdfPipelineOptions(
        artifacts_path=MODELS,
        do_ocr=True,
        ocr_options=RapidOcrOptions(force_full_page_ocr=True),
        do_table_structure=True,
        accelerator_options=AcceleratorOptions(num_threads=THREADS, device="cpu"),
    )
    return DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=opts)})


def read_pages(path: str, first: int, last: int) -> list[dict]:
    """Pages first..last (1-based, inclusive) of the PDF at `path`."""
    pdf = pdfium.PdfDocument(path)
    last = min(last, len(pdf))
    layer: dict[int, str] = {}
    scans: list[int] = []
    upright: dict[int, tuple[Image.Image, int]] = {}
    for n in range(first, last + 1):
        page = pdf[n - 1]
        text = page.get_textpage().get_text_range()
        layer[n] = text
        img = page.render(scale=READ_SCALE, grayscale=True).to_pil()
        if _readable(text) >= MIN_TEXT_CHARS:
            upright[n] = (img, 0)
            continue
        scans.append(n)
        angle = _rotation(img)
        upright[n] = (img.rotate(-angle, expand=True) if angle else img, angle)

    markdown: dict[int, str] = {}
    confidence: dict[int, float | None] = {}
    if scans:
        # Docling reads the rotated pages as well; it gets the original file so its tables keep their cells.
        result = _converter().convert(path, page_range=(min(scans), max(scans)))
        doc = result.document
        for n in scans:
            markdown[n] = doc.export_to_markdown(page_no=n)
            score = result.confidence.pages.get(n).ocr_score if n in result.confidence.pages else math.nan
            confidence[n] = None if score is None or math.isnan(score) else round(float(score), 3)

    readings: list[dict] = []
    for n in range(first, last + 1):
        img, angle = upright[n]
        show = img.resize((max(1, round(img.width * SHOW_SCALE / READ_SCALE)), max(1, round(img.height * SHOW_SCALE / READ_SCALE))))
        picture = _webp(show)
        if n not in scans:
            readings.append(asdict(PageReading(n, "text", 0, None, layer[n], None, *(picture or (None, None)))))
            continue
        md = markdown.get(n, "")
        # Sparse text: with --psm 3 Tesseract skipped the code column of the alarm tables (0 of 58 alarm numbers found on
        # Cosmos's Troubleshooting manual, 57 with --psm 11; 2 Jan 2027). Only the main reader's codes are checked
        # against it, so extra words it finds do no harm.
        second = pytesseract.image_to_string(img, lang="eng", config="--psm 11")
        if _readable(md) < MIN_TEXT_CHARS:
            kind = "blank" if _readable(second) < 10 and _readable(md) < 10 else "drawing"
        else:
            kind = "scan"
        readings.append(asdict(PageReading(n, kind, angle, confidence.get(n), md, second, *(picture or (None, None)))))
    return readings


def page_count(path: str) -> int:
    return len(pdfium.PdfDocument(path))
