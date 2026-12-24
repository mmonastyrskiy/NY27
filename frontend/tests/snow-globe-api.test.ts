import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  fetchSnowGlobeState,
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
});
