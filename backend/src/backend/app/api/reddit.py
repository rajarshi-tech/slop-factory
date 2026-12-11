import json
import logging
import re
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Literal, Optional

from fastapi import APIRouter, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from app.pipeline.reddit import database
from app.pipeline.reddit.pipeline import BACKGROUND_VIDEO, process_item
from app.pipeline.reddit.tts import (
    get_tts_settings,
    load_available_models,
    model_catalog_state,
    model_uses_sample_audio,
    sample_audio_path,
    save_tts_settings,
)
from app.pipeline.reddit.whisper_settings import (
    SUPPORTED_WHISPER_MODELS,
    WhisperModelChoice,
    get_whisper_settings,
    save_whisper_settings,
)
from app.utils.storage import reddit_assets_dir, reddit_item_dir


router = APIRouter()
logger = logging.getLogger(__name__)
_ITEM_ID_PATTERN = re.compile(r"^[0-9a-f]{32}$")
_MAX_BACKGROUND_SIZE = 1024 * 1024 * 1024
_MAX_VOICE_SAMPLE_SIZE = 25 * 1024 * 1024
_VOICE_SAMPLE_EXTENSIONS = {".wav", ".mp3", ".flac", ".ogg", ".m4a"}


class RedditIngestRequest(BaseModel):
    text: str = Field(min_length=1, max_length=100_000)
    title: Optional[str] = Field(default=None, max_length=200)
    source_url: Optional[str] = Field(default=None, max_length=2048)
    subreddit: Optional[str] = Field(default=None, max_length=100)


class ItemIdsRequest(BaseModel):
    item_ids: list[str] = Field(min_length=1)


class RedditSubtitleConfig(BaseModel):
    enabled: bool = True
    style: Literal["plain", "karaoke_sentence", "word_level"] = "word_level"
    font_name: str = Field(default="Arial", min_length=1, max_length=100, pattern=r"^[^,\r\n]+$")
    font_size: int = Field(default=64, ge=12, le=200)
    highlight_color: str = Field(default="&H00FFFF&", pattern=r"^&H(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})&?$")
    normal_color: str = Field(default="&HFFFFFF&", pattern=r"^&H(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})&?$")
    outline_color: str = Field(default="&H000000&", pattern=r"^&H(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})&?$")
    outline_width: float = Field(default=2, ge=0, le=10)
    shadow: float = Field(default=1, ge=0, le=10)
    bold: bool = True
    position: Literal["center", "bottom_center", "bottom_center_up"] = "center"


class RedditProcessRequest(ItemIdsRequest):
    subtitle_config: RedditSubtitleConfig = Field(default_factory=RedditSubtitleConfig)


class RedditTTSModelRequest(BaseModel):
    model: str = Field(min_length=1, max_length=500)


class RedditWhisperModelRequest(BaseModel):
    model: WhisperModelChoice


def _reddit_settings_response() -> dict[str, object]:
    settings = get_tts_settings()
    return {
        "tts": settings,
        "whisper": get_whisper_settings(),
        "sample_audio_configured": sample_audio_path(settings) is not None,
        "sample_audio_required": model_uses_sample_audio(str(settings["model"])),
    }


def _validate_item_ids(item_ids: list[str]) -> list[str]:
    unique_ids = list(dict.fromkeys(item_ids))
    if any(not _ITEM_ID_PATTERN.fullmatch(item_id) for item_id in unique_ids):
        raise HTTPException(status_code=400, detail="One or more Reddit item IDs are invalid.")
    return unique_ids


def _metadata_path(item_id: str) -> Path:
    return reddit_item_dir(item_id) / "metadata.json"


@router.get("/settings")
def get_reddit_settings():
    try:
        return _reddit_settings_response()
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/tts/models")
def get_reddit_tts_models():
    try:
        load_available_models()
    except RuntimeError:
        pass
    return model_catalog_state()


@router.post("/tts/models/refresh")
def refresh_reddit_tts_models():
    try:
        models = load_available_models(refresh=True)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"models": models, "error": None}


