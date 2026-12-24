import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  fetchSnowGlobeState,
  fetchSnowGlobeMusic,
  revealSnowGlobePrize,
  startSnowGlobeTurn,
} from "@/lib/api";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("API «Снежного шара»", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("запрашивает состояние без кеша и возвращает его как есть", async () => {
    const payload = {
      requested_source: "mock",
      source: "mock",
      fallback_to_mock: false,
      status: "open",
      stage: 1,
      pending_turn: null,
      numbers: { n: 15, issued: 0, available: 15 },
      history: [],
      prizes: [],
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchSnowGlobeState()).resolves.toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith("http://localhost:8000/api/v1/snow-globe", {
      cache: "no-store",
    });
  });

  it("первый этап отправляет POST /turns с обязательным заголовком и без тела", async () => {
    const result = {
      turn_id: "turn-1",
      number: 7,
      opened_at: "2026-12-24T18:10:02Z",
      source: "mock",
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(result, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(startSnowGlobeTurn()).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/v1/snow-globe/turns");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-Snow-Globe-Draw": "1" });
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBeUndefined();
    expect(init.cache).toBe("no-store");
  });

  it("второй этап кодирует turn_id и отправляет POST /reveal", async () => {
    const result = {
      turn_id: "turn/1",
      number: 7,
      prize: { id: "p1", emoji: "🎁", title: "Приз", description: "Описание" },
      drawn_at: "2026-12-24T18:10:07Z",
      source: "mock",
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(result, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(revealSnowGlobePrize("turn/1")).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/v1/snow-globe/turns/turn%2F1/reveal");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-Snow-Globe-Draw": "1" });
    expect(init.body).toBeUndefined();
    expect(init.cache).toBe("no-store");
  });

  it("превращает 409 sold_out в ApiError с кодом", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ detail: "Все призы разыграны", code: "snow_globe_sold_out" }, 409),
      );
    vi.stubGlobal("fetch", fetchMock);

    const request = startSnowGlobeTurn();
    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      status: 409,
      code: "snow_globe_sold_out",
      message: "Все призы разыграны",
    });
  });

  it("превращает ошибку загрузки состояния в ApiError", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ detail: "Сервер недоступен", code: "boom" }, 500));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchSnowGlobeState()).rejects.toMatchObject({
      name: "ApiError",
      status: 500,
      code: "boom",
      message: "Сервер недоступен",
    });
  });

  it("загружает все страницы треков из snow-globe и сортирует по имени натурально", async () => {
    const page = Array.from({ length: 200 }, (_, index) => ({
      id: index + 1,
      filename: `tracks/f${String(index).padStart(3, "0")}.mp3`,
      folder: "snow-globe/tracks",
      original_name: `f${index}.mp3`,
      mime_type: "audio/mpeg",
      size: 1,
      kind: "music",
      created_at: "2026-12-24T18:00:00Z",
    }));
    const lastPage = [
      {
        id: 301,
        filename: "10.mp3",
        folder: "snow-globe",
        original_name: "10.mp3",
        mime_type: "audio/mpeg",
        size: 1,
        kind: "music",
        created_at: "2026-12-24T18:00:00Z",
      },
      {
        id: 300,
        filename: "2.mp3",
        folder: "snow-globe",
        original_name: "2.mp3",
        mime_type: "audio/mpeg",
        size: 1,
        kind: "music",
        created_at: "2026-12-24T18:00:00Z",
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(page))
      .mockResolvedValueOnce(jsonResponse(lastPage));
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchSnowGlobeMusic();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://localhost:8000/api/v1/media?kind=music&folder=snow-globe&limit=200&offset=0",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "http://localhost:8000/api/v1/media?kind=music&folder=snow-globe&limit=200&offset=200",
    );
    expect(result).toHaveLength(202);
    expect(result[0].filename).toBe("2.mp3");
    expect(result[1].filename).toBe("10.mp3");
    expect(result[2].filename).toBe("tracks/f000.mp3");
  });
});
