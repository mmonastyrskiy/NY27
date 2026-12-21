import os
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import (
    ALLOWED_MIME_TYPES,
    UPLOAD_CHUNK_SIZE,
    MediaKind,
    Settings,
)
from ..core.exceptions import (
    FileTooLargeError,
    MediaNotFoundError,
    UnsupportedMediaTypeError,
)
from ..models.media import Media


def _validate_upload(upload: UploadFile, kind: MediaKind) -> tuple[str, str, str]:
    """Проверить имя, расширение и MIME-тип; вернуть нормализованные значения."""

    raw_name = upload.filename or ""
    original_name = raw_name.replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not original_name:
        raise UnsupportedMediaTypeError("Не указано имя файла")

    extension = Path(original_name).suffix.lower().lstrip(".")
    allowed_for_kind = ALLOWED_MIME_TYPES[kind]
    if extension not in allowed_for_kind:
        allowed = ", ".join(sorted(allowed_for_kind))
        raise UnsupportedMediaTypeError(f"Неподдерживаемое расширение файла. Допустимые: {allowed}")

    mime_type = (upload.content_type or "").split(";", 1)[0].strip().lower()
    if mime_type not in allowed_for_kind[extension]:
        raise UnsupportedMediaTypeError(
            "MIME-тип файла не соответствует расширению или не разрешён"
        )

    return original_name, extension, mime_type


async def create_media(
    db: Session,
    settings: Settings,
    *,
    kind: MediaKind,
    upload: UploadFile,
) -> Media:
    """Потоково сохранить файл с уникальным именем и записать метаданные в БД."""

    try:
        original_name, extension, mime_type = _validate_upload(upload, kind)
        directory = settings.upload_dir(kind)
        directory.mkdir(parents=True, exist_ok=True)

        filename = f"{uuid.uuid4()}.{extension}"
        final_path = directory / filename
        temp_path = directory / f".{filename}.{uuid.uuid4().hex}.part"
        size = 0

        try:
            with temp_path.open("wb") as destination:
                while chunk := await upload.read(UPLOAD_CHUNK_SIZE):
                    size += len(chunk)
                    if size > settings.max_upload_size_bytes:
                        raise FileTooLargeError(settings.max_upload_size_mb)
                    destination.write(chunk)
            os.replace(temp_path, final_path)
        except BaseException:
            temp_path.unlink(missing_ok=True)
            final_path.unlink(missing_ok=True)
            raise

        media = Media(
            filename=filename,
            folder="",
            original_name=original_name,
            mime_type=mime_type,
            size=size,
            kind=kind,
        )
        db.add(media)
        try:
            db.commit()
        except Exception:
            db.rollback()
            final_path.unlink(missing_ok=True)
            raise
        db.refresh(media)
        return media
    finally:
        await upload.close()


def list_media(
    db: Session,
    *,
    kind: MediaKind | None = None,
    folder: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[Media]:
    """Вернуть медиафайлы от новых к старым с фильтром по виду и папке.

    `folder` задаёт папку относительно корня хранилища вида. В выборку попадают
    файлы из неё и из всех вложенных папок; пустая строка выбирает только корень.
    """

    statement = select(Media)
    if kind is not None:
        statement = statement.where(Media.kind == kind)
    if folder is not None:
        normalized_folder = normalize_folder(folder)
        if normalized_folder:
            statement = statement.where(
                Media.filename.startswith(f"{normalized_folder}/", autoescape=True)
            )
        else:
            statement = statement.where(Media.folder == "")
    statement = statement.order_by(Media.created_at.desc(), Media.id.desc())
    statement = statement.limit(limit).offset(offset)
    return list(db.scalars(statement).all())


def normalize_folder(folder: str) -> str:
    """Нормализовать путь папки относительно корня хранилища вида.

    Принимает `/contest1/`, `contest1/sub` и обратные слеши, возвращает
    `contest1` или `contest1/sub`. Пустая строка и `.` означают корень.
    Сегменты `..` и пустые сегменты запрещены.
    """

    normalized = folder.replace("\\", "/").strip("/")
    if normalized in ("", "."):
        return ""
    parts = normalized.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError("Некорректный путь папки")
    return "/".join(parts)


def _iter_storage_files(directory: Path) -> Iterator[tuple[Path, str]]:
    """Рекурсивно обойти файлы каталога, пропуская скрытые и внешние пути."""

    root = directory.resolve()
    for current_root, dirnames, filenames in os.walk(directory):
        dirnames[:] = sorted(name for name in dirnames if not name.startswith("."))
        current = Path(current_root)
        for name in sorted(filenames):
            if name.startswith("."):
                continue
            path = current / name
            if not path.is_file():
                continue
            try:
                path.resolve().relative_to(root)
            except ValueError:
                continue
            yield path, path.relative_to(directory).as_posix()


def sync_media_from_storage(db: Session, settings: Settings) -> list[Media]:
    """Зарегистрировать в БД файлы из `photo/`, `video/` и `music/` рекурсивно.

    Вызывается при старте приложения, чтобы файлы, скопированные в каталоги
    хранения вручную (включая вложенные папки вроде `photo/contest1/`),
    становились доступны через API. Скрытые файлы и каталоги, файлы вне
    хранилища и файлы с недопустимым расширением пропускаются. Уже известные
    БД файлы не дублируются. Время создания берётся из mtime файла. MIME-тип
    при сканировании берётся каноническим для расширения.
    """

    existing_filenames = set(db.scalars(select(Media.filename)).all())
    added: list[Media] = []

    for kind in ("photo", "video", "music"):
        directory = settings.upload_dir(kind)
        if not directory.is_dir():
            continue

        allowed_for_kind = ALLOWED_MIME_TYPES[kind]
        for path, relative_path in _iter_storage_files(directory):
            if relative_path in existing_filenames:
                continue

            extension = path.suffix.lower().lstrip(".")
            mime_types = allowed_for_kind.get(extension)
            if not mime_types:
                continue

            stat = path.stat()
            media = Media(
                filename=relative_path,
                folder=relative_path.rpartition("/")[0],
                original_name=path.name,
                mime_type=mime_types[0],
                size=stat.st_size,
                kind=kind,
                created_at=datetime.fromtimestamp(stat.st_mtime, tz=UTC),
            )
            db.add(media)
            existing_filenames.add(relative_path)
            added.append(media)

    if added:
        db.commit()
        for media in added:
            db.refresh(media)

    return added


def get_media(db: Session, media_id: int) -> Media:
    media = db.get(Media, media_id)
    if media is None:
        raise MediaNotFoundError("Медиафайл не найден")
    return media


def get_media_by_filename(db: Session, *, kind: MediaKind, filename: str) -> Media | None:
    """Найти запись медиафайла по пути относительно корня вида."""

    statement = select(Media).where(Media.kind == kind, Media.filename == filename)
    return db.scalar(statement)


def get_media_file(
    db: Session,
    settings: Settings,
    *,
    kind: MediaKind,
    filename: str,
) -> tuple[Path, Media]:
    """Найти запись и физический файл для отдачи через API."""

    statement = select(Media).where(Media.kind == kind, Media.filename == filename)
    media = db.scalar(statement)
    if media is None:
        raise MediaNotFoundError("Медиафайл не найден")

    directory = settings.upload_dir(kind).resolve()
    path = (directory / media.filename).resolve()
    if not path.is_relative_to(directory):
        raise MediaNotFoundError("Медиафайл не найден")
    if not path.is_file():
        raise MediaNotFoundError("Файл отсутствует в хранилище")
    return path, media
