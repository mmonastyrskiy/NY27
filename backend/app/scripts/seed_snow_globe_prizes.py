"""Идемпотентная загрузка продового каталога «Снежного шара» из JSON.

Пример:
    cd backend
    python -m app.scripts.seed_snow_globe_prizes /path/to/prizes.json

Команда всегда пишет только `source = "prod"`: не трогает моковые строки,
журнал выдач и строки, отсутствующие в файле. Тело файла валидируется целиком
до единственной транзакции записи.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from sqlalchemy.orm import Session

from ..core.config import Settings, get_settings
from ..db.session import Base, create_database
from ..schemas.snow_globe import SnowGlobeSeedPrize
from ..services import snow_globe_service


def load_seed_file(path: Path) -> list[SnowGlobeSeedPrize]:
    """Прочитать JSON-файл и провалидировать весь каталог."""

    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise snow_globe_service.SnowGlobeSeedError(f"Не удалось прочитать файл: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise snow_globe_service.SnowGlobeSeedError(f"Некорректный JSON: {exc}") from exc
    return snow_globe_service.validate_seed_payload(payload)


def seed_from_file(session: Session, path: Path) -> tuple[int, int]:
    items = load_seed_file(path)
    return snow_globe_service.seed_prod_prizes(session, items)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.scripts.seed_snow_globe_prizes",
        description="Идемпотентно загрузить продовый каталог «Снежного шара» из JSON",
    )
    parser.add_argument("path", type=Path, help="Путь к JSON-файлу с массивом призов")
    return parser


def main(argv: Sequence[str] | None = None, settings: Settings | None = None) -> int:
    args = build_parser().parse_args(argv)
    resolved_settings = settings or get_settings()
    try:
        items = load_seed_file(args.path)
        engine, session_factory = create_database(resolved_settings.database_url)
        try:
            Base.metadata.create_all(bind=engine)
            with session_factory() as session:
                created, updated = snow_globe_service.seed_prod_prizes(session, items)
        finally:
            engine.dispose()
    except snow_globe_service.SnowGlobeSeedError as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:  # noqa: BLE001 - CLI обязан вернуть понятный код ошибки
        print(f"Ошибка загрузки каталога: {exc}", file=sys.stderr)
        return 1

    print(
        f"Каталог загружен: создано {created}, обновлено {updated}, " f"всего в файле {len(items)}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
