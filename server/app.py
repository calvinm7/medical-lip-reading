"""Inference service: raw mouth-crop frames in, decoded text out.

The client already did face alignment and 96x96 mouth cropping,
so this service only applies the numeric transform and runs the
conformer with beam search. Runs identically on a laptop CPU
(development) and on Modal with a GPU (production).
"""

import os
import threading
import time
import zlib

import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Query, Request
from starlette.concurrency import run_in_threadpool

from vsr import VSRModel

CROP = 96
FRAME_BYTES = CROP * CROP
MAX_FRAMES = 220
MODEL_FPS = 25.0

MODELS_DIR = os.environ.get("MODELS_DIR", os.path.join(os.path.dirname(__file__), "models"))

LANG_CONFIGS = {
    "en": {
        "model": "en",
        "lm": "en_lm",
        "beam_size": int(os.environ.get("BEAM_EN", "40")),
        "ctc_weight": 0.1,
        "lm_weight": 0.3,
    },
    "es": {
        "model": "es",
        "lm": "es_lm",
        "beam_size": int(os.environ.get("BEAM_ES", "30")),
        "ctc_weight": 0.1,
        "lm_weight": 0.4,
    },
}

app = FastAPI()
_models: dict[str, VSRModel] = {}
_lock = threading.Lock()
# Beam search on one GPU: one decode at a time, /health stays free.
_infer_lock = threading.Lock()


def _device() -> str:
    return "cuda:0" if torch.cuda.is_available() else "cpu"


def _model_files(name: str) -> tuple[str, str]:
    base = os.path.join(MODELS_DIR, name)
    return os.path.join(base, "model.pth"), os.path.join(base, "model.json")


def load_model(lang: str) -> VSRModel:
    with _lock:
        if lang in _models:
            return _models[lang]
        cfg = LANG_CONFIGS[lang]
        model_path, model_conf = _model_files(cfg["model"])
        if not os.path.isfile(model_path):
            raise HTTPException(503, f"weights for '{lang}' not downloaded")
        lm_path, lm_conf = _model_files(cfg["lm"])
        use_lm = os.path.isfile(lm_path) and os.environ.get("USE_LM", "1") != "0"
        model = VSRModel(
            model_path,
            model_conf,
            rnnlm=lm_path if use_lm else None,
            rnnlm_conf=lm_conf if use_lm else None,
            ctc_weight=cfg["ctc_weight"],
            lm_weight=cfg["lm_weight"] if use_lm else 0.0,
            beam_size=cfg["beam_size"],
            device=_device(),
        )
        _models[lang] = model
        return model


def preload() -> None:
    for lang in os.environ.get("PRELOAD", "").split(","):
        lang = lang.strip()
        if lang in LANG_CONFIGS:
            load_model(lang)


def check_auth(request: Request) -> None:
    token = os.environ.get("INFERENCE_TOKEN")
    if token and request.headers.get("authorization") != f"Bearer {token}":
        raise HTTPException(401, "bad token")


@app.on_event("startup")
def on_startup() -> None:
    preload()


@app.get("/health")
def health(request: Request):
    check_auth(request)
    return {"status": "ok", "device": _device(), "loaded": sorted(_models)}


@app.post("/decode")
async def decode(
    request: Request,
    lang: str = Query("en"),
    fps: float = Query(25.0),
    frames: int = Query(...),
):
    check_auth(request)
    if lang not in LANG_CONFIGS:
        raise HTTPException(400, f"unsupported lang: {lang}")
    if not 1 <= frames <= MAX_FRAMES:
        raise HTTPException(400, "bad frame count")
    if not 10.0 <= fps <= 60.0:
        raise HTTPException(400, "bad fps")

    body = await request.body()
    gzipped = request.headers.get("x-encoding") == "gzip"
    expected = frames * FRAME_BYTES

    def work():
        data = gunzip_capped(body, expected) if gzipped else body
        if len(data) != expected:
            raise HTTPException(400, f"expected {expected} bytes, got {len(data)}")
        video = np.frombuffer(data, dtype=np.uint8).reshape(frames, CROP, CROP)
        tensor = transform(
            torch.from_numpy(video.copy()), speed_rate=fps / MODEL_FPS
        )
        model = load_model(lang)
        t0 = time.time()
        with _infer_lock:
            # 5 candidates: phrase matching downstream gets more
            # shots at recovering the intended clinical phrase.
            nbest = model.infer_nbest(tensor, n=5)
        return nbest, int((time.time() - t0) * 1000)

    # Heavy work leaves the event loop so /health keeps answering
    # warm probes during a decode.
    nbest, elapsed_ms = await run_in_threadpool(work)

    seen: set[str] = set()
    texts = [
        r["text"]
        for r in nbest
        if r["text"] and not (r["text"] in seen or seen.add(r["text"]))
    ]
    return {
        "raw": texts[0] if texts else "",
        "nbest": texts,
        "ms": elapsed_ms,
        "frames": frames,
    }


def gunzip_capped(data: bytes, max_out: int) -> bytes:
    """Streamed gunzip with an output cap: a compressed payload
    must not expand past the declared frame count (bomb guard),
    and truncated or corrupt streams get a clean 400."""
    d = zlib.decompressobj(wbits=16 + zlib.MAX_WBITS)
    try:
        out = d.decompress(data, max_out + 1)
    except zlib.error:
        raise HTTPException(400, "bad gzip payload")
    if len(out) > max_out or not d.eof:
        raise HTTPException(400, "bad payload size")
    return out


def transform(video: torch.Tensor, speed_rate: float = 1.0) -> torch.Tensor:
    """Replicates the reference VideoTransform: (T, 96, 96) uint8
    -> (1, T', 88, 88) float, resampled to 25fps, /255,
    center-cropped, normalized mean 0.421 std 0.165."""
    x = video.unsqueeze(-1)
    if speed_rate != 1.0:
        idx = torch.linspace(
            0, x.shape[0] - 1, int(x.shape[0] / speed_rate), dtype=torch.int64
        )
        x = torch.index_select(x, dim=0, index=idx)
    x = x.permute(3, 0, 1, 2).float() / 255.0
    margin = (CROP - 88) // 2
    x = x[:, :, margin : margin + 88, margin : margin + 88]
    return (x - 0.421) / 0.165
