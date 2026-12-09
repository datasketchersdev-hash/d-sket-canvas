"""
D-Sket Canvas — Whisper STT Server
Self-hosted faster-whisper Speech-to-Text API (OpenAI API 호환)

Endpoints:
  POST /v1/audio/transcriptions  — OpenAI 호환 REST API
  POST /transcribe                — 기존 Canvas 호환 API (세그먼트 + 신뢰도)
  WS   /ws/stt?language=ko        — 실시간 WebSocket STT
  GET  /                          — 웹 UI (마이크 STT)
  GET  /health                    — 헬스체크

Environment:
  WHISPER_MODEL   : 모델 (tiny, base, small, medium, large-v3, large-v3-turbo). Default: large-v3-turbo
  WHISPER_DEVICE  : cpu or cuda. Default: cuda
  WHISPER_COMPUTE : int8, float16, float32. Default: float16 (GPU), int8 (CPU)
  WHISPER_PORT    : 서버 포트. Default: 9100
  WHISPER_WS_CHUNK_SECONDS : WS STT 청크 길이(초). Default: 1

Usage:
  python server.py
  WHISPER_MODEL=base WHISPER_DEVICE=cpu python server.py
"""

import os
import time
import tempfile
import logging
from pathlib import Path
from typing import Optional
from contextlib import asynccontextmanager

import numpy as np
import uvicorn
from fastapi import FastAPI, File, Form, UploadFile, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.responses import JSONResponse, PlainTextResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from faster_whisper import WhisperModel

logger = logging.getLogger("whisper-server")
logging.basicConfig(level=logging.INFO)

# ── Configuration ──────────────────────────────────────────────────────────

MODEL_NAME = os.environ.get("WHISPER_MODEL", "large-v3-turbo")
DEVICE = os.environ.get("WHISPER_DEVICE", "cuda")
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE", "float16" if DEVICE == "cuda" else "int8")
PORT = int(os.environ.get("WHISPER_PORT", "9100"))
WHISPER_WS_CHUNK_SECONDS = float(os.environ.get("WHISPER_WS_CHUNK_SECONDS", "1.0"))

model: WhisperModel | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global model
    logger.info(f"Loading model '{MODEL_NAME}' on {DEVICE} ({COMPUTE_TYPE})...")
    model = WhisperModel(MODEL_NAME, device=DEVICE, compute_type=COMPUTE_TYPE)
    logger.info("Model loaded successfully.")
    yield
    logger.info("Shutting down.")


app = FastAPI(
    title="D-Sket Whisper STT",
    description="Self-hosted faster-whisper Speech-to-Text API (OpenAI 호환)",
    version="2.0.0",
    lifespan=lifespan,
)

WEB_DIR = Path(__file__).resolve().parent / "web"


# ── Helpers ────────────────────────────────────────────────────────────────

def format_timestamp(seconds: float) -> str:
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = seconds % 60
    return f"{hrs:02d}:{mins:02d}:{secs:06.3f}"


def format_srt_timestamp(seconds: float) -> str:
    return format_timestamp(seconds).replace(".", ",")


def segments_to_srt(segments: list) -> str:
    lines = []
    for i, seg in enumerate(segments, 1):
        lines.append(str(i))
        lines.append(f"{format_srt_timestamp(seg['start'])} --> {format_srt_timestamp(seg['end'])}")
        lines.append(seg["text"].strip())
        lines.append("")
    return "\n".join(lines)


def segments_to_vtt(segments: list) -> str:
    lines = ["WEBVTT", ""]
    for seg in segments:
        lines.append(f"{format_timestamp(seg['start'])} --> {format_timestamp(seg['end'])}")
        lines.append(seg["text"].strip())
        lines.append("")
    return "\n".join(lines)


# ── OpenAI-compatible REST API ─────────────────────────────────────────────

