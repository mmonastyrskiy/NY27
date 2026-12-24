from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models as _models  # noqa: F401  # регистрирует ORM-модели в Base.metadata
from .api.v1.router import api_router
from .core.config import APP_VERSION, Settings, get_settings
from .core.exceptions import register_exception_handlers
from .db.session import Base, create_database, ensure_media_schema
from .services import media_service, snow_globe_service


def create_app(settings: Settings | None = None) -> FastAPI:
    """Собрать приложение FastAPI с настройками и подключением к БД."""

    resolved_settings = settings or get_settings()
    engine, session_factory = create_database(resolved_settings.database_url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        # Номерной пул, ожидающий ход и история живут только в памяти:
        # каждый старт процесса начинает лотерею заново.
        _app.state.snow_globe_runtime = snow_globe_service.SnowGlobeRuntime(
            resolved_settings.snow_globe_n
        )
        resolved_settings.ensure_storage_directories()
        Base.metadata.create_all(bind=engine)
        ensure_media_schema(engine)
        with session_factory() as session:
            snow_globe_service.ensure_mock_prizes(session)
            media_service.sync_media_from_storage(session, resolved_settings)
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title=resolved_settings.app_name,
        version=APP_VERSION,
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.session_factory = session_factory
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_exception_handlers(app)
    app.include_router(api_router, prefix=resolved_settings.api_v1_prefix)

    @app.get("/", tags=["system"], summary="Корень API")
    def root() -> dict[str, str]:
        return {"name": resolved_settings.app_name, "docs": "/docs", "health": "/health"}

    @app.get("/health", tags=["system"], summary="Проверка доступности сервиса")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
