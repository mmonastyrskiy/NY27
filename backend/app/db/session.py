from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    """Базовый класс декларативных ORM-моделей."""


def _ensure_sqlite_parent(database: str | None) -> None:
    if not database or database == ":memory:" or database.startswith("file:"):
        return
    Path(database).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)


def create_database(database_url: str) -> tuple[Engine, sessionmaker[Session]]:
    """Создать движок и фабрику сессий; для SQLite заранее создать директорию БД."""

    url = make_url(database_url)
    connect_args: dict[str, object] = {}
    if url.get_backend_name() == "sqlite":
        _ensure_sqlite_parent(url.database)
        connect_args["check_same_thread"] = False
        # Параллельные draw ждут освобождения RESERVED-lock, а не падают
        # мгновенно с SQLITE_BUSY.
        connect_args["timeout"] = 30

    engine = create_engine(database_url, connect_args=connect_args)
    session_factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    return engine, session_factory


def ensure_media_schema(engine: Engine) -> None:
    """Добавить колонку `folder` в уже существующую таблицу `media`.

    Alembic в проекте не используется, а `create_all` не изменяет существующие
    таблицы, поэтому для старых SQLite-баз колонка добавляется этим запросом.
    """

    inspector = inspect(engine)
    if "media" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("media")}
    if "folder" in columns:
        return
    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE media ADD COLUMN folder VARCHAR(1024) NOT NULL DEFAULT ''")
        )
