import sqlite3
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.media import MediaRead

PHOTO_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF-ny27-photo"
VIDEO_BYTES = b"\x00\x00\x00\x18ftypmp42-ny27-video"
MUSIC_BYTES = b"ID3-NY27-music-track"


def _write(path: Path, content: bytes) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def test_startup_registers_existing_files(app: FastAPI, settings: Settings) -> None:
    photo = _write(settings.upload_photo_dir / "photo.JPG", PHOTO_BYTES)
    video = _write(settings.upload_video_dir / "clip.mp4", VIDEO_BYTES)
    _write(settings.upload_photo_dir / ".gitkeep", b"")
    _write(settings.upload_video_dir / ".hidden.mp4", b"")
    _write(settings.upload_video_dir / "notes.txt", b"not a video")
    (settings.upload_video_dir / "nested").mkdir()

    with TestClient(app) as client:
        response = client.get("/api/v1/media")
        assert response.status_code == 200
        items = [MediaRead.model_validate(item) for item in response.json()]

        assert {item.filename for item in items} == {"photo.JPG", "clip.mp4"}
        by_name = {item.filename: item for item in items}
        assert by_name["photo.JPG"].kind == "photo"
        assert by_name["photo.JPG"].mime_type == "image/jpeg"
        assert by_name["photo.JPG"].size == len(PHOTO_BYTES)
        assert by_name["photo.JPG"].original_name == "photo.JPG"
        assert abs(by_name["photo.JPG"].created_at.timestamp() - photo.stat().st_mtime) < 1e-3
        assert by_name["clip.mp4"].kind == "video"
        assert by_name["clip.mp4"].mime_type == "video/mp4"
        assert by_name["clip.mp4"].size == len(VIDEO_BYTES)

        file_response = client.get("/api/v1/media/video/clip.mp4")
        assert file_response.status_code == 200
        assert file_response.content == VIDEO_BYTES

    assert video.is_file()


def test_startup_scan_is_idempotent_and_picks_up_new_files(
    app: FastAPI,
    settings: Settings,
) -> None:
    _write(settings.upload_video_dir / "first.mp4", VIDEO_BYTES)

    with TestClient(app) as client:
        first = client.get("/api/v1/media").json()
        assert [item["filename"] for item in first] == ["first.mp4"]
        video_items = client.get("/api/v1/media", params={"kind": "video"}).json()
        assert video_items[0]["id"] == first[0]["id"]

    # Повторный старт не создаёт дублей уже известного файла.
    restarted = create_app(settings)
    with TestClient(restarted) as client:
        assert [item["filename"] for item in client.get("/api/v1/media").json()] == ["first.mp4"]

        _write(settings.upload_video_dir / "second.mp4", VIDEO_BYTES)
        _write(settings.upload_photo_dir / "new.png", PHOTO_BYTES)

        # Файлы, добавленные после старта, появятся только после перезапуска.
        assert len(client.get("/api/v1/media").json()) == 1

    restarted_again = create_app(settings)
    with TestClient(restarted_again) as client:
        items = client.get("/api/v1/media").json()
        assert {item["filename"] for item in items} == {"first.mp4", "second.mp4", "new.png"}
        assert len(items) == 3

        # Загрузка через API не конфликтует со сканированием при следующем старте.
        response = client.post(
            "/api/v1/upload/video",
            files={"file": ("upload.mp4", VIDEO_BYTES, "video/mp4")},
        )
        assert response.status_code == 201

    restarted_after_upload = create_app(settings)
    with TestClient(restarted_after_upload) as client:
        assert len(client.get("/api/v1/media").json()) == 4


