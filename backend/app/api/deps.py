from collections.abc import Generator
from typing import Annotated, cast

from fastapi import Depends, Request
from sqlalchemy.orm import Session, sessionmaker

from ..core.config import Settings
from ..services.snow_globe_service import SnowGlobeRuntime


def get_app_settings(request: Request) -> Settings:
    return cast(Settings, request.app.state.settings)


def get_db(request: Request) -> Generator[Session, None, None]:
    session_factory = cast(sessionmaker[Session], request.app.state.session_factory)
    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def get_snow_globe_runtime(request: Request) -> SnowGlobeRuntime:
    return cast(SnowGlobeRuntime, request.app.state.snow_globe_runtime)


DbSession = Annotated[Session, Depends(get_db)]
AppSettings = Annotated[Settings, Depends(get_app_settings)]
SnowGlobeRuntimeDep = Annotated[SnowGlobeRuntime, Depends(get_snow_globe_runtime)]
