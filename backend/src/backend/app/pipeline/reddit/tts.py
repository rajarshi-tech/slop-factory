import json
import logging
import threading
from pathlib import Path
from typing import Any

from app.utils.storage import reddit_config_dir


logger = logging.getLogger(__name__)
DEFAULT_TTS_MODEL = "tts_models/en/jenny/jenny"
_MODEL_CATALOG_LOCK = threading.Lock()
_SETTINGS_LOCK = threading.RLock()
_available_models: list[str] | None = None
_catalog_error: str | None = None
_catalog_loaded = False


def load_available_models(refresh: bool = False) -> list[str]:
    """Load Coqui's model catalog once per process, or explicitly refresh it."""
    global _available_models, _catalog_error, _catalog_loaded
    with _MODEL_CATALOG_LOCK:
        if _catalog_loaded and not refresh:
            if _catalog_error:
                raise RuntimeError(_catalog_error)
            return list(_available_models or [])

        try:
            from TTS.api import TTS

            models = TTS().list_models()
            if not isinstance(models, list) or not all(isinstance(model, str) for model in models):
                raise RuntimeError("Coqui TTS returned an invalid model catalog.")
            _available_models = models
            _catalog_error = None
            _catalog_loaded = True
            logger.info("Reddit TTS: loaded %d available Coqui models", len(models))
            return list(models)
        except Exception as exc:
            _available_models = []
            _catalog_error = f"Could not load Coqui TTS models: {exc}"
            _catalog_loaded = True
            logger.exception("Reddit TTS: failed to load the Coqui model catalog")
            raise RuntimeError(_catalog_error) from exc


def model_catalog_state() -> dict[str, Any]:
    return {
        "models": list(_available_models or []),
        "error": _catalog_error,
    }


def _settings_path() -> Path:
    return reddit_config_dir() / "tts.json"


def get_tts_settings() -> dict[str, str | None]:
    with _SETTINGS_LOCK:
        settings_path = _settings_path()
        if not settings_path.exists():
            return {
                "model": DEFAULT_TTS_MODEL,
                "sample_audio_filename": None,
                "sample_audio_revision": None,
            }
        try:
            settings = json.loads(settings_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise RuntimeError(f"Could not read Reddit TTS settings: {exc}") from exc
        if not isinstance(settings, dict) or not isinstance(settings.get("model"), str):
            raise RuntimeError("Reddit TTS settings are invalid.")
        filename = settings.get("sample_audio_filename")
        revision = settings.get("sample_audio_revision")
        if filename is not None and not isinstance(filename, str):
            raise RuntimeError("Reddit TTS sample-audio setting is invalid.")
        if revision is not None and not isinstance(revision, str):
            raise RuntimeError("Reddit TTS sample-audio revision is invalid.")
        return {
            "model": settings["model"],
            "sample_audio_filename": filename,
            "sample_audio_revision": revision,
        }


def save_tts_settings(settings: dict[str, str | None]) -> None:
    with _SETTINGS_LOCK:
        settings_path = _settings_path()
        temporary_path = settings_path.with_suffix(".json.tmp")
        temporary_path.write_text(json.dumps(settings, indent=2), encoding="utf-8")
        temporary_path.replace(settings_path)


def sample_audio_path(settings: dict[str, str | None]) -> Path | None:
    filename = settings.get("sample_audio_filename")
    if filename is None:
        return None
    if Path(filename).name != filename or not filename.startswith("voice_sample_"):
        raise RuntimeError("Reddit TTS sample-audio setting contains an invalid filename.")
    from app.utils.storage import reddit_assets_dir

    path = reddit_assets_dir() / filename
    return path if path.is_file() else None


def model_uses_sample_audio(model_name: str) -> bool:
    normalized_name = model_name.lower().replace("_", "-")
    return (
        "xtts" in normalized_name
        or "your-tts" in normalized_name
        or "voice-cloning" in normalized_name
        or "voice cloning" in normalized_name
        or "voice-clone" in normalized_name
    )
