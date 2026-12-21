import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchMedia, mediaUrl, uploadMedia } from "@/lib/api";

describe("API медиатеки", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("кодирует каждый сегмент вложенного пути отдельно", () => {
    const url = mediaUrl({ kind: "photo", filename: "contest1/зима 2027/1.jpg" });

    expect(url).toBe(
      "http://localhost:8000/api/v1/media/photo/contest1/%D0%B7%D0%B8%D0%BC%D0%B0%202027/1.jpg",
    );
  });

  it("кодирует каждый сегмент вложенного музыкального пути", () => {
    const url = mediaUrl({ kind: "music", filename: "contest1/зима.mp3" });

    expect(url).toBe(
      "http://localhost:8000/api/v1/media/music/contest1/%D0%B7%D0%B8%D0%BC%D0%B0.mp3",
    );
  });

  it("передаёт kind=music и folder в запрос списка музыки", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchMedia({ kind: "music", folder: "contest1" });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/media?kind=music&folder=contest1",
      { cache: "no-store" },
    );
  });

  it("загружает музыку через POST /api/v1/upload/music", async () => {
    const payload = {
      id: 1,
      filename: "00000000-0000-0000-0000-000000000000.mp3",
      folder: "",
      original_name: "melody.mp3",
      mime_type: "audio/mpeg",
      size: 3,
      kind: "music",
      created_at: "2027-01-01T12:00:00Z",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([new Uint8Array([1, 2, 3])], "melody.mp3", {
      type: "audio/mpeg",
    });
    const uploaded = await uploadMedia("music", file);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/v1/upload/music");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get("file")).toBe(file);
    expect(uploaded.kind).toBe("music");
  });

  it("передаёт фильтр по папке в запрос списка", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await fetchMedia({ kind: "photo", folder: "contest1", limit: 20, offset: 0 });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/media?kind=photo&folder=contest1&limit=20&offset=0",
      { cache: "no-store" },
    );
  });

  it("не добавляет параметры без фильтров", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await fetchMedia();

    expect(fetchMock).toHaveBeenCalledWith("http://localhost:8000/api/v1/media", {
      cache: "no-store",
    });
  });
});
