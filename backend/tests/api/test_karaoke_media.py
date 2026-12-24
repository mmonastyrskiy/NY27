from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.media import MediaRead

KARAOKE_BYTES = b"\x00\x00\x00\x18ftypmp42-ny27-karaoke-video-0123456789"


def _write(path: Path, content: bytes) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def test_karaoke_folder_filter_and_range(settings: Settings) -> None:
    _write(settings.upload_video_dir / "karaoke" / "first.mp4", KARAOKE_BYTES)
    _write(settings.upload_video_dir / "karaoke" / "sub" / "deep.webm", KARAOKE_BYTES)
    _write(settings.upload_video_dir / "root.mp4", KARAOKE_BYTES)
    _write(settings.upload_video_dir / "other" / "clip.mp4", KARAOKE_BYTES)
    _write(settings.upload_photo_dir / "karaoke" / "cover.jpg", b"photo")

    with TestClient(create_app(settings)) as client:
        response = client.get(
            "/api/v1/media",
            params={"kind": "video", "folder": "karaoke"},
        )
        assert response.status_code == 200
        items = [MediaRead.model_validate(item) for item in response.json()]
        assert {item.filename for item in items} == {
            "karaoke/first.mp4",
            "karaoke/sub/deep.webm",
        }
        assert all(item.kind == "video" for item in items)
        by_filename = {item.filename: item for item in items}
        assert by_filename["karaoke/first.mp4"].folder == "karaoke"
        assert by_filename["karaoke/first.mp4"].original_name == "first.mp4"
        assert by_filename["karaoke/first.mp4"].mime_type == "video/mp4"
        assert by_filename["karaoke/sub/deep.webm"].folder == "karaoke/sub"
        assert by_filename["karaoke/sub/deep.webm"].mime_type == "video/webm"

        root_videos = client.get(
            "/api/v1/media",
            params={"kind": "video", "folder": ""},
        ).json()
        assert [item["filename"] for item in root_videos] == ["root.mp4"]
        other_videos = client.get(
            "/api/v1/media",
            params={"kind": "video", "folder": "other"},
        ).json()
        assert [item["filename"] for item in other_videos] == ["other/clip.mp4"]

        full = client.get("/api/v1/media/video/karaoke/first.mp4")
        assert full.status_code == 200
        assert full.headers["content-type"] == "video/mp4"
        assert full.content == KARAOKE_BYTES

        ranged = client.get(
            "/api/v1/media/video/karaoke/first.mp4",
            headers={"Range": "bytes=4-8"},
        )
        assert ranged.status_code == 206
        assert ranged.headers["content-type"] == "video/mp4"
        assert ranged.headers["content-range"] == f"bytes 4-8/{len(KARAOKE_BYTES)}"
        assert ranged.content == KARAOKE_BYTES[4:9]

        assert client.get("/api/v1/media/video/karaoke/missing.mp4").status_code == 404


def test_karaoke_scan_is_idempotent(settings: Settings) -> None:
    _write(settings.upload_video_dir / "karaoke" / "first.mp4", KARAOKE_BYTES)
    _write(settings.upload_video_dir / "karaoke" / "sub" / "deep.webm", KARAOKE_BYTES)

    with TestClient(create_app(settings)) as client:
        first_start = client.get(
            "/api/v1/media",
            params={"kind": "video", "folder": "karaoke"},
        ).json()
        assert {item["filename"] for item in first_start} == {
            "karaoke/first.mp4",
            "karaoke/sub/deep.webm",
        }

    with TestClient(create_app(settings)) as client:
        second_start = client.get(
            "/api/v1/media",
            params={"kind": "video", "folder": "karaoke"},
        ).json()
        assert [(item["id"], item["filename"]) for item in second_start] == [
            (item["id"], item["filename"]) for item in first_start
        ]
