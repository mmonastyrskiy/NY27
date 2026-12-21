import shutil
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    """Изолированные БД и хранилища во временной директории."""

    contests_dir = tmp_path / "contests"
    bundled_contests = Path(__file__).resolve().parents[1] / "app" / "contests"
    if bundled_contests.is_dir():
        # Копируем манифесты в tmp_path, чтобы тесты не меняли реальные файлы,
        # но при этом видели штатный набор конкурсов (ti-cozel).
        shutil.copytree(bundled_contests, contests_dir)

    return Settings(
        _env_file=None,
        app_name="Media API Test",
        database_url=f"sqlite:///{(tmp_path / 'test.db').as_posix()}",
        upload_video_dir=tmp_path / "video",
        upload_photo_dir=tmp_path / "photo",
        upload_music_dir=tmp_path / "music",
        contests_dir=contests_dir,
        max_upload_size_mb=1,
        cors_origins="http://localhost:3000",
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
def client(app: FastAPI) -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client
