from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

MediaKind = Literal["photo", "video"]

APP_VERSION = "1.0.0"
UPLOAD_CHUNK_SIZE = 1024 * 1024

# Расширение -> допустимые MIME-типы для каждого вида медиа.
ALLOWED_MIME_TYPES: dict[MediaKind, dict[str, frozenset[str]]] = {
    "photo": {
        "jpg": frozenset({"image/jpeg"}),
        "jpeg": frozenset({"image/jpeg"}),
        "png": frozenset({"image/png"}),
        "gif": frozenset({"image/gif"}),
        "webp": frozenset({"image/webp"}),
    },
    "video": {
        "mp4": frozenset({"video/mp4"}),
        "webm": frozenset({"video/webm"}),
        "mov": frozenset({"video/quicktime"}),
        "avi": frozenset({"video/x-msvideo"}),
        "mkv": frozenset({"video/x-matroska"}),
    },
}


class Settings(BaseSettings):
    """Настройки сервиса. Значения читаются из переменных окружения и `.env`."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Media API"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./resources/app.db"
    upload_video_dir: Path = Path("./video")
    upload_photo_dir: Path = Path("./photo")
    # Каталог с JSON-манифестами конкурсов. По умолчанию — `app/contests`
    # рядом с кодом, поэтому путь не зависит от текущей рабочей директории.
    contests_dir: Path = Path(__file__).resolve().parent.parent / "contests"
    max_upload_size_mb: int = Field(default=100, gt=0)
    cors_origins: str = "http://localhost:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    def upload_dir(self, kind: MediaKind) -> Path:
        return self.upload_photo_dir if kind == "photo" else self.upload_video_dir

    def ensure_storage_directories(self) -> None:
        self.upload_photo_dir.mkdir(parents=True, exist_ok=True)
        self.upload_video_dir.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    return Settings()
