from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse


class AppError(Exception):
    """Базовая ошибка приложения с машиночитаемым кодом."""

    status_code: int = status.HTTP_400_BAD_REQUEST
    code: str = "app_error"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class UnsupportedMediaTypeError(AppError):
    status_code = status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
    code = "unsupported_media_type"


class FileTooLargeError(AppError):
    status_code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
    code = "file_too_large"

    def __init__(self, max_size_mb: int) -> None:
        super().__init__(f"Файл превышает допустимый размер: {max_size_mb} МБ")


class MediaNotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "media_not_found"


class ContestNotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "contest_not_found"


class ContestQuestionNotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    code = "question_not_found"


class ContestNotReadyError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "contest_not_ready"


class SnowGlobeDrawForbiddenError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    code = "snow_globe_draw_forbidden"


class SnowGlobeSoldOutError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "snow_globe_sold_out"


class SnowGlobeNotReadyError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "snow_globe_not_ready"


class SnowGlobeNumbersExhaustedError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "snow_globe_numbers_exhausted"


class SnowGlobeTurnNotCurrentError(AppError):
    status_code = status.HTTP_409_CONFLICT
    code = "snow_globe_turn_not_current"


async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "code": exc.code},
    )


def register_exception_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, app_error_handler)  # type: ignore[arg-type]
