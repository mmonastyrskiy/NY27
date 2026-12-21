from typing import Annotated

from fastapi import APIRouter, Path, Query
from fastapi.responses import FileResponse
from pydantic import AfterValidator

from ...core.config import MediaKind
from ...schemas.media import MediaRead
from ...services import media_service
from ..deps import AppSettings, DbSession

router = APIRouter(prefix="/media", tags=["media"])


def _normalize_folder_query(value: str | None) -> str | None:
    if value is None:
        return None
    return media_service.normalize_folder(value)


@router.get("", response_model=list[MediaRead], summary="Список медиафайлов")
def list_media_endpoint(
    db: DbSession,
    kind: MediaKind | None = None,
    folder: Annotated[
        str | None,
        Query(
            max_length=1024,
            description="Папка относительно корня вида, включая вложенные; пустая — корень",
        ),
        AfterValidator(_normalize_folder_query),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[MediaRead]:
    """Вернуть метаданные медиафайлов от новых к старым.

    Можно отфильтровать по виду (`kind=photo`, `kind=video` или `kind=music`) и папке
    (`folder=contest1` вернёт файлы из `contest1/` и всех её подпапок,
    `folder=` — только корень). Страница запрашивается через `limit` и `offset`.
    """

    items = media_service.list_media(db, kind=kind, folder=folder, limit=limit, offset=offset)
    return [MediaRead.model_validate(item) for item in items]


@router.get("/{media_id}", response_model=MediaRead, summary="Метаданные медиафайла")
def get_media_endpoint(
    media_id: Annotated[int, Path(ge=1)],
    db: DbSession,
) -> MediaRead:
    """Вернуть метаданные одного медиафайла по его числовому идентификатору."""

    return MediaRead.model_validate(media_service.get_media(db, media_id))


@router.get(
    "/{kind}/{filename:path}",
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
    """Отдать физический файл из `photo/`, `video/` или `music/` с корректным MIME.

    `filename` — путь относительно корня вида, например `uuid.jpg`,
    `contest1/uuid.jpg` или `contest1/track.mp3`. Для аудио Starlette
    `FileResponse` поддерживает HTTP Range, поэтому перемотка работает.
    """

    path, media = media_service.get_media_file(db, settings, kind=kind, filename=filename)
    return FileResponse(
        path=path,
        media_type=media.mime_type,
        filename=media.original_name,
        content_disposition_type="inline",
    )
