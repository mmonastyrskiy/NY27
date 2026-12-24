from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

MediaKind = Literal["photo", "video", "music"]

APP_VERSION = "1.0.0"
UPLOAD_CHUNK_SIZE = 1024 * 1024

# Расширение -> допустимые MIME-типы для каждого вида медиа.
# Первый MIME-тип в кортеже — канонический: его получает файл при сканировании
# хранилища. Остальные — допустимые алиасы для загрузки через API.
ALLOWED_MIME_TYPES: dict[MediaKind, dict[str, tuple[str, ...]]] = {
    "photo": {
        "jpg": ("image/jpeg",),
        "jpeg": ("image/jpeg",),
        "png": ("image/png",),
        "gif": ("image/gif",),
        "webp": ("image/webp",),
    },
    "video": {
        "mp4": ("video/mp4",),
        "webm": ("video/webm",),
        "mov": ("video/quicktime",),
        "avi": ("video/x-msvideo",),
        "mkv": ("video/x-matroska",),
    },
    "music": {
        "mp3": ("audio/mpeg", "audio/mp3"),
        "m4a": ("audio/mp4", "audio/x-m4a"),
        "aac": ("audio/aac",),
        "ogg": ("audio/ogg",),
        "wav": ("audio/wav", "audio/x-wav", "audio/wave"),
        "flac": ("audio/flac", "audio/x-flac"),
        "opus": ("audio/opus", "audio/ogg"),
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
    upload_music_dir: Path = Path("./music")
    # Каталог с JSON-манифестами конкурсов. По умолчанию — `app/contests`
    # рядом с кодом, поэтому путь не зависит от текущей рабочей директории.
    contests_dir: Path = Path(__file__).resolve().parent.parent / "contests"
    max_upload_size_mb: int = Field(default=100, gt=0)
    cors_origins: str = "http://localhost:3000"
    # Серверная настройка источника «Снежного шара». Включение — только точное
    # значение `1`; отсутствие переменной, `0`, пустая строка и любое другое
    # значение означают запрошенный продовый каталог из SQLite.
    snow_globe_use_mock: str = "1"
    # Верхняя граница номеров «Снежного шара» (1..N). Читается при старте
    # backend; перезапуск одновременно начинает новую номерную сессию.
    snow_globe_n: int = Field(default=15, ge=1)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def snow_globe_use_mock_enabled(self) -> bool:
        return self.snow_globe_use_mock == "1"

    def upload_dir(self, kind: MediaKind) -> Path:
        directories: dict[MediaKind, Path] = {
            "photo": self.upload_photo_dir,
            "video": self.upload_video_dir,
            "music": self.upload_music_dir,
        }
        return directories[kind]

    def ensure_storage_directories(self) -> None:
        for directory in (
            self.upload_photo_dir,
            self.upload_video_dir,
            self.upload_music_dir,
        ):
            directory.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    return Settings()
