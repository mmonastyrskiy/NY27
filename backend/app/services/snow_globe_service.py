"""Бизнес-логика новогодней лотереи «Снежный шар».

Каждая оставшаяся единица тиража — равновероятный билет. Источник
случайности — только `secrets.randbelow`, системный CSPRNG.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from datetime import UTC, datetime
from threading import RLock
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..core.config import Settings
from ..core.exceptions import (
    SnowGlobeNotReadyError,
    SnowGlobeNumbersExhaustedError,
    SnowGlobeSoldOutError,
    SnowGlobeTurnNotCurrentError,
)
from ..models.snow_globe import SnowGlobePrize
from ..schemas.snow_globe import (
    SnowGlobeHistoryEntry,
    SnowGlobeNumbersRead,
    SnowGlobePendingTurn,
    SnowGlobePrizeRead,
    SnowGlobePrizeSnapshot,
    SnowGlobeRevealResult,
    SnowGlobeSeedPrize,
    SnowGlobeSource,
    SnowGlobeStage,
    SnowGlobeStateRead,
    SnowGlobeStatus,
    SnowGlobeTurnRead,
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


@dataclass(frozen=True)
class _PendingTurn:
    id: str
    number: int
    opened_at: datetime
    source: SnowGlobeSource


@dataclass(frozen=True)
class _HistoryEntry:
    turn_id: str
    number: int
    prize: SnowGlobePrizeSnapshot
    drawn_at: datetime


@dataclass
class _SourceSession:
    pending: _PendingTurn | None = None
    issued_numbers: set[int] = field(default_factory=set)
    history: list[_HistoryEntry] = field(default_factory=list)
    completed: dict[str, _HistoryEntry] = field(default_factory=dict)


@dataclass
class SnowGlobeRuntime:
    """Неперсистентная номерная сессия лотереи одного процесса backend.

    Объект создаётся заново при старте приложения. Номера, ожидающий ход и
    история живут только здесь и исчезают при перезапуске. Остатки призов
    по-прежнему хранятся в SQLite.
    """

    n: int
    lock: RLock = field(default_factory=RLock)
    sessions: dict[SnowGlobeSource, _SourceSession] = field(
        default_factory=lambda: {
            "mock": _SourceSession(),
            "prod": _SourceSession(),
        }
    )

    def session(self, source: SnowGlobeSource) -> _SourceSession:
        return self.sessions[source]


def _prize_snapshot(prize: SnowGlobePrize) -> SnowGlobePrizeSnapshot:
    return SnowGlobePrizeSnapshot(
        id=prize.id,
        emoji=prize.emoji,
        title=prize.title,
        description=prize.description,
    )


def _pending_read(pending: _PendingTurn) -> SnowGlobePendingTurn:
    return SnowGlobePendingTurn(
        id=pending.id,
        number=pending.number,
        opened_at=pending.opened_at,
    )


def _history_read(entry: _HistoryEntry) -> SnowGlobeHistoryEntry:
    return SnowGlobeHistoryEntry(
        turn_id=entry.turn_id,
        number=entry.number,
        prize=entry.prize,
        drawn_at=entry.drawn_at,
    )


def _turn_read(pending: _PendingTurn) -> SnowGlobeTurnRead:
    return SnowGlobeTurnRead(
        turn_id=pending.id,
        number=pending.number,
        opened_at=pending.opened_at,
        source=pending.source,
    )


def _reveal_read(entry: _HistoryEntry, source: SnowGlobeSource) -> SnowGlobeRevealResult:
    return SnowGlobeRevealResult(
        turn_id=entry.turn_id,
        number=entry.number,
        prize=entry.prize,
        drawn_at=entry.drawn_at,
        source=source,
    )


def get_state(
    db: Session,
    settings: Settings,
    runtime: SnowGlobeRuntime,
) -> SnowGlobeStateRead:
    """Собрать состояние источника, не меняя остатки, номера и историю."""

    with runtime.lock:
        requested = requested_source(settings)
        source, fallback = resolve_source(db, settings)
        prizes = _active_prizes(db, source)
        session = runtime.session(source)
        pending = session.pending
        issued = len(session.issued_numbers)
        stage: SnowGlobeStage = 2 if pending is not None else 1
        return SnowGlobeStateRead(
            requested_source=requested,
            source=source,
            fallback_to_mock=fallback,
            status=_status_for(prizes),
            stage=stage,
            pending_turn=_pending_read(pending) if pending is not None else None,
            numbers=SnowGlobeNumbersRead(
                n=runtime.n,
                issued=issued,
                available=runtime.n - issued,
            ),
            history=[_history_read(entry) for entry in reversed(session.history)],
            prizes=[_prize_read(prize) for prize in prizes],
        )


def _begin_immediate(db: Session) -> None:
    """Начать транзакцию с блокировкой записи SQLite.

    `BEGIN IMMEDIATE` берёт RESERVED-lock до чтения остатков, поэтому
    параллельные изменения остатков сериализуются и не могут списать одну
    единицу тиража дважды.
    """

    if db.in_transaction():
        # Чтение до вызова второго этапа могло открыть обычную транзакцию.
        db.commit()
    db.execute(text("BEGIN IMMEDIATE"))


def _choose_number(n: int, issued: set[int]) -> int:
    """Равновероятно выбрать свободный номер и вернуть его как число 1..N."""

    available = n - len(issued)
    if available <= 0:
        raise SnowGlobeNumbersExhaustedError("Все номера разыграны")

    rank = secrets.randbelow(available)
    candidate = 1
    for used in sorted(issued):
        gap = used - candidate
        if rank < gap:
            return candidate + rank
        rank -= gap
        candidate = used + 1
    return candidate + rank


def _new_turn_id(runtime: SnowGlobeRuntime) -> str:
    while True:
        identifier = str(uuid4())
        if all(
            not (
                (session.pending is not None and session.pending.id == identifier)
                or identifier in session.completed
            )
            for session in runtime.sessions.values()
        ):
            return identifier


def start_turn(
    db: Session,
    settings: Settings,
    runtime: SnowGlobeRuntime,
) -> tuple[SnowGlobeTurnRead, bool]:
    """Первый этап: выдать и зарезервировать уникальный номер.

    Возвращает ответ и признак создания нового хода. Повтор при существующем
    ожидающем ходе возвращает тот же номер без нового резервирования.
    """

    with runtime.lock:
        source, _fallback = resolve_source(db, settings)
        session = runtime.session(source)
        if session.pending is not None:
            return _turn_read(session.pending), False

        prizes = _active_prizes(db, source)
        if not prizes:
            raise SnowGlobeNotReadyError("В каталоге нет активных призов")
        if not any(prize.quantity_remaining > 0 for prize in prizes):
            raise SnowGlobeSoldOutError("Все призы разыграны")
        if len(session.issued_numbers) >= runtime.n:
            raise SnowGlobeNumbersExhaustedError("Все номера разыграны")

        number = _choose_number(runtime.n, session.issued_numbers)
        pending = _PendingTurn(
            id=_new_turn_id(runtime),
            number=number,
            opened_at=datetime.now(UTC),
            source=source,
        )
        session.issued_numbers.add(number)
        session.pending = pending
        return _turn_read(pending), True


def _find_pending(
    runtime: SnowGlobeRuntime,
    turn_id: str,
) -> tuple[_PendingTurn, _SourceSession] | None:
    for session in runtime.sessions.values():
        if session.pending is not None and session.pending.id == turn_id:
            return session.pending, session
    return None


def _find_completed(
    runtime: SnowGlobeRuntime,
    turn_id: str,
) -> tuple[_HistoryEntry, SnowGlobeSource] | None:
    for source, session in runtime.sessions.items():
        entry = session.completed.get(turn_id)
        if entry is not None:
            return entry, source
    return None


def reveal_prize(
    db: Session,
    runtime: SnowGlobeRuntime,
    turn_id: str,
) -> tuple[SnowGlobeRevealResult, bool]:
    """Второй этап: выбрать приз для ожидающего хода и завершить его.

    Приз выбирается только здесь. Номер и источник уже закреплены за ходом.
    Повтор для завершённого хода возвращает сохранённый результат, не тратя
    тираж повторно. Возвращает результат и признак первой выдачи.
    """

    with runtime.lock:
        completed = _find_completed(runtime, turn_id)
        if completed is not None:
            entry, source = completed
            return _reveal_read(entry, source), False

        found = _find_pending(runtime, turn_id)
        if found is None:
            raise SnowGlobeTurnNotCurrentError("Ход не найден в текущей сессии лотереи")
        pending, session = found

        try:
            _begin_immediate(db)
            prizes = _active_prizes(db, pending.source)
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
            snapshot = _prize_snapshot(chosen)
            drawn_at = datetime.now(UTC)
            db.commit()
        except Exception:
            db.rollback()
            raise

        entry = _HistoryEntry(
            turn_id=pending.id,
            number=pending.number,
            prize=snapshot,
            drawn_at=drawn_at,
        )
        session.pending = None
        session.history.append(entry)
        session.completed[entry.turn_id] = entry
        return _reveal_read(entry, pending.source), True


def ensure_mock_prizes(db: Session) -> int:
    """Подготовить демо-каталог при старте backend.

    Пустой моковый каталог первично наполняется из кодовой фикстуры. Если
    моковые строки уже есть, их остатки восстанавливаются до
    `quantity_total`, но названия, описания, активность и порядок не
    перезаписываются. Боевые строки `prod` не затрагиваются.
    """

    # Фикстура читается и валидируется всегда: её некорректность — ошибка
    # конфигурации сервера даже если строки уже когда-то были созданы.
    fixtures = load_mock_prizes()
    existing = list(db.scalars(select(SnowGlobePrize).where(SnowGlobePrize.source == "mock")).all())
    if existing:
        now = datetime.now(UTC)
        changed = False
        for prize in existing:
            if prize.quantity_remaining != prize.quantity_total:
                prize.quantity_remaining = prize.quantity_total
                prize.updated_at = now
                changed = True
        if changed:
            db.commit()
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
