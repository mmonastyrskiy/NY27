from pathlib import Path
from typing import Literal

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.media import MediaRead

PHOTO_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF-ny27-photo"
VIDEO_BYTES = b"\x00\x00\x00\x18ftypmp42-ny27-video"
MUSIC_BYTES = b"OggS-ny27-music-theme-0123456789"

Kind = Literal["photo", "video", "music"]


def _write(path: Path, content: bytes) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def _upload(
    client: TestClient,
    kind: Kind,
    filename: str,
    content: bytes,
    mime_type: str,
) -> MediaRead:
    response = client.post(
        f"/api/v1/upload/{kind}",
        files={"file": (filename, content, mime_type)},
    )
    assert response.status_code == 201
    return MediaRead.model_validate(response.json())


def test_list_media_filters_and_paginates(client: TestClient) -> None:
    assert client.get("/api/v1/media").json() == []

    photo = _upload(client, "photo", "photo.jpg", PHOTO_BYTES, "image/jpeg")
    video = _upload(client, "video", "clip.mp4", VIDEO_BYTES, "video/mp4")

    response = client.get("/api/v1/media")
    assert response.status_code == 200
    items = [MediaRead.model_validate(item) for item in response.json()]
    assert [item.id for item in items] == [video.id, photo.id]

    videos = client.get("/api/v1/media", params={"kind": "video"}).json()
    assert [item["id"] for item in videos] == [video.id]

    page = client.get("/api/v1/media", params={"limit": 1, "offset": 1}).json()
    assert [item["id"] for item in page] == [photo.id]

    assert client.get("/api/v1/media", params={"kind": "audio"}).status_code == 422
    assert client.get("/api/v1/media", params={"limit": 0}).status_code == 422


def test_get_media_metadata(client: TestClient) -> None:
    uploaded = _upload(client, "photo", "photo.jpg", PHOTO_BYTES, "image/jpeg")

    response = client.get(f"/api/v1/media/{uploaded.id}")

    assert response.status_code == 200
    assert MediaRead.model_validate(response.json()) == uploaded
    assert client.get("/api/v1/media/9999").json()["code"] == "media_not_found"


def test_get_media_file_returns_content_and_mime(client: TestClient) -> None:
    photo = _upload(client, "photo", "photo.jpg", PHOTO_BYTES, "image/jpeg")
    response = client.get(f"/api/v1/media/photo/{photo.filename}")

    assert response.status_code == 200
    assert response.content == PHOTO_BYTES
    assert response.headers["content-type"] == "image/jpeg"
    assert response.headers["content-disposition"].startswith("inline")

    video = _upload(client, "video", "clip.mp4", VIDEO_BYTES, "video/mp4")
    response = client.get(f"/api/v1/media/video/{video.filename}")

    assert response.status_code == 200
    assert response.content == VIDEO_BYTES
    assert response.headers["content-type"] == "video/mp4"


def test_get_media_file_handles_missing_and_invalid_kind(client: TestClient) -> None:
    response = client.get("/api/v1/media/photo/00000000-0000-0000-0000-000000000000.jpg")
    assert response.status_code == 404
    assert response.json()["code"] == "media_not_found"

    assert client.get("/api/v1/media/audio/file.jpg").status_code == 422


def test_list_music_filters_by_kind_and_folder(settings: Settings) -> None:
    _write(settings.upload_music_dir / "root.mp3", MUSIC_BYTES)
    _write(settings.upload_music_dir / "contest1" / "theme.ogg", MUSIC_BYTES)
    _write(settings.upload_music_dir / "contest1" / "sub" / "deep.flac", MUSIC_BYTES)
    _write(settings.upload_music_dir / "contest2" / "other.wav", MUSIC_BYTES)
    _write(settings.upload_photo_dir / "contest1" / "photo.jpg", PHOTO_BYTES)
    _write(settings.upload_video_dir / "contest1" / "clip.mp4", VIDEO_BYTES)

    app = create_app(settings)
    with TestClient(app) as client:
        music = client.get("/api/v1/media", params={"kind": "music"}).json()
        assert {item["filename"] for item in music} == {
            "root.mp3",
            "contest1/theme.ogg",
            "contest1/sub/deep.flac",
            "contest2/other.wav",
        }
        assert all(item["kind"] == "music" for item in music)

        contest1 = client.get(
            "/api/v1/media",
            params={"kind": "music", "folder": "contest1"},
        ).json()
        assert {item["filename"] for item in contest1} == {
            "contest1/theme.ogg",
            "contest1/sub/deep.flac",
        }
        assert MediaRead.model_validate(contest1[0]).kind == "music"

        normalized = client.get(
            "/api/v1/media",
            params={"kind": "music", "folder": "/contest1/"},
        ).json()
        assert {item["filename"] for item in normalized} == {item["filename"] for item in contest1}

        root = client.get("/api/v1/media", params={"kind": "music", "folder": ""}).json()
        assert [item["filename"] for item in root] == ["root.mp3"]

        # Без kind музыка входит в общую ленту вместе с фото и видео.
        all_items = client.get("/api/v1/media").json()
        assert "contest1/theme.ogg" in {item["filename"] for item in all_items}
        assert "contest1/photo.jpg" in {item["filename"] for item in all_items}

        assert client.get("/api/v1/media", params={"kind": "audio"}).status_code == 422


def test_get_music_file_and_range_request(settings: Settings) -> None:
    content = b"OggS-ny27-music-theme-0123456789"
    _write(settings.upload_music_dir / "contest1" / "theme.ogg", content)

    app = create_app(settings)
    with TestClient(app) as client:
        response = client.get("/api/v1/media/music/contest1/theme.ogg")
        assert response.status_code == 200
        assert response.headers["content-type"] == "audio/ogg"
        assert response.headers["content-disposition"].startswith("inline")
        assert "theme.ogg" in response.headers["content-disposition"]
        assert response.content == content

        ranged = client.get(
            "/api/v1/media/music/contest1/theme.ogg",
            headers={"Range": "bytes=4-8"},
        )
        assert ranged.status_code == 206
        assert ranged.headers["content-range"] == f"bytes 4-8/{len(content)}"
        assert ranged.headers["content-type"] == "audio/ogg"
        assert ranged.headers["content-disposition"].startswith("inline")
        assert ranged.content == content[4:9]

        missing = client.get("/api/v1/media/music/contest1/absent.mp3")
        assert missing.status_code == 404
        assert missing.json()["code"] == "media_not_found"
