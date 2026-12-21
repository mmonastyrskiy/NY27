from typing import Annotated

from fastapi import APIRouter, File, UploadFile, status

from ...core.config import MediaKind
from ...schemas.media import MediaRead
from ...services import media_service
from ..deps import AppSettings, DbSession

router = APIRouter(prefix="/upload", tags=["upload"])

UPLOAD_ERROR_RESPONSES: dict[int | str, dict[str, str]] = {
    413: {"description": "Файл превышает MAX_UPLOAD_SIZE_MB"},
    415: {"description": "Недопустимый MIME-тип или расширение файла"},
}


async def _handle_upload(
    upload: UploadFile,
    kind: MediaKind,
    db: DbSession,
    settings: AppSettings,
) -> MediaRead:
    media = await media_service.create_media(db, settings, kind=kind, upload=upload)
    return MediaRead.model_validate(media)


@router.post(
    "/photo",
    response_model=MediaRead,
    status_code=status.HTTP_201_CREATED,
    summary="Загрузить фотографию",
    responses=UPLOAD_ERROR_RESPONSES,
)
async def upload_photo(
    file: Annotated[UploadFile, File(description="JPG, PNG, GIF или WebP")],
    db: DbSession,
    settings: AppSettings,
) -> MediaRead:
    """Принять изображение, проверить его и сохранить в `UPLOAD_PHOTO_DIR`.

    Возвращает метаданные созданного медиафайла. Имя на диске — `{uuid4}.{ext}`,
    оригинальное имя сохраняется в поле `original_name`.
    """

    return await _handle_upload(file, "photo", db, settings)


@router.post(
    "/music",
    response_model=MediaRead,
    status_code=status.HTTP_201_CREATED,
    summary="Загрузить музыку",
    responses=UPLOAD_ERROR_RESPONSES,
)
async def upload_music(
    file: Annotated[UploadFile, File(description="MP3, M4A, AAC, OGG, WAV, FLAC или OPUS")],
    db: DbSession,
    settings: AppSettings,
) -> MediaRead:
    """Принять аудиофайл, проверить его и сохранить в `UPLOAD_MUSIC_DIR`.

    Возвращает метаданные созданного медиафайла. Имя на диске — `{uuid4}.{ext}`,
    оригинальное имя сохраняется в поле `original_name`.
    """

    return await _handle_upload(file, "music", db, settings)


@router.post(
    "/video",
    response_model=MediaRead,
    status_code=status.HTTP_201_CREATED,
    summary="Загрузить видео",
    responses=UPLOAD_ERROR_RESPONSES,
)
async def upload_video(
    file: Annotated[UploadFile, File(description="MP4, WebM, MOV, AVI или MKV")],
    db: DbSession,
    settings: AppSettings,
) -> MediaRead:
    """Принять видео, проверить его и сохранить в `UPLOAD_VIDEO_DIR`.

    Возвращает метаданные созданного медиафайла. Имя на диске — `{uuid4}.{ext}`,
    оригинальное имя сохраняется в поле `original_name`.
    """

    return await _handle_upload(file, "video", db, settings)
