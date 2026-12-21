import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MediaGallery } from "@/components/media-gallery";
import type { MediaItem } from "@/lib/api";

// Приведение типа, чтобы фикстура не зависела от дополнительных полей
// MediaItem (например, folder), которые могут добавляться к API параллельно.
const VIDEO = {
  id: 2,
  filename: "c0ffee.mp4",
  original_name: "fireworks.mp4",
  mime_type: "video/mp4",
  size: 1048576,
  kind: "video",
  created_at: "2027-01-02T12:00:00Z",
} as MediaItem;

function renderGallery() {
  return render(<MediaGallery items={[VIDEO]} />);
}

async function openPlayer(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Открыть видео «fireworks.mp4»" }));
  return screen.getByRole("dialog");
}

describe("Модальный видеоплеер", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  afterEach(() => {
    delete (document as unknown as Record<string, unknown>).fullscreenElement;
    delete (document as unknown as Record<string, unknown>).exitFullscreen;
  });

  it("не запускает видео в карточке, а открывает модальное окно и запускает ролик", async () => {
    const user = userEvent.setup();
    renderGallery();

    const trigger = screen.getByRole("button", { name: "Открыть видео «fireworks.mp4»" });
    const thumbnail = trigger.querySelector("video");
    expect(thumbnail).not.toBeNull();
    expect(thumbnail).not.toHaveAttribute("controls");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const dialog = await openPlayer(user);

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("fireworks.mp4");
    expect(within(dialog).getByText("1 МБ")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(dialog);

    const playerVideo = dialog.querySelector("video");
    expect(playerVideo).not.toBeNull();
    expect(playerVideo?.getAttribute("src")).toContain("/api/v1/media/video/c0ffee.mp4");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it("управляет воспроизведением, звуком и перемоткой", async () => {
    const user = userEvent.setup();
    renderGallery();
    const dialog = await openPlayer(user);
    const video = dialog.querySelector("video") as HTMLVideoElement;

    expect(screen.getByRole("button", { name: "Воспроизвести" })).toBeInTheDocument();
    fireEvent.play(video);
    expect(screen.getByRole("button", { name: "Пауза" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Пауза" }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    fireEvent.pause(video);
    expect(screen.getByRole("button", { name: "Воспроизвести" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Выключить звук" }));
    expect(video.muted).toBe(true);
    expect(screen.getByRole("button", { name: "Включить звук" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Включить звук" }));
    expect(video.muted).toBe(false);

    Object.defineProperty(video, "duration", { configurable: true, value: 90 });
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 720 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 1280 });
    fireEvent.loadedMetadata(video);

    expect(dialog.style.getPropertyValue("--video-ratio")).toBe("0.5625");

    const seek = screen.getByRole("slider", { name: "Позиция воспроизведения" });
    expect(seek).toHaveAttribute("max", "90");
    fireEvent.change(seek, { target: { value: "45" } });
    expect(screen.getByText("0:45 / 1:30")).toBeInTheDocument();
  });

  it("открывает плеер на весь экран и выходит из полноэкранного режима", async () => {
    const user = userEvent.setup();
    renderGallery();
    const dialog = await openPlayer(user);

    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(dialog, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });

    const exitFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });

    const fullscreenButton = screen.getByRole("button", { name: "Открыть на весь экран" });
    expect(fullscreenButton).toHaveAttribute("aria-pressed", "false");

    await user.click(fullscreenButton);
    expect(requestFullscreen).toHaveBeenCalledTimes(1);

    fullscreenElement = dialog;
    fireEvent(document, new Event("fullscreenchange"));
    expect(
      screen.getByRole("button", { name: "Выйти из полноэкранного режима" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Выйти из полноэкранного режима" }));
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  });

  it("в полноэкранном режиме первый Escape выходит из него, а не закрывает окно", async () => {
    const user = userEvent.setup();
    renderGallery();
    const dialog = await openPlayer(user);

    let fullscreenElement: Element | null = dialog;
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

    await user.keyboard("{Escape}");
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("закрывается крестиком, возвращает фокус и снимает блокировку прокрутки", async () => {
    const user = userEvent.setup();
    renderGallery();
    const trigger = screen.getByRole("button", { name: "Открыть видео «fireworks.mp4»" });

    await openPlayer(user);
    await user.click(screen.getByRole("button", { name: "Закрыть плеер" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("закрывается по клику на затемнённый фон", async () => {
    const user = userEvent.setup();
    renderGallery();
    await openPlayer(user);

    const backdrop = document.querySelector(".video-modal__backdrop");
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as HTMLElement);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });
});