@app.post("/v1/audio/transcriptions")
async def transcribe_openai(
    file: UploadFile = File(...),
    model_name: str = Form(default="large-v3-turbo", alias="model"),
    language: Optional[str] = Form(default=None),
    response_format: str = Form(default="json"),
    temperature: float = Form(default=0.0),
):
    """
    OpenAI Whisper API 호환 엔드포인트.
    기존 OpenAI SDK에서 base_url만 변경하면 그대로 동작합니다.
    """
    if model is None:
        return JSONResponse({"error": "Model not loaded"}, status_code=503)

    audio_data = await file.read()
    if len(audio_data) == 0:
        raise HTTPException(status_code=400, detail="Empty audio file")

    with tempfile.NamedTemporaryFile(
        suffix=Path(file.filename or "audio.wav").suffix, delete=False
    ) as tmp:
        tmp.write(audio_data)
        tmp_path = tmp.name

    try:
        segments_iter, info = model.transcribe(
            tmp_path,
            language=language,
            temperature=temperature,
            beam_size=5,
            vad_filter=True,
        )

        segments = []
        full_text_parts = []
        for seg in segments_iter:
            segments.append({"start": seg.start, "end": seg.end, "text": seg.text})
            full_text_parts.append(seg.text)

        full_text = "".join(full_text_parts).strip()
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    if response_format == "text":
        return PlainTextResponse(full_text)
    elif response_format == "srt":
        return PlainTextResponse(segments_to_srt(segments), media_type="text/plain")
    elif response_format == "vtt":
        return PlainTextResponse(segments_to_vtt(segments), media_type="text/vtt")
    elif response_format == "verbose_json":
        return JSONResponse({
            "task": "transcribe",
            "language": info.language,
            "duration": info.duration,
            "text": full_text,
            "segments": [
                {"id": i, "start": s["start"], "end": s["end"], "text": s["text"].strip()}
                for i, s in enumerate(segments)
            ],
        })
    else:
        return JSONResponse({"text": full_text})


# ── Canvas 호환 REST API (기존 /transcribe) ────────────────────────────────

@app.post("/transcribe")
async def transcribe_canvas(
    audio: UploadFile = File(..., description="Audio file (webm, wav, mp3, etc.)"),
    language: Optional[str] = Form(None, description="Language code (ko, en, ja). Auto-detect if omitted."),
):
    """
    기존 Canvas Meeting AI 호환 엔드포인트.
    세그먼트별 신뢰도, 처리 시간 등 상세 정보를 반환합니다.
    """
    if model is None:
        raise HTTPException(status_code=503, detail="Model not loaded")

    start_time = time.time()
    audio_data = await audio.read()

    if len(audio_data) == 0:
        raise HTTPException(status_code=400, detail="Empty audio file")

    if len(audio_data) < 1000:
        logger.warning(f"Audio too short ({len(audio_data)} bytes), skipping")
        return JSONResponse({
            "text": "", "segments": [], "language": language or "unknown",
            "languageConfidence": 0, "duration": 0, "processingTime": 0,
        })

    suffix = ".webm"
    if audio.content_type:
        ct = audio.content_type
        if "wav" in ct: suffix = ".wav"
        elif "ogg" in ct: suffix = ".ogg"
        elif "mp4" in ct or "m4a" in ct: suffix = ".m4a"
        elif "mp3" in ct or "mpeg" in ct: suffix = ".mp3"

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(audio_data)
        tmp_path = tmp.name

    try:
        segments_iter, info = model.transcribe(
            tmp_path,
            language=language,
            beam_size=5,
            vad_filter=True,
            vad_parameters=dict(min_silence_duration_ms=500, speech_pad_ms=200),
        )

        result_segments = []
        full_text_parts = []
        for seg in segments_iter:
            confidence = round(seg.avg_log_prob, 4) if hasattr(seg, "avg_log_prob") and seg.avg_log_prob else 0.0
            result_segments.append({
                "start": round(seg.start, 3),
                "end": round(seg.end, 3),
                "text": seg.text.strip(),
                "confidence": confidence,
            })
            full_text_parts.append(seg.text.strip())
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    full_text = " ".join(full_text_parts)
    elapsed = round(time.time() - start_time, 3)

    logger.info(
        f"Transcribed: {len(audio_data)} bytes, lang={info.language}({info.language_probability:.2f}), "
        f"duration={info.duration:.1f}s, segments={len(result_segments)}, elapsed={elapsed}s"
    )

    return JSONResponse({
        "text": full_text,
        "segments": result_segments,
        "language": info.language,
        "languageConfidence": round(info.language_probability, 4),
        "duration": round(info.duration, 3),
        "processingTime": elapsed,
    })


