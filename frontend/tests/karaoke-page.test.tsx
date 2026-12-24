import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const karaokeMocks = vi.hoisted(() => ({
  fetchKaraokeVideos: vi.fn(),
}));

vi.mock("@/lib/karaoke", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/karaoke")>();
  return { ...actual, fetchKaraokeVideos: karaokeMocks.fetchKaraokeVideos };
});

import KaraokePage, { metadata } from "@/app/karaoke/page";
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

describe("Страница «Караоке»", () => {
  beforeEach(() => {
    karaokeMocks.fetchKaraokeVideos.mockReset();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });

  it("задаёт заголовок страницы", () => {
    expect(metadata.title).toBe("Караоке");
  });

  it("показывает заголовок, список из API и ещё не запускает видео", async () => {
    karaokeMocks.fetchKaraokeVideos.mockResolvedValue([
      makeVideo(2, "Бета.mp4"),
      makeVideo(1, "Альфа.webm"),
    ]);

    render(await KaraokePage());

    expect(karaokeMocks.fetchKaraokeVideos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1, name: "Караоке" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Выберите песню" })).toBeInTheDocument();
    expect(screen.getByText("Видео: 2")).toBeInTheDocument();
    expect(screen.getByText(/текст и мелодия уже в видео/i)).toBeInTheDocument();

    const buttons = screen.getAllByRole("button", { name: /^Выбрать видео/ });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Выбрать видео «Альфа»",
      "Выбрать видео «Бета»",
    ]);
    expect(buttons.every((button) => button.getAttribute("aria-pressed") === "false")).toBe(
      true,
    );
    expect(document.querySelector("video")).toBeNull();
    expect(screen.getByRole("heading", { name: "Выберите видео" })).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(screen.queryByText(/слайд-шоу/i)).not.toBeInTheDocument();
  });

  it("показывает отдельное пустое состояние без ошибки и формы загрузки", async () => {
    karaokeMocks.fetchKaraokeVideos.mockResolvedValue([]);

    render(await KaraokePage());

    expect(screen.getByRole("heading", { level: 1, name: "Караоке" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Караоке-видео пока не добавлены");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Выбрать видео/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Загрузить" })).not.toBeInTheDocument();
    expect(document.querySelector("video")).toBeNull();
  });

  it("показывает ошибку загрузки списка и ссылку для повтора", async () => {
    karaokeMocks.fetchKaraokeVideos.mockRejectedValue(new Error("Backend недоступен"));

    render(await KaraokePage());

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Не удалось загрузить караоке-видео.")).toBeInTheDocument();
    expect(within(alert).getByText("Backend недоступен")).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Повторить" })).toHaveAttribute(
      "href",
      "/karaoke",
    );
    expect(screen.queryByRole("button", { name: /^Выбрать видео/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
