from datetime import UTC, datetime

from sqlalchemy import BigInteger, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from ..db.session import Base


class Media(Base):
    """Метаданные загруженного или найденного в хранилище фото, видео или музыки."""

    __tablename__ = "media"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # Путь относительно корня хранилища вида: `uuid.jpg` или `contest1/uuid.jpg`.
    filename: Mapped[str] = mapped_column(String(1024), unique=True, nullable=False)
    # Папка относительно корня хранилища; пустая строка — файлы в корне.
    folder: Mapped[str] = mapped_column(String(1024), nullable=False, default="")
    original_name: Mapped[str] = mapped_column(String(512), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(127), nullable=False)
    size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
    )
