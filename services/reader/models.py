"""Build-time only: fetch the reading models and make the 8-bit BGE-M3 (ADR 0166). Nothing is fetched at run time."""

from __future__ import annotations

import os
import shutil
import subprocess

from huggingface_hub import snapshot_download
from onnxruntime.quantization import QuantType, quantize_dynamic

BGE_REPO = "BAAI/bge-m3"
BGE_REVISION = "5617a9f61b028005a4858fdac845db406aefb181"
OUT = os.environ.get("MODELS_DIR", "/models")


def docling_models() -> None:
    target = os.path.join(OUT, "docling")
    subprocess.run(
        ["docling-tools", "models", "download", "layout", "tableformer", "rapidocr", "-o", target], check=True
    )


def bge_int8() -> None:
    src = snapshot_download(
        BGE_REPO,
        revision=BGE_REVISION,
        allow_patterns=["onnx/model.onnx", "onnx/model.onnx_data", "tokenizer.json", "tokenizer_config.json"],
    )
    target = os.path.join(OUT, "bge-m3-int8")
    os.makedirs(target, exist_ok=True)
    work = "/tmp/bge-fp32"
    os.makedirs(work, exist_ok=True)
    for name in ("model.onnx", "model.onnx_data"):
        shutil.copyfile(os.path.join(src, "onnx", name), os.path.join(work, name))
    quantize_dynamic(
        os.path.join(work, "model.onnx"),
        os.path.join(target, "model.int8.onnx"),
        weight_type=QuantType.QInt8,
        use_external_data_format=False,
    )
    for name in ("tokenizer.json", "tokenizer_config.json"):
        shutil.copyfile(os.path.join(src, name), os.path.join(target, name))
    shutil.rmtree(work)


if __name__ == "__main__":
    docling_models()
    bge_int8()