def test_startup_scan_registers_nested_folders(app: FastAPI, settings: Settings) -> None:
    _write(settings.upload_photo_dir / "contest1" / "hero.jpg", PHOTO_BYTES)
    _write(settings.upload_photo_dir / "contest1" / "sub" / "detail.png", PHOTO_BYTES)
    _write(settings.upload_photo_dir / "contest2" / "other.jpg", PHOTO_BYTES)
    _write(settings.upload_photo_dir / "root.jpg", PHOTO_BYTES)
    _write(settings.upload_video_dir / "contest1" / "clip.mp4", VIDEO_BYTES)
    _write(settings.upload_photo_dir / "contest1" / ".hidden.jpg", PHOTO_BYTES)
    _write(settings.upload_photo_dir / ".secret" / "hidden.jpg", PHOTO_BYTES)
    _write(settings.upload_photo_dir / "contest1" / "readme.txt", b"not an image")

    with TestClient(app) as client:
        items = client.get("/api/v1/media").json()
        by_filename = {item["filename"]: item for item in items}
        assert set(by_filename) == {
            "contest1/hero.jpg",
            "contest1/sub/detail.png",
            "contest2/other.jpg",
            "root.jpg",
            "contest1/clip.mp4",
        }
        assert by_filename["contest1/hero.jpg"]["folder"] == "contest1"
        assert by_filename["contest1/hero.jpg"]["original_name"] == "hero.jpg"
        assert by_filename["contest1/hero.jpg"]["kind"] == "photo"
        assert by_filename["contest1/sub/detail.png"]["folder"] == "contest1/sub"
        assert by_filename["contest1/sub/detail.png"]["mime_type"] == "image/png"
        assert by_filename["root.jpg"]["folder"] == ""
        assert by_filename["contest1/clip.mp4"]["kind"] == "video"
        assert by_filename["contest1/clip.mp4"]["folder"] == "contest1"

        contest1 = client.get(
            "/api/v1/media",
            params={"kind": "photo", "folder": "contest1"},
        ).json()
        assert {item["filename"] for item in contest1} == {
            "contest1/hero.jpg",
            "contest1/sub/detail.png",
        }

        # Ведущие/конечные слеши не мешают фильтру, а вложенные папки входят в выборку.
        normalized = client.get(
            "/api/v1/media",
            params={"kind": "photo", "folder": "/contest1/"},
        ).json()
        assert {item["filename"] for item in normalized} == {
            "contest1/hero.jpg",
            "contest1/sub/detail.png",
        }

        contest2 = client.get(
            "/api/v1/media",
            params={"kind": "photo", "folder": "contest2"},
        ).json()
        assert [item["filename"] for item in contest2] == ["contest2/other.jpg"]

        root = client.get(
            "/api/v1/media",
            params={"kind": "photo", "folder": ""},
        ).json()
        assert [item["filename"] for item in root] == ["root.jpg"]

        assert client.get("/api/v1/media", params={"folder": "../etc"}).status_code == 422
        assert (
            client.get("/api/v1/media", params={"folder": "contest1/../contest2"}).status_code
            == 422
        )

        file_response = client.get("/api/v1/media/photo/contest1/sub/detail.png")
        assert file_response.status_code == 200
        assert file_response.content == PHOTO_BYTES
        assert file_response.headers["content-type"] == "image/png"
        assert client.get("/api/v1/media/photo/contest1/absent.jpg").status_code == 404


def test_snow_globe_background_music_is_separate_from_contest_tracks(
    app: FastAPI,
    settings: Settings,
) -> None:
    _write(settings.upload_music_dir / "snow-globe" / "02.mp3", MUSIC_BYTES)
    _write(settings.upload_music_dir / "snow-globe" / "10.mp3", MUSIC_BYTES)
    _write(settings.upload_music_dir / "meee-lodiya" / "1.mp3", MUSIC_BYTES)
    _write(settings.upload_music_dir / "root.mp3", MUSIC_BYTES)

    with TestClient(app) as client:
        response = client.get(
            "/api/v1/media",
            params={"kind": "music", "folder": "snow-globe"},
        )

        assert response.status_code == 200
        assert {item["filename"] for item in response.json()} == {
            "snow-globe/02.mp3",
            "snow-globe/10.mp3",
        }
        file_response = client.get("/api/v1/media/music/snow-globe/02.mp3")
        assert file_response.status_code == 200
        assert file_response.content == MUSIC_BYTES
        assert file_response.headers["content-type"] == "audio/mpeg"


