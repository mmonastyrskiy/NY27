from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from ..db.session import Base


def _utc_now() -> datetime:
    return datetime.now(UTC)


class SnowGlobePrize(Base):
    """Приз каталога «Снежного шара» вместе с его тиражом и остатком."""

    __tablename__ = "snow_globe_prizes"
    __table_args__ = (
        CheckConstraint("source IN ('mock', 'prod')", name="ck_snow_globe_prizes_source"),
        CheckConstraint("length(id) > 0", name="ck_snow_globe_prizes_id_nonempty"),
        CheckConstraint("length(emoji) > 0", name="ck_snow_globe_prizes_emoji_nonempty"),
        CheckConstraint("length(title) > 0", name="ck_snow_globe_prizes_title_nonempty"),
        CheckConstraint(
            "length(description) > 0",
            name="ck_snow_globe_prizes_description_nonempty",
        ),
        CheckConstraint("quantity_total >= 1", name="ck_snow_globe_prizes_total_positive"),
        CheckConstraint(
            "quantity_remaining >= 0",
            name="ck_snow_globe_prizes_remaining_nonnegative",
        ),
        CheckConstraint(
            "quantity_remaining <= quantity_total",
            name="ck_snow_globe_prizes_remaining_not_above_total",
        ),
    )

    source: Mapped[str] = mapped_column(String(16), primary_key=True)
    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    emoji: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(256), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    quantity_total: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("1"),
    )
    sort_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class SnowGlobeDraw(Base):
    """Legacy-журнал одношаговой лотереи; новая механика его не использует.

    Таблица остаётся в схеме, чтобы не удалять данные прежних установок.
    Номерная сессия и история нового «Снежного шара» живут только в памяти.
    """

    __tablename__ = "snow_globe_draws"
    __table_args__ = (
        UniqueConstraint("source", "number", name="uq_snow_globe_draws_source_number"),
        CheckConstraint("source IN ('mock', 'prod')", name="ck_snow_globe_draws_source"),
        CheckConstraint("number >= 1", name="ck_snow_globe_draws_number_positive"),
        CheckConstraint("length(prize_id) > 0", name="ck_snow_globe_draws_prize_id_nonempty"),
        CheckConstraint("length(emoji) > 0", name="ck_snow_globe_draws_emoji_nonempty"),
        CheckConstraint("length(title) > 0", name="ck_snow_globe_draws_title_nonempty"),
        CheckConstraint(
            "length(description) > 0",
            name="ck_snow_globe_draws_description_nonempty",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    prize_id: Mapped[str] = mapped_column(String(128), nullable=False)
    emoji: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(256), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    drawn_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