# ── Config parsing helpers ──────────────────────────────────────────────────

SAMPLE_RATE = 16_000
CHUNK_SECONDS_MIN = 0.5
CHUNK_SECONDS_MAX = 30.0


def _parse_ws_chunk_samples(raw: Optional[str], default_seconds: float | None = None) -> int:
    """Return WebSocket chunk duration in samples.

    Validation:
      - must be positive
      - minimum 0.5 seconds (buffer too short creates too many tiny chunks)
      - maximum 30 seconds (avoid long silence delays)
    """
    fallback_seconds = WHISPER_WS_CHUNK_SECONDS if default_seconds is None else default_seconds

    if raw is None:
        return max(1, int(fallback_seconds * SAMPLE_RATE))

    try:
        seconds = float(raw)
    except (TypeError, ValueError):
        logger.warning("Invalid chunk_seconds=%r, fallback to default %.2fs", raw, fallback_seconds)
        return max(1, int(fallback_seconds * SAMPLE_RATE))

    if not seconds or seconds <= 0:
        return max(1, int(fallback_seconds * SAMPLE_RATE))

    clamped = max(CHUNK_SECONDS_MIN, min(CHUNK_SECONDS_MAX, seconds))
    return max(1, int(clamped * SAMPLE_RATE))


# ── WebSocket 실시간 STT ──────────────────────────────────────────────────

@app.websocket("/ws/stt")
async def websocket_stt(ws: WebSocket, language: Optional[str] = None, chunk_seconds: Optional[str] = None):
    await ws.accept()
    logger.info(f"WebSocket connected. Language: {language or 'auto'}")

    if model is None:
        await ws.send_json({"error": "Model not loaded"})
        await ws.close()
        return

    chunk_threshold_samples = _parse_ws_chunk_samples(chunk_seconds)
    audio_buffer = np.array([], dtype=np.float32)

    try:
        while True:
            data = await ws.receive_bytes()
            chunk = np.frombuffer(data, dtype=np.float32)
            audio_buffer = np.concatenate([audio_buffer, chunk])

            if len(audio_buffer) < chunk_threshold_samples:
                continue

            segments, info = model.transcribe(
                audio_buffer,
                language=language or None,
                vad_filter=True,
                beam_size=5,
            )

            texts = [seg.text for seg in segments]
            if texts:
                result_text = "".join(texts).strip()
                if result_text:
                    await ws.send_json({"text": result_text, "language": info.language})

            audio_buffer = np.array([], dtype=np.float32)
    except WebSocketDisconnect:
        logger.info("WebSocket disconnected.")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        await ws.close()


# ── Web UI ─────────────────────────────────────────────────────────────────

@app.get("/")
async def serve_index():
    index_path = WEB_DIR / "index.html"
    if index_path.exists():
        return FileResponse(index_path)
    return PlainTextResponse("Web UI not found. Place index.html in ./web/", status_code=404)


if WEB_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")


# ── Health ─────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return JSONResponse({
        "status": "ok",
        "model": MODEL_NAME,
        "device": DEVICE,
        "compute_type": COMPUTE_TYPE,
        "model_loaded": model is not None,
    })


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
