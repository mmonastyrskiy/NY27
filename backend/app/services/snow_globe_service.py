"""Бизнес-логика новогодней лотереи «Снежный шар».

Каждая оставшаяся единица тиража — равновероятный билет. Источник
случайности — только `secrets.randbelow`, системный CSPRNG.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime

from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..core.config import Settings
from ..core.exceptions import (
    SnowGlobeNotReadyError,
    SnowGlobeSoldOutError,
)
from ..models.snow_globe import SnowGlobeDraw, SnowGlobePrize
from ..schemas.snow_globe import (
    SnowGlobeDrawResponse,
    SnowGlobeLastDraw,
    SnowGlobePrizeRead,
    SnowGlobePrizeSnapshot,
    SnowGlobeSeedPrize,
    SnowGlobeSource,
    SnowGlobeStateRead,
    SnowGlobeStatus,
)
from ..snow_globe.mock_prizes import load_mock_prizes

ACTIVE_SOURCE_MOCK: SnowGlobeSource = "mock"
ACTIVE_SOURCE_PROD: SnowGlobeSource = "prod"


class SnowGlobeSeedError(ValueError):
    """Ошибка содержимого файла загрузки продового каталога."""


def requested_source(settings: Settings) -> SnowGlobeSource:
    """`mock` только при точном значении настройки `1`, иначе запрошен `prod`."""

    return "mock" if settings.snow_globe_use_mock_enabled else "prod"


def has_active_prod_prizes(db: Session) -> bool:
    row = db.scalar(
        select(SnowGlobePrize.id)
        .where(
            SnowGlobePrize.source == ACTIVE_SOURCE_PROD,
            SnowGlobePrize.is_active.is_(True),
        )
        .limit(1)
    )
    return row is not None


def resolve_source(db: Session, settings: Settings) -> tuple[SnowGlobeSource, bool]:
    """Фактический источник запроса и признак автоматического fallback.

    Fallback включается только при запрошенном `prod` и полном отсутствии
    активных продовых строк. Активные строки с нулевым остатком — это
    `sold_out`, а не пустой каталог.
    """

    requested = requested_source(settings)
    if requested == "mock":
        return "mock", False
    if has_active_prod_prizes(db):
        return "prod", False
    return "mock", True


def _active_prizes(db: Session, source: SnowGlobeSource) -> list[SnowGlobePrize]:
    return list(
        db.scalars(
            select(SnowGlobePrize)
            .where(
                SnowGlobePrize.source == source,
                SnowGlobePrize.is_active.is_(True),
            )
            .order_by(SnowGlobePrize.sort_order, SnowGlobePrize.id)
        ).all()
    )


def _status_for(prizes: list[SnowGlobePrize]) -> SnowGlobeStatus:
    if not prizes:
        return "not_ready"
    if any(prize.quantity_remaining > 0 for prize in prizes):
        return "open"
    return "sold_out"


def _prize_read(prize: SnowGlobePrize) -> SnowGlobePrizeRead:
    return SnowGlobePrizeRead(
        id=prize.id,
        emoji=prize.emoji,
        title=prize.title,
        description=prize.description,
        quantity_total=prize.quantity_total,
        quantity_remaining=prize.quantity_remaining,
    )


def _last_draw(db: Session, source: SnowGlobeSource) -> SnowGlobeLastDraw | None:
    draw = db.scalar(
        select(SnowGlobeDraw)
        .where(SnowGlobeDraw.source == source)
        .order_by(SnowGlobeDraw.number.desc())
        .limit(1)
    )
    if draw is None:
        return None
    return SnowGlobeLastDraw(
        number=draw.number,
        prize=SnowGlobePrizeSnapshot(
            id=draw.prize_id,
            emoji=draw.emoji,
            title=draw.title,
            description=draw.description,
        ),
        drawn_at=draw.drawn_at,
    )


def _draws_count(db: Session, source: SnowGlobeSource) -> int:
    count = db.scalar(
        select(func.count()).select_from(SnowGlobeDraw).where(SnowGlobeDraw.source == source)
    )
    return int(count or 0)


def get_state(db: Session, settings: Settings) -> SnowGlobeStateRead:
    """Собрать публичное состояние лотереи, не меняя остатки и журнал."""

    requested = requested_source(settings)
    source, fallback = resolve_source(db, settings)
    prizes = _active_prizes(db, source)
    return SnowGlobeStateRead(
        requested_source=requested,
        source=source,
        fallback_to_mock=fallback,
        status=_status_for(prizes),
        draws_count=_draws_count(db, source),
        last_draw=_last_draw(db, source),
        prizes=[_prize_read(prize) for prize in prizes],
    )


def _begin_immediate(db: Session) -> None:
    """Начать транзакцию с блокировкой записи SQLite.

    `BEGIN IMMEDIATE` берёт RESERVED-lock до чтения остатков, поэтому
    параллельные draw сериализуются и не могут списать одну единицу тиража
    дважды.
    """

    if db.in_transaction():
        # Чтение до вызова draw (например, в юнит-тестах сервиса) могло открыть
        # обычную транзакцию. Для записи нужна явная IMMEDIATE-транзакция.
        db.commit()
    db.execute(text("BEGIN IMMEDIATE"))


def draw_prize(db: Session, settings: Settings) -> SnowGlobeDrawResponse:
    """Случайно выбрать доступную единицу тиража и записать ход.

    Всё чтение остатков, выбор, списание и запись снимка происходят в одной
    транзакции с блокировкой записи. Любая ошибка откатывает и остаток, и
    журнал.
    """

    try:
        _begin_immediate(db)
        requested = requested_source(settings)
        source, fallback = resolve_source(db, settings)
        prizes = _active_prizes(db, source)
        if not prizes:
            raise SnowGlobeNotReadyError("В каталоге нет активных призов")

        available = [prize for prize in prizes if prize.quantity_remaining > 0]
        total_tickets = sum(prize.quantity_remaining for prize in available)
        if total_tickets <= 0:
            raise SnowGlobeSoldOutError("Все призы разыграны")

        ticket = secrets.randbelow(total_tickets)
        chosen: SnowGlobePrize | None = None
        for prize in available:
            if ticket < prize.quantity_remaining:
                chosen = prize
                break
            ticket -= prize.quantity_remaining
        if chosen is None:  # pragma: no cover - защита от нарушения инварианта
            raise SnowGlobeSoldOutError("Все призы разыграны")

        chosen.quantity_remaining -= 1
        chosen.updated_at = datetime.now(UTC)

        latest_number = db.scalar(
            select(func.max(SnowGlobeDraw.number)).where(SnowGlobeDraw.source == source)
        )
        number = int(latest_number or 0) + 1
        drawn_at = datetime.now(UTC)
        draw = SnowGlobeDraw(
            source=source,
            number=number,
            prize_id=chosen.id,
            emoji=chosen.emoji,
            title=chosen.title,
            description=chosen.description,
            drawn_at=drawn_at,
        )
        db.add(draw)
        db.flush()

        status: SnowGlobeStatus = (
            "open" if any(prize.quantity_remaining > 0 for prize in prizes) else "sold_out"
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return SnowGlobeDrawResponse(
        number=number,
        prize=SnowGlobePrizeSnapshot(
            id=chosen.id,
            emoji=chosen.emoji,
            title=chosen.title,
            description=chosen.description,
        ),
        drawn_at=drawn_at,
        requested_source=requested,
        source=source,
        fallback_to_mock=fallback,
        status=status,
    )


def ensure_mock_prizes(db: Session) -> int:
    """Первично наполнить `source = "mock"` из кодовой фикстуры.

    Если в таблице уже есть хотя бы одна моковая строка, ничего не меняется:
    израсходованные остатки и изменения каталога переживают рестарт.
    """

    # Фикстура читается и валидируется всегда: её некорректность — ошибка
    # конфигурации сервера даже если строки уже когда-то были созданы.
    fixtures = load_mock_prizes()
    existing = db.scalar(select(SnowGlobePrize.id).where(SnowGlobePrize.source == "mock").limit(1))
    if existing is not None:
        return 0

    now = datetime.now(UTC)
    for item in fixtures:
        db.add(
            SnowGlobePrize(
                source="mock",
                id=item.id,
                emoji=item.emoji,
                title=item.title,
                description=item.description,
                quantity_total=item.quantity,
                quantity_remaining=item.quantity,
                is_active=True,
                sort_order=item.sort_order,
                created_at=now,
                updated_at=now,
            )
        )
    db.commit()
    return len(fixtures)


def validate_seed_payload(payload: object) -> list[SnowGlobeSeedPrize]:
    """Провалидировать весь JSON заполнения продового каталога до записи."""

    if not isinstance(payload, list):
        raise SnowGlobeSeedError("Ожидается JSON-массив объектов призов")
    items: list[SnowGlobeSeedPrize] = []
    identifiers: set[str] = set()
    try:
        for raw in payload:
            item = SnowGlobeSeedPrize.model_validate(raw)
            if item.id in identifiers:
                raise SnowGlobeSeedError(f"Повторяющийся id в файле: {item.id}")
            identifiers.add(item.id)
            items.append(item)
    except ValidationError as exc:
        raise SnowGlobeSeedError(f"Некорректные данные приза: {exc}") from exc
    return items


def seed_prod_prizes(db: Session, items: list[SnowGlobeSeedPrize]) -> tuple[int, int]:
    """Идемпотентно добавить/обновить продовые строки.

    Отсутствующие в файле строки не удаляются. Для существующей строки
    `quantity` — новый общий тираж: уже выданное количество сохраняется, а
    остаток равен `quantity - issued`. Уменьшение ниже уже выданного
    отклоняется без частичной записи. Моковые строки и журнал не меняются.
    """

    if db.in_transaction():
        db.commit()
    db.execute(text("BEGIN IMMEDIATE"))
    try:
        ids = [item.id for item in items]
        existing: dict[str, SnowGlobePrize] = {}
        if ids:
            rows = db.scalars(
                select(SnowGlobePrize).where(
                    SnowGlobePrize.source == ACTIVE_SOURCE_PROD,
                    SnowGlobePrize.id.in_(ids),
                )
            ).all()
            existing = {row.id: row for row in rows}

        plans: list[tuple[SnowGlobeSeedPrize, SnowGlobePrize | None, int, int]] = []
        for item in items:
            row = existing.get(item.id)
            if row is None:
                plans.append((item, None, item.quantity, item.quantity))
                continue
            issued = row.quantity_total - row.quantity_remaining
            if item.quantity < issued:
                raise SnowGlobeSeedError(
                    f"Тираж приза {item.id} меньше уже выданного количества "
                    f"({item.quantity} < {issued})"
                )
            plans.append((item, row, item.quantity, item.quantity - issued))

        now = datetime.now(UTC)
        created = 0
        updated = 0
        for item, row, total, remaining in plans:
            if row is None:
                db.add(
                    SnowGlobePrize(
                        source=ACTIVE_SOURCE_PROD,
                        id=item.id,
                        emoji=item.emoji,
                        title=item.title,
                        description=item.description,
                        quantity_total=total,
                        quantity_remaining=remaining,
                        is_active=item.is_active,
                        sort_order=item.sort_order,
                        created_at=now,
                        updated_at=now,
                    )
                )
                created += 1
                continue
            row.emoji = item.emoji
            row.title = item.title
            row.description = item.description
            row.quantity_total = total
            row.quantity_remaining = remaining
            if "is_active" in item.model_fields_set:
                row.is_active = item.is_active
            if "sort_order" in item.model_fields_set:
                row.sort_order = item.sort_order
            row.updated_at = now
            updated += 1
        db.commit()
    except Exception:
        db.rollback()
        raise
    return created, updated
