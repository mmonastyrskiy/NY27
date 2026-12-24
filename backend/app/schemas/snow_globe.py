from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    field_serializer,
    field_validator,
)

SnowGlobeSource = Literal["mock", "prod"]
SnowGlobeStatus = Literal["open", "sold_out", "not_ready"]
SnowGlobeStage = Literal[1, 2]


def _as_utc(value: datetime) -> datetime:
    """SQLite отдаёт naive datetime — считаем его UTC и нормализуем для ответа."""

    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


class SnowGlobePrizeRead(BaseModel):
    """Публичный приз: описание, общий тираж и текущий остаток."""

    id: str
    emoji: str
    title: str
    description: str
    quantity_total: int
    quantity_remaining: int


class SnowGlobePrizeSnapshot(BaseModel):
    """Снимок полей приза в журнале выдачи."""

    id: str
    emoji: str
    title: str
    description: str


class SnowGlobePendingTurn(BaseModel):
    """Выданный номер, ожидающий второго этапа. Приза здесь ещё нет."""

    id: str
    number: int
    opened_at: datetime

    @field_validator("opened_at")
    @classmethod
    def _normalize_opened_at(cls, value: datetime) -> datetime:
        return _as_utc(value)

    @field_serializer("opened_at")
    def _serialize_opened_at(self, value: datetime) -> str:
        return _as_utc(value).isoformat().replace("+00:00", "Z")


class SnowGlobeNumbersRead(BaseModel):
    """Сколько номеров уже выдано и сколько осталось в диапазоне 1..N."""

    n: int
    issued: int
    available: int


class SnowGlobeHistoryEntry(BaseModel):
    """Завершённый ход: выигравший номер и снимок приза."""

    turn_id: str
    number: int
    prize: SnowGlobePrizeSnapshot
    drawn_at: datetime

    @field_validator("drawn_at")
    @classmethod
    def _normalize_drawn_at(cls, value: datetime) -> datetime:
        return _as_utc(value)

    @field_serializer("drawn_at")
    def _serialize_drawn_at(self, value: datetime) -> str:
        return _as_utc(value).isoformat().replace("+00:00", "Z")


class SnowGlobeStateRead(BaseModel):
    requested_source: SnowGlobeSource
    source: SnowGlobeSource
    fallback_to_mock: bool
    status: SnowGlobeStatus
    stage: SnowGlobeStage
    pending_turn: SnowGlobePendingTurn | None
    numbers: SnowGlobeNumbersRead
    history: list[SnowGlobeHistoryEntry]
    prizes: list[SnowGlobePrizeRead]


class SnowGlobeTurnRead(BaseModel):
    """Номер, выданный на первом этапе; приза в ответе нет."""

    turn_id: str
    number: int
    opened_at: datetime
    source: SnowGlobeSource

    @field_validator("opened_at")
    @classmethod
    def _normalize_opened_at(cls, value: datetime) -> datetime:
        return _as_utc(value)

    @field_serializer("opened_at")
    def _serialize_opened_at(self, value: datetime) -> str:
        return _as_utc(value).isoformat().replace("+00:00", "Z")


class SnowGlobeRevealResult(BaseModel):
    """Результат успешного второго этапа."""

    turn_id: str
    number: int
    prize: SnowGlobePrizeSnapshot
    drawn_at: datetime
    source: SnowGlobeSource

    @field_validator("drawn_at")
    @classmethod
    def _normalize_drawn_at(cls, value: datetime) -> datetime:
        return _as_utc(value)

    @field_serializer("drawn_at")
    def _serialize_drawn_at(self, value: datetime) -> str:
        return _as_utc(value).isoformat().replace("+00:00", "Z")


class SnowGlobeSeedPrize(BaseModel):
    """Строка входного JSON для CLI заполнения продового каталога."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    emoji: str = Field(min_length=1)
    title: str = Field(min_length=1)
    description: str = Field(min_length=1)
    quantity: StrictInt = Field(ge=1)
    is_active: StrictBool = True
    sort_order: StrictInt = 0

    @field_validator("id", "emoji", "title", "description")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("строка не должна быть пустой")
        return value
