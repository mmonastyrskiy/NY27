import os
import uuid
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
    limit: int = 100,
    offset: int = 0,
) -> list[Media]:
    """Вернуть медиафайлы от новых к старым с фильтром по виду."""

    statement = select(Media)
    if kind is not None:
        statement = statement.where(Media.kind == kind)
    statement = statement.order_by(Media.created_at.desc(), Media.id.desc())
    statement = statement.limit(limit).offset(offset)
    return list(db.scalars(statement).all())


def get_media(db: Session, media_id: int) -> Media:
    media = db.get(Media, media_id)
    if media is None:
        raise MediaNotFoundError("Медиафайл не найден")
    return media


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

    path = settings.upload_dir(kind) / media.filename
    if not path.is_file():
        raise MediaNotFoundError("Файл отсутствует в хранилище")
    return path, media