def test_startup_adds_folder_column_to_existing_database(settings: Settings) -> None:
    _write(settings.upload_video_dir / "old.mp4", VIDEO_BYTES)
    _write(settings.upload_video_dir / "contest1" / "new.mp4", VIDEO_BYTES)

    database_path = Path(settings.database_url.removeprefix("sqlite:///"))
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            CREATE TABLE media (
                id INTEGER NOT NULL,
                filename VARCHAR(255) NOT NULL,
                original_name VARCHAR(512) NOT NULL,
                mime_type VARCHAR(127) NOT NULL,
                size BIGINT NOT NULL,
                kind VARCHAR(16) NOT NULL,
                created_at DATETIME NOT NULL,
                PRIMARY KEY (id),
                UNIQUE (filename)
            )
            """
        )
        connection.execute(
            """
            INSERT INTO media
                (filename, original_name, mime_type, size, kind, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            ("old.mp4", "old.mp4", "video/mp4", len(VIDEO_BYTES), "video", "2026-01-01 00:00:00"),
        )

    migrated_app = create_app(settings)
    with TestClient(migrated_app) as client:
        items = client.get("/api/v1/media").json()
        by_filename = {item["filename"]: item for item in items}
        assert set(by_filename) == {"old.mp4", "contest1/new.mp4"}
        assert by_filename["old.mp4"]["folder"] == ""
        assert by_filename["contest1/new.mp4"]["folder"] == "contest1"


def test_startup_creates_all_storage_directories(settings: Settings) -> None:
    for directory in (
        settings.upload_photo_dir,
        settings.upload_video_dir,
        settings.upload_music_dir,
    ):
        assert not directory.exists()

    with TestClient(create_app(settings)):
        for directory in (
            settings.upload_photo_dir,
            settings.upload_video_dir,
            settings.upload_music_dir,
        ):
            assert directory.is_dir()


def test_startup_registers_music_recursively_with_metadata(
    app: FastAPI,
    settings: Settings,
) -> None:
    track = _write(settings.upload_music_dir / "track.mp3", MUSIC_BYTES)
    theme = _write(settings.upload_music_dir / "contest1" / "theme.ogg", MUSIC_BYTES)
    deep = _write(settings.upload_music_dir / "contest1" / "sub" / "mix.M4A", MUSIC_BYTES)
    _write(settings.upload_music_dir / ".hidden.mp3", MUSIC_BYTES)
    _write(settings.upload_music_dir / ".hidden" / "secret.mp3", MUSIC_BYTES)
    _write(settings.upload_music_dir / "notes.txt", b"not music")
    _write(settings.upload_music_dir / "track.xyz", MUSIC_BYTES)
    _write(settings.upload_music_dir / ".gitkeep", b"")

    with TestClient(app) as client:
        response = client.get("/api/v1/media", params={"kind": "music"})
        assert response.status_code == 200
        items = [MediaRead.model_validate(item) for item in response.json()]
        assert {item.filename for item in items} == {
            "track.mp3",
            "contest1/theme.ogg",
            "contest1/sub/mix.M4A",
        }
        assert all(item.kind == "music" for item in items)

        by_filename = {item.filename: item for item in items}
        assert by_filename["track.mp3"].folder == ""
        assert by_filename["track.mp3"].original_name == "track.mp3"
        assert by_filename["track.mp3"].mime_type == "audio/mpeg"
        assert by_filename["track.mp3"].size == len(MUSIC_BYTES)
        assert abs(by_filename["track.mp3"].created_at.timestamp() - track.stat().st_mtime) < 1e-3

        assert by_filename["contest1/theme.ogg"].folder == "contest1"
        assert by_filename["contest1/theme.ogg"].original_name == "theme.ogg"
        assert by_filename["contest1/theme.ogg"].mime_type == "audio/ogg"
        assert (
            abs(by_filename["contest1/theme.ogg"].created_at.timestamp() - theme.stat().st_mtime)
            < 1e-3
        )

        assert by_filename["contest1/sub/mix.M4A"].folder == "contest1/sub"
        assert by_filename["contest1/sub/mix.M4A"].original_name == "mix.M4A"
        assert by_filename["contest1/sub/mix.M4A"].mime_type == "audio/mp4"
        assert (
            abs(by_filename["contest1/sub/mix.M4A"].created_at.timestamp() - deep.stat().st_mtime)
            < 1e-3
        )

        root = client.get("/api/v1/media", params={"kind": "music", "folder": ""}).json()
        assert [item["filename"] for item in root] == ["track.mp3"]

        contest1 = client.get(
            "/api/v1/media", params={"kind": "music", "folder": "contest1"}
        ).json()
        assert {item["filename"] for item in contest1} == {
            "contest1/theme.ogg",
            "contest1/sub/mix.M4A",
        }


