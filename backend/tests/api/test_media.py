from typing import Literal

from fastapi.testclient import TestClient

from app.schemas.media import MediaRead

PHOTO_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF-ny27-photo"
VIDEO_BYTES = b"\x00\x00\x00\x18ftypmp42-ny27-video"

Kind = Literal["photo", "video"]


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
