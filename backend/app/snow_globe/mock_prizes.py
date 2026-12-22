from __future__ import annotations

import json
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

MOCK_PRIZES_PATH = Path(__file__).with_name("mock_prizes.json")


class MockPrizesConfigError(RuntimeError):
    """Кодовая фикстура моковых призов отсутствует или некорректна."""


class MockPrizeFixture(BaseModel):
    """Одна строка кодовой фикстуры мокового каталога.

    В фикстуре тираж задаётся полем `quantity`: при первичном наполнении оно
    становится и `quantity_total`, и `quantity_remaining`.
    """

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    emoji: str = Field(min_length=1)
    title: str = Field(min_length=1)
    description: str = Field(min_length=1)
    quantity: int = Field(ge=1)
    sort_order: int = 0

    @field_validator("id", "emoji", "title", "description")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("строка не должна быть пустой")
        return value


def load_mock_prizes(path: Path | None = None) -> list[MockPrizeFixture]:
    """Прочитать и целиком провалидировать кодовую фикстуру моковых призов.

    Любая ошибка файла — ошибка конфигурации сервера, а не повод молча подставить
    пустой или частичный каталог.
    """

    fixture_path = path or MOCK_PRIZES_PATH
    try:
        payload = json.loads(fixture_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise MockPrizesConfigError(
            f"Не удалось прочитать фикстуру моковых призов {fixture_path}: {exc}"
        ) from exc

    if not isinstance(payload, list) or not payload:
        raise MockPrizesConfigError("Фикстура моковых призов должна быть непустым JSON-массивом")

    try:
        prizes = [MockPrizeFixture.model_validate(item) for item in payload]
    except ValidationError as exc:
        raise MockPrizesConfigError(f"Некорректная фикстура моковых призов: {exc}") from exc

    ids = [prize.id for prize in prizes]
    if len(ids) != len(set(ids)):
        raise MockPrizesConfigError("Фикстура моковых призов содержит повторяющиеся id")

    return prizes
