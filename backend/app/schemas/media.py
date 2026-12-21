from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, field_validator

from ..core.config import MediaKind


class MediaRead(BaseModel):
    """Публичное представление медиафайла."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    folder: str
    original_name: str
    mime_type: str
    size: int
    kind: MediaKind
    created_at: datetime

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, value: datetime) -> datetime:
        # SQLite не хранит часовой пояс, поэтому наивное время считаем UTC.
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
