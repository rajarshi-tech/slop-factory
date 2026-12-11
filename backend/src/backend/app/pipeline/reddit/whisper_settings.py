import json
import threading
from pathlib import Path
from typing import Literal

from app.utils.storage import reddit_config_dir


WhisperModelChoice = Literal["whisperx", "faster-whisper"]
SUPPORTED_WHISPER_MODELS = ("whisperx", "faster-whisper")
DEFAULT_WHISPER_MODEL: WhisperModelChoice = "whisperx"
_SETTINGS_LOCK = threading.RLock()


def _settings_path() -> Path:
    return reddit_config_dir() / "whisper.json"


def get_whisper_settings() -> dict[str, WhisperModelChoice]:
    with _SETTINGS_LOCK:
        settings_path = _settings_path()
        if not settings_path.exists():
            return {"model": DEFAULT_WHISPER_MODEL}
        try:
            settings = json.loads(settings_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise RuntimeError(f"Could not read Reddit Whisper settings: {exc}") from exc
        if not isinstance(settings, dict) or settings.get("model") not in SUPPORTED_WHISPER_MODELS:
            raise RuntimeError("Reddit Whisper settings are invalid.")
        return {"model": settings["model"]}


def save_whisper_settings(model: WhisperModelChoice) -> None:
    with _SETTINGS_LOCK:
        settings_path = _settings_path()
        temporary_path = settings_path.with_suffix(".json.tmp")
        try:
            temporary_path.write_text(json.dumps({"model": model}, indent=2), encoding="utf-8")
            temporary_path.replace(settings_path)
        except OSError as exc:
            raise RuntimeError(f"Could not save Reddit Whisper settings: {exc}") from exc
