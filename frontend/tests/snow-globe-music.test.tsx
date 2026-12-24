import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MUSIC_DUCKED_VOLUME,
  MUSIC_FADE_DOWN_MS,
  MUSIC_FADE_UP_MS,
  MUSIC_STOP_FADE_MS,
  MUSIC_VOLUME,
  SnowGlobeMusicControl,
} from "@/components/snow-globe-music";
import type { MediaItem } from "@/lib/api";

const apiMocks = vi.hoisted(() => ({
  fetchSnowGlobeMusic: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, ...apiMocks };
});

const TRACK_A: MediaItem = {
  id: 1,
  filename: "snow-globe/01.mp3",
  folder: "snow-globe",
  original_name: "01.mp3",
  mime_type: "audio/mpeg",
  size: 100,
  kind: "music",
  created_at: "2026-12-24T18:00:00Z",
};

const TRACK_B: MediaItem = {
  id: 2,
  filename: "snow-globe/02.mp3",
  folder: "snow-globe",
  original_name: "02.mp3",
  mime_type: "audio/mpeg",
  size: 100,
  kind: "music",
  created_at: "2026-12-24T18:00:00Z",
};

async function flushPromises(): Promise<void> {
  for (let index = 0; index < 8; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function renderControl(ducked = false) {
  const view = render(<SnowGlobeMusicControl ducked={ducked} />);
  await flushPromises();
  return view;
}

function audioElement(): HTMLAudioElement {
  return screen.getByTestId("snow-globe-music-audio") as HTMLAudioElement;
}

function setVisibility(state: "visible" | "hidden"): void {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
}

function notAllowedError(): Error {
  return Object.assign(new Error("Autoplay blocked"), { name: "NotAllowedError" });
}

function unsupportedError(): Error {
  return Object.assign(new Error("Cannot play this source"), { name: "NotSupportedError" });
}

describe("Фоновая музыка «Снежного шара»", () => {
  beforeEach(() => {
    apiMocks.fetchSnowGlobeMusic.mockReset();
    apiMocks.fetchSnowGlobeMusic.mockResolvedValue([TRACK_A, TRACK_B]);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (document as unknown as { visibilityState?: "visible" | "hidden" }).visibilityState;
  });

  it("без треков не запускает аудио и показывает недоступную кнопку", async () => {
    apiMocks.fetchSnowGlobeMusic.mockResolvedValue([]);

    await renderControl();

    const button = screen.getByRole("button", { name: "Фоновая музыка не подключена" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Фоновая музыка не подключена.")).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("сразу запускает первый трек с тихой громкостью и даёт кнопку остановки", async () => {
    await renderControl();
    const audio = audioElement();

    expect(apiMocks.fetchSnowGlobeMusic).toHaveBeenCalledTimes(1);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(audio.src).toBe("http://localhost:8000/api/v1/media/music/snow-globe/01.mp3");
    expect(audio.volume).toBeCloseTo(MUSIC_VOLUME);
    const button = screen.getByRole("button", { name: "Остановить фоновую музыку" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Фоновая музыка играет тихо.")).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("при запрете автозапуска включает музыку по первому жесту и честно показывает состояние", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(notAllowedError());

    await renderControl();

    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Включить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Браузер не разрешил автозапуск");

    fireEvent.pointerDown(document.body);
    await flushPromises();

    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Остановить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Фоновая музыка играет тихо.")).toBeInTheDocument();
  });

  it("кнопка запуска при blocked не даёт двойного play из-за первого жеста", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(notAllowedError());
    await renderControl();
    const button = screen.getByRole("button", { name: "Включить фоновую музыку" });

    fireEvent.pointerDown(button);
    fireEvent.click(button);
    await flushPromises();

    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Остановить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("ручная остановка плавно гасит звук, не возобновляется от игровых действий и запускается кнопкой", async () => {
    vi.useFakeTimers();
    await renderControl();
    const audio = audioElement();
    const toggle = screen.getByRole("button", { name: "Остановить фоновую музыку" });

    fireEvent.click(toggle);

    expect(screen.getByRole("button", { name: "Включить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByText("Фоновая музыка остановлена.")).toBeInTheDocument();
    expect(audio.volume).toBeCloseTo(MUSIC_VOLUME);
    await advance(MUSIC_STOP_FADE_MS + 40);
    expect(audio.volume).toBeCloseTo(0);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    // Пользователь остановил музыку явно: игровой жест её не возобновляет.
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    await flushPromises();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Включить фоновую музыку" }));
    await flushPromises();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Остановить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await advance(MUSIC_FADE_UP_MS + 40);
    expect(audio.volume).toBeCloseTo(MUSIC_VOLUME);
    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.length).toBe(0);
  });

  it("плавно приглушает музыку на время анимации и возвращает обычную громкость", async () => {
    vi.useFakeTimers();
    const { rerender } = await renderControl();
    const audio = audioElement();
    expect(audio.volume).toBeCloseTo(MUSIC_VOLUME);

    rerender(<SnowGlobeMusicControl ducked />);
    await advance(MUSIC_FADE_DOWN_MS / 2);
    expect(audio.volume).toBeLessThan(MUSIC_VOLUME);
    expect(audio.volume).toBeGreaterThan(MUSIC_DUCKED_VOLUME);
    await advance(MUSIC_FADE_DOWN_MS);
    expect(audio.volume).toBeCloseTo(MUSIC_DUCKED_VOLUME);

    rerender(<SnowGlobeMusicControl ducked={false} />);
    await advance(MUSIC_FADE_UP_MS / 2);
    expect(audio.volume).toBeGreaterThan(MUSIC_DUCKED_VOLUME);
    expect(audio.volume).toBeLessThan(MUSIC_VOLUME);
    await advance(MUSIC_FADE_UP_MS);
    expect(audio.volume).toBeCloseTo(MUSIC_VOLUME);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("ставит музыку на паузу в скрытой вкладке и продолжает при возврате", async () => {
    await renderControl();
    expect(screen.getByText("Фоновая музыка играет тихо.")).toBeInTheDocument();

    setVisibility("hidden");
    fireEvent(document, new Event("visibilitychange"));
    await flushPromises();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Фоновая музыка на паузе.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Остановить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    setVisibility("visible");
    fireEvent(document, new Event("visibilitychange"));
    await flushPromises();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Фоновая музыка играет тихо.")).toBeInTheDocument();
  });

  it("проигрывает треки по очереди, зацикливается и после ended запускает следующий", async () => {
    await renderControl();
    const audio = audioElement();

    expect(audio.src).toContain("/01.mp3");
    fireEvent.ended(audio);
    await flushPromises();
    expect(audio.src).toContain("/02.mp3");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);

    fireEvent.ended(audio);
    await flushPromises();
    expect(audio.src).toContain("/01.mp3");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(3);
  });

  it("единственный трек начинает заново после ended", async () => {
    apiMocks.fetchSnowGlobeMusic.mockResolvedValue([TRACK_A]);
    await renderControl();
    const audio = audioElement();

    fireEvent.ended(audio);
    await flushPromises();

    expect(audio.currentTime).toBe(0);
    expect(audio.src).toContain("/01.mp3");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
  });

  it("пропускает трек, который не удалось воспроизвести, и переходит к следующему", async () => {
    vi.mocked(HTMLMediaElement.prototype.play)
      .mockRejectedValueOnce(unsupportedError())
      .mockResolvedValue(undefined);

    await renderControl();
    const audio = audioElement();

    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(audio.src).toContain("/02.mp3");
    expect(screen.getByText("Фоновая музыка играет тихо.")).toBeInTheDocument();
  });

  it("ошибка загрузки списка показывает повтор, а следующий клик загружает треки", async () => {
    apiMocks.fetchSnowGlobeMusic
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce([TRACK_A]);
    await renderControl();

    const retry = screen.getByRole("button", { name: "Повторить загрузку музыки" });
    expect(retry).toBeEnabled();
    expect(screen.getByText("Не удалось загрузить фоновую музыку.")).toBeInTheDocument();

    fireEvent.click(retry);
    await flushPromises();

    expect(apiMocks.fetchSnowGlobeMusic).toHaveBeenCalledTimes(2);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Остановить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("размонтирование останавливает звук и не оставляет плеер на странице", async () => {
    const { unmount } = await renderControl();
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();

    unmount();

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("snow-globe-music-audio")).not.toBeInTheDocument();
  });

  it("не запоминает ручную остановку: новый вход снова пробует автозапуск", async () => {
    vi.useFakeTimers();
    const first = await renderControl();
    fireEvent.click(screen.getByRole("button", { name: "Остановить фоновую музыку" }));
    await advance(MUSIC_STOP_FADE_MS + 40);
    first.unmount();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    await renderControl();

    expect(apiMocks.fetchSnowGlobeMusic).toHaveBeenCalledTimes(2);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Остановить фоновую музыку" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