@pytest.mark.parametrize(
    ("extension", "canonical_mime"),
    [
        ("mp3", "audio/mpeg"),
        ("m4a", "audio/mp4"),
        ("aac", "audio/aac"),
        ("ogg", "audio/ogg"),
        ("wav", "audio/wav"),
        ("flac", "audio/flac"),
        ("opus", "audio/opus"),
    ],
)
def test_startup_scans_music_with_canonical_mime(
    settings: Settings,
    extension: str,
    canonical_mime: str,
) -> None:
    _write(settings.upload_music_dir / f"track.{extension}", MUSIC_BYTES)

    with TestClient(create_app(settings)) as client:
        items = client.get("/api/v1/media", params={"kind": "music"}).json()
        assert len(items) == 1
        assert items[0]["mime_type"] == canonical_mime


def test_music_scan_is_idempotent_and_upload_is_not_duplicated(
    app: FastAPI,
    settings: Settings,
) -> None:
    _write(settings.upload_music_dir / "track.mp3", MUSIC_BYTES)

    with TestClient(app) as client:
        first = client.get("/api/v1/media", params={"kind": "music"}).json()
        assert [item["filename"] for item in first] == ["track.mp3"]
        assert client.get("/api/v1/media", params={"kind": "music"}).json() == first

    restarted = create_app(settings)
    with TestClient(restarted) as client:
        items = client.get("/api/v1/media", params={"kind": "music"}).json()
        assert [item["filename"] for item in items] == ["track.mp3"]

        _write(settings.upload_music_dir / "late.ogg", MUSIC_BYTES)
        # Новый файл появляется в медиатеке только после перезапуска backend.
        assert [
            item["filename"]
            for item in client.get("/api/v1/media", params={"kind": "music"}).json()
        ] == ["track.mp3"]

    restarted_again = create_app(settings)
    with TestClient(restarted_again) as client:
        items = client.get("/api/v1/media", params={"kind": "music"}).json()
        assert {item["filename"] for item in items} == {"track.mp3", "late.ogg"}
        assert len(items) == 2

        response = client.post(
            "/api/v1/upload/music",
            files={"file": ("upload.mp3", MUSIC_BYTES, "audio/mpeg")},
        )
        assert response.status_code == 201
        uploaded_filename = response.json()["filename"]

    restarted_after_upload = create_app(settings)
    with TestClient(restarted_after_upload) as client:
        items = client.get("/api/v1/media", params={"kind": "music"}).json()
        filenames = [item["filename"] for item in items]
        assert len(filenames) == 3
        assert len(set(filenames)) == 3
        assert uploaded_filename in filenames
