import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchMedia, mediaUrl } from "@/lib/api";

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