@router.put("/settings/tts-model")
def update_reddit_tts_model(request: RedditTTSModelRequest):
    try:
        models = load_available_models()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if request.model not in models:
        raise HTTPException(status_code=400, detail="Choose a Coqui TTS model from the available model list.")
    try:
        settings = get_tts_settings()
        settings["model"] = request.model
        save_tts_settings(settings)
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    try:
        return _reddit_settings_response()
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.put("/settings/whisper-model")
def update_reddit_whisper_model(request: RedditWhisperModelRequest):
    if request.model not in SUPPORTED_WHISPER_MODELS:
        raise HTTPException(status_code=400, detail="Choose a supported Reddit transcription model.")
    try:
        save_whisper_settings(request.model)
        return _reddit_settings_response()
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/settings/voice-sample")
async def upload_reddit_voice_sample(file: UploadFile = File(...)):
    extension = Path(file.filename or "").suffix.lower()
    if extension not in _VOICE_SAMPLE_EXTENSIONS:
        await file.close()
        raise HTTPException(
            status_code=400,
            detail="Upload a WAV, MP3, FLAC, OGG, or M4A voice sample.",
        )

    assets_dir = reddit_assets_dir()
    sample_name = f"voice_sample_{uuid.uuid4().hex}{extension}"
    sample_path = assets_dir / sample_name
    temporary_path = assets_dir / f"{sample_name}.tmp"
    size = 0
    saved = False
    try:
        with temporary_path.open("wb") as target:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > _MAX_VOICE_SAMPLE_SIZE:
                    raise HTTPException(status_code=413, detail="Voice sample exceeds the 25 MB limit.")
                target.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="The voice sample is empty.")
        temporary_path.replace(sample_path)

        settings = get_tts_settings()
        previous_sample = settings.get("sample_audio_filename")
        settings["sample_audio_filename"] = sample_name
        settings["sample_audio_revision"] = uuid.uuid4().hex
        save_tts_settings(settings)
        saved = True
        if (
            previous_sample
            and Path(previous_sample).name == previous_sample
            and previous_sample.startswith("voice_sample_")
        ):
            previous_path = assets_dir / previous_sample
            if previous_path != sample_path:
                try:
                    previous_path.unlink(missing_ok=True)
                except OSError:
                    logger.warning("Could not remove the previous Reddit voice sample: %s", previous_path)
    except HTTPException:
        raise
    except (OSError, RuntimeError) as exc:
        logger.exception("Could not save Reddit voice sample")
        raise HTTPException(status_code=500, detail=f"Failed to store voice sample: {exc}") from exc
    finally:
        temporary_path.unlink(missing_ok=True)
        if not saved:
            sample_path.unlink(missing_ok=True)
        await file.close()

    return {
        "sample_audio_filename": sample_name,
        "sample_audio_configured": True,
        "size_bytes": size,
    }


@router.post("")
@router.post("/ingest")
def ingest_reddit_text(request: RedditIngestRequest):
    text = request.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Text content cannot be blank.")

    title = (request.title or "").strip()
    if not title:
        title = next((line.strip() for line in text.splitlines() if line.strip()), "")[:200]
    if not title:
        raise HTTPException(status_code=422, detail="A title or non-empty first line is required.")

    item_id = uuid.uuid4().hex
    item_dir = reddit_item_dir(item_id)
    now = datetime.now().isoformat()
    metadata = {
        "id": item_id,
        "source": "reddit",
        "title": title,
        "url": request.source_url,
        "subreddit": request.subreddit,
        "statistics": {"views": 0, "likes": 0, "comments": 0},
        "details": {"text_length": len(text)},
        "pipeline": {
            "audio_generated": False,
            "subtitles_generated": False,
            "video_generated": False,
        },
        "processing_state": "pending",
        "created_at": now,
        "updated_at": now,
    }

    try:
        script_tmp = item_dir / "script.txt.tmp"
        script_tmp.write_text(text, encoding="utf-8")
        script_tmp.replace(item_dir / "script.txt")
        metadata_tmp = item_dir / "metadata.json.tmp"
        metadata_tmp.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
        metadata_tmp.replace(item_dir / "metadata.json")
        job = database.insert_job(
            item_id=item_id,
            title=title,
            text_content=text,
            source_url=request.source_url,
            subreddit=request.subreddit,
        )
        job.pop("text_content", None)
    except Exception as exc:
        shutil.rmtree(item_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"Failed to queue Reddit text: {exc}") from exc

    return {"job": job, "created": True}


@router.get("")
def list_reddit_jobs():
    jobs = database.get_all_jobs()
    return {"jobs": jobs, "count": len(jobs)}


@router.websocket("/ws")
async def reddit_jobs_socket(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            await websocket.send_json({"jobs": database.get_all_jobs()})
            await websocket.receive_text()
    except WebSocketDisconnect:
        return


@router.get("/background-video")
def get_background_video_status():
    return {
        "configured": BACKGROUND_VIDEO.is_file(),
        "filename": BACKGROUND_VIDEO.name if BACKGROUND_VIDEO.is_file() else None,
    }


@router.post("/background-video")
async def upload_background_video(file: UploadFile = File(...)):
    if Path(file.filename or "").suffix.lower() != ".mp4":
        raise HTTPException(status_code=400, detail="The background video must be an MP4 file.")

    assets_dir = reddit_assets_dir()
    temporary_path = assets_dir / "gameplay.mp4.tmp"
    size = 0
    try:
        with temporary_path.open("wb") as target:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > _MAX_BACKGROUND_SIZE:
                    raise HTTPException(status_code=413, detail="Background video exceeds the 1 GB limit.")
                target.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="The background video is empty.")
        temporary_path.replace(BACKGROUND_VIDEO)
    except HTTPException:
        temporary_path.unlink(missing_ok=True)
        raise
    except OSError as exc:
        temporary_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Failed to store background video: {exc}") from exc
    finally:
        await file.close()

    return {"configured": True, "filename": BACKGROUND_VIDEO.name, "size_bytes": size}


