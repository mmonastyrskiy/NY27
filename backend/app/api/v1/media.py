from typing import Annotated

from fastapi import APIRouter, Path, Query
from fastapi.responses import FileResponse

from ...core.config import MediaKind
from ...schemas.media import MediaRead
from ...services import media_service
from ..deps import AppSettings, DbSession

router = APIRouter(prefix="/media", tags=["media"])


@router.get("", response_model=list[MediaRead], summary="Список медиафайлов")
def list_media_endpoint(
    db: DbSession,
    kind: MediaKind | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[MediaRead]:
    """Вернуть метаданные медиафайлов от новых к старым.

    Можно отфильтровать по виду (`kind=photo` или `kind=video`) и запросить
    страницу через `limit` и `offset`.
    """

    items = media_service.list_media(db, kind=kind, limit=limit, offset=offset)
    return [MediaRead.model_validate(item) for item in items]


@router.get("/{media_id}", response_model=MediaRead, summary="Метаданные медиафайла")
def get_media_endpoint(
    media_id: Annotated[int, Path(ge=1)],
    db: DbSession,
) -> MediaRead:
    """Вернуть метаданные одного медиафайла по его числовому идентификатору."""

    return MediaRead.model_validate(media_service.get_media(db, media_id))


@router.get(
    "/{kind}/{filename}",
    response_class=FileResponse,
    summary="Получить медиафайл",
    response_description="Содержимое файла",
)
def get_media_file_endpoint(
    kind: MediaKind,
    filename: str,
    db: DbSession,
    settings: AppSettings,
) -> FileResponse:
    """Отдать физический файл из `video/` или `photo/` с корректным MIME-типом."""

    path, media = media_service.get_media_file(db, settings, kind=kind, filename=filename)
    return FileResponse(
        path=path,
        media_type=media.mime_type,
        filename=media.original_name,
        content_disposition_type="inline",
    )
