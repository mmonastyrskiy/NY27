import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings

PHOTO_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF-ny27-photo"
VIDEO_BYTES = b"\x00\x00\x00\x18ftypmp42-ny27-video"
MUSIC_BYTES = b"ID3-NY27-music-track"


def test_upload_photo_saves_file_and_metadata(client: TestClient, settings: Settings) -> None:
    response = client.post(
        "/api/v1/upload/photo",
        files={"file": ("photo.jpg", PHOTO_BYTES, "image/jpeg")},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["kind"] == "photo"
    assert payload["folder"] == ""
    assert payload["original_name"] == "photo.jpg"
    assert payload["mime_type"] == "image/jpeg"
    assert payload["size"] == len(PHOTO_BYTES)
    assert payload["filename"].endswith(".jpg")
    assert str(uuid.UUID(Path(payload["filename"]).stem)) == Path(payload["filename"]).stem
    assert payload["created_at"].endswith(("Z", "+00:00"))
    assert (settings.upload_photo_dir / payload["filename"]).read_bytes() == PHOTO_BYTES
    assert list(settings.upload_video_dir.iterdir()) == []


def test_upload_video_saves_to_video_directory(
    client: TestClient,
    settings: Settings,
) -> None:
    response = client.post(
        "/api/v1/upload/video",
        files={"file": ("clip.mp4", VIDEO_BYTES, "video/mp4")},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["kind"] == "video"
    assert payload["original_name"] == "clip.mp4"
    assert payload["mime_type"] == "video/mp4"
    assert payload["size"] == len(VIDEO_BYTES)
    assert (settings.upload_video_dir / payload["filename"]).read_bytes() == VIDEO_BYTES
    assert list(settings.upload_photo_dir.iterdir()) == []


def test_upload_strips_client_path_from_original_name(
    client: TestClient,
    settings: Settings,
) -> None:
    response = client.post(
        "/api/v1/upload/photo",
        files={"file": ("C:\\fakepath\\кот.png", b"\x89PNG\r\n\x1a\n", "image/png")},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["original_name"] == "кот.png"
    assert payload["filename"].endswith(".png")
    assert (settings.upload_photo_dir / payload["filename"]).is_file()


@pytest.mark.parametrize(
    ("kind", "filename", "mime_type"),
    [
        ("photo", "script.exe", "application/octet-stream"),
        ("photo", "photo.png", "image/jpeg"),
        ("video", "clip.mp4", "image/jpeg"),
        ("music", "track.mp3", "video/mp4"),
        ("music", "track.mp3", "audio/ogg"),
        ("music", "track.exe", "audio/mpeg"),
    ],
)
def test_upload_rejects_invalid_extension_or_mime(
    client: TestClient,
    settings: Settings,
    kind: str,
    filename: str,
    mime_type: str,
) -> None:
    response = client.post(
        f"/api/v1/upload/{kind}",
        files={"file": (filename, PHOTO_BYTES, mime_type)},
    )

    assert response.status_code == 415
    assert response.json()["code"] == "unsupported_media_type"
    assert list(settings.upload_photo_dir.iterdir()) == []
    assert list(settings.upload_video_dir.iterdir()) == []
    assert list(settings.upload_music_dir.iterdir()) == []


def test_upload_rejects_file_over_size_limit(client: TestClient, settings: Settings) -> None:
    too_large = b"x" * (settings.max_upload_size_bytes + 1)

    response = client.post(
        "/api/v1/upload/photo",
        files={"file": ("large.jpg", too_large, "image/jpeg")},
    )

    assert response.status_code == 413
    assert response.json()["code"] == "file_too_large"
    assert list(settings.upload_photo_dir.iterdir()) == []


def test_upload_requires_file(client: TestClient) -> None:
    response = client.post("/api/v1/upload/photo")

    assert response.status_code == 422


def test_upload_music_saves_to_music_directory(
    client: TestClient,
    settings: Settings,
) -> None:
    response = client.post(
        "/api/v1/upload/music",
        files={"file": ("melody.mp3", MUSIC_BYTES, "audio/mpeg")},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["kind"] == "music"
    assert payload["folder"] == ""
    assert payload["original_name"] == "melody.mp3"
    assert payload["mime_type"] == "audio/mpeg"
    assert payload["size"] == len(MUSIC_BYTES)
    assert payload["filename"].endswith(".mp3")
    assert str(uuid.UUID(Path(payload["filename"]).stem)) == Path(payload["filename"]).stem
    assert payload["created_at"].endswith(("Z", "+00:00"))
    assert (settings.upload_music_dir / payload["filename"]).read_bytes() == MUSIC_BYTES
    assert list(settings.upload_photo_dir.iterdir()) == []
    assert list(settings.upload_video_dir.iterdir()) == []


@pytest.mark.parametrize(
    ("filename", "mime_type"),
    [
        ("track.mp3", "audio/mpeg"),
        ("track.mp3", "audio/mp3"),
        ("track.m4a", "audio/mp4"),
        ("track.m4a", "audio/x-m4a"),
        ("track.aac", "audio/aac"),
        ("track.ogg", "audio/ogg"),
        ("track.wav", "audio/wav"),
        ("track.wav", "audio/x-wav"),
        ("track.wav", "audio/wave"),
        ("track.flac", "audio/flac"),
        ("track.flac", "audio/x-flac"),
        ("track.opus", "audio/opus"),
        ("track.opus", "audio/ogg"),
    ],
)
def test_upload_music_accepts_documented_mime_types(
    client: TestClient,
    filename: str,
    mime_type: str,
) -> None:
    response = client.post(
        "/api/v1/upload/music",
        files={"file": (filename, MUSIC_BYTES, mime_type)},
    )

    assert response.status_code == 201
    assert response.json()["kind"] == "music"
    assert response.json()["mime_type"] == mime_type


def test_upload_music_rejects_file_over_size_limit(
    client: TestClient,
    settings: Settings,
) -> None:
    too_large = b"x" * (settings.max_upload_size_bytes + 1)

    response = client.post(
        "/api/v1/upload/music",
        files={"file": ("large.mp3", too_large, "audio/mpeg")},
    )

    assert response.status_code == 413
    assert response.json()["code"] == "file_too_large"
    assert list(settings.upload_music_dir.iterdir()) == []


def test_upload_music_requires_file(client: TestClient) -> None:
    response = client.post("/api/v1/upload/music")

    assert response.status_code == 422