@router.post("/process")
def process_reddit_items(request: RedditProcessRequest):
    item_ids = _validate_item_ids(request.item_ids)
    subtitle_config = request.subtitle_config.model_dump()
    try:
        whisper_settings = get_whisper_settings()
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    results = {}
    for item_id in item_ids:
        job = database.get_job(item_id)
        if job is None:
            results[item_id] = {"status": "failed", "error": "Reddit item not found."}
            continue
        if job["video_state"] == "archived":
            results[item_id] = {"status": "failed", "error": "Archived items cannot be processed."}
            continue
        if job["job_status"] in {
            "loading_tts", "generating_audio", "loading_whisper",
            "transcribing", "aligning", "generating_video",
        }:
            results[item_id] = {"status": "failed", "error": "This item is already being processed."}
            continue
        if job["job_status"] == "completed":
            metadata_path = _metadata_path(item_id)
            output_path = reddit_item_dir(item_id) / f"{item_id}.mp4"
            if metadata_path.is_file():
                with metadata_path.open("r", encoding="utf-8") as file:
                    metadata = json.load(file)
                saved_whisper_settings = metadata.get("whisper_settings", {"model": "whisperx"})
                if (
                    metadata.get("subtitle_config") == subtitle_config
                    and (
                        not subtitle_config["enabled"]
                        or saved_whisper_settings == whisper_settings
                    )
                    and output_path.is_file()
                ):
                    results[item_id] = {"status": "already_processed"}
                    continue

        try:
            results[item_id] = process_item(item_id, subtitle_config)
        except Exception as exc:
            logger.exception("Reddit processing failed for item %s", item_id)
            database.update_job(
                item_id,
                job_status="failed",
                processing_state="failed",
                error_message=str(exc),
            )
            metadata_path = _metadata_path(item_id)
            if metadata_path.is_file():
                try:
                    with metadata_path.open("r", encoding="utf-8") as file:
                        metadata = json.load(file)
                    metadata["processing_state"] = "failed"
                    metadata["error_message"] = str(exc)
                    metadata["updated_at"] = datetime.now().isoformat()
                    temporary_path = metadata_path.with_suffix(".json.tmp")
                    temporary_path.write_text(
                        json.dumps(metadata, indent=2, ensure_ascii=False),
                        encoding="utf-8",
                    )
                    temporary_path.replace(metadata_path)
                except (OSError, json.JSONDecodeError):
                    logger.exception("Could not persist failure metadata for Reddit item %s", item_id)
            results[item_id] = {"status": "failed", "error": str(exc)}
    return {"results": results}


@router.post("/archive")
@router.put("/archive")
def archive_reddit_items(request: ItemIdsRequest):
    item_ids = _validate_item_ids(request.item_ids)
    count = database.archive_jobs(item_ids)
    return {"status": "success", "archived_count": count, "item_ids": item_ids}


@router.post("/unarchive")
@router.put("/unarchive")
def unarchive_reddit_items(request: ItemIdsRequest):
    item_ids = _validate_item_ids(request.item_ids)
    count = database.unarchive_jobs(item_ids)
    return {"status": "success", "unarchived_count": count, "item_ids": item_ids}


@router.delete("")
def delete_reddit_items(request: ItemIdsRequest):
    item_ids = _validate_item_ids(request.item_ids)
    for item_id in item_ids:
        item_dir = reddit_item_dir(item_id)
        if item_dir.is_dir():
            shutil.rmtree(item_dir)
    deleted_count = database.delete_jobs(item_ids)
    return {"status": "success", "deleted_count": deleted_count, "item_ids": item_ids}


@router.get("/{item_id}")
def get_reddit_item(item_id: str):
    item_id = _validate_item_ids([item_id])[0]
    job = database.get_job(item_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Reddit item {item_id} not found.")

    metadata_path = _metadata_path(item_id)
    metadata = {}
    if metadata_path.is_file():
        with metadata_path.open("r", encoding="utf-8") as file:
            metadata = json.load(file)
    return {"job": job, "metadata": metadata}
