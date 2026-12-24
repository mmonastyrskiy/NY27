import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KaraokeGallery } from "@/components/karaoke-gallery";
import type { MediaItem } from "@/lib/api";

function makeVideo(id: number, originalName: string): MediaItem {
  return {
    id,
    filename: `karaoke/${originalName}`,
    folder: "karaoke",
    original_name: originalName,
    mime_type: "video/mp4",
    size: 2048,
    kind: "video",
    created_at: "2027-01-01T12:00:00Z",
  };
}

const FIRST = makeVideo(1, "На заре.mp4");
const SECOND = makeVideo(2, "Зимняя сказка.webm");

function renderGallery() {
  return render(<KaraokeGallery items={[FIRST, SECOND]} />);
}

function getVideo(container: HTMLElement): HTMLVideoElement {
  const video = container.querySelector("video");
  expect(video).not.toBeNull();
  return video as HTMLVideoElement;
}

describe("Караоке: выбор и встроенный плеер", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });

  afterEach(() => {
    delete (document as unknown as Record<string, unknown>).fullscreenElement;
    delete (document as unknown as Record<string, unknown>).exitFullscreen;
  });

  it("до выбора показывает список, placeholder и не создаёт <video>", () => {
    renderGallery();

    expect(screen.getAllByRole("button", { name: /^Выбрать видео/ })).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Выбрать видео «На заре»" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("heading", { name: "Выберите видео" })).toBeInTheDocument();
    expect(document.querySelector("video")).toBeNull();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("выбирает ролик с клавиатуры, не автозапускает его и даёт управлять плеером", async () => {
    const user = userEvent.setup();
    const { container } = renderGallery();

    const first = screen.getByRole("button", { name: "Выбрать видео «На заре»" });
    first.focus();
    await user.keyboard("{Enter}");

    expect(first).toHaveAttribute("aria-pressed", "true");
    expect(first).toHaveTextContent("Выбрано");
    expect(screen.getByRole("heading", { level: 2, name: "На заре" })).toBeInTheDocument();
    const video = getVideo(container);
    expect(video).toHaveAttribute("preload", "metadata");
    expect(video.getAttribute("src")).toContain("/api/v1/media/video/karaoke/");
    expect(video.getAttribute("src")).toContain(".mp4");
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Воспроизвести" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    fireEvent.play(video);
    expect(screen.getByRole("button", { name: "Пауза" })).toBeInTheDocument();

    Object.defineProperty(video, "duration", { configurable: true, value: 90 });
    fireEvent.loadedMetadata(video);
    fireEvent.change(screen.getByRole("slider", { name: "Позиция воспроизведения" }), {
      target: { value: "30" },
    });
    expect(video.currentTime).toBe(30);
    expect(screen.getByText("0:30 / 1:30")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Выключить звук" }));
    expect(video.muted).toBe(true);
    expect(screen.getByRole("button", { name: "Включить звук" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Пауза" }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    fireEvent.pause(video);
    expect(screen.getByRole("button", { name: "Воспроизвести" })).toBeInTheDocument();
  });

  it("при выборе другого ролика останавливает предыдущий и оставляет новый на паузе", async () => {
    const user = userEvent.setup();
    const { container } = renderGallery();

    await user.click(screen.getByRole("button", { name: "Выбрать видео «На заре»" }));
    const firstVideo = getVideo(container);
    await user.click(screen.getByRole("button", { name: "Воспроизвести" }));
    fireEvent.play(firstVideo);
    firstVideo.currentTime = 42;

    await user.click(
      screen.getByRole("button", { name: "Выбрать видео «Зимняя сказка»" }),
    );

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("video")).toHaveLength(1);
    const secondVideo = getVideo(container);
    expect(secondVideo).not.toBe(firstVideo);
    expect(secondVideo.getAttribute("src")).toContain(".webm");
    expect(secondVideo.currentTime).toBe(0);
    expect(secondVideo.muted).toBe(false);
    expect(screen.getByRole("button", { name: "Воспроизвести" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Выбрать видео «Зимняя сказка»" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Выбрать видео «На заре»" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("повторный клик по выбранному ролику ничего не перезапускает", async () => {
    const user = userEvent.setup();
    const { container } = renderGallery();
    const button = screen.getByRole("button", { name: "Выбрать видео «На заре»" });

    await user.click(button);
    const video = getVideo(container);
    await user.click(button);

    expect(getVideo(container)).toBe(video);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(button).toBe(document.activeElement);
  });

  it("показывает ошибку воспроизведения, не ломает список и сбрасывает её при смене ролика", async () => {
    const user = userEvent.setup();
    const { container } = renderGallery();

    await user.click(screen.getByRole("button", { name: "Выбрать видео «На заре»" }));
    fireEvent.error(getVideo(container));

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Не удалось воспроизвести видео.")).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Открыть файл" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Выбрать видео/ })).toHaveLength(2);

    await user.click(
      screen.getByRole("button", { name: "Выбрать видео «Зимняя сказка»" }),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getVideo(container).getAttribute("src")).toContain(".webm");
  });

  it("разворачивает в полноэкранный режим сам плеер, а не модальное окно", async () => {
    const user = userEvent.setup();
    const { container } = renderGallery();
    await user.click(screen.getByRole("button", { name: "Выбрать видео «На заре»" }));

    const stage = container.querySelector(".karaoke-stage") as HTMLElement;
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    const exitFullscreen = vi.fn(() => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });
    const requestFullscreen = vi.fn(() => {
      fullscreenElement = stage;
      return Promise.resolve();
    });
    Object.defineProperty(stage, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });

    await user.click(screen.getByRole("button", { name: "Открыть на весь экран" }));
    await waitFor(() => expect(requestFullscreen).toHaveBeenCalledTimes(1));
    fireEvent(document, new Event("fullscreenchange"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Выйти из полноэкранного режима" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(
      screen.getByRole("button", { name: "Выйти из полноэкранного режима" }),
    );
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  });
});
