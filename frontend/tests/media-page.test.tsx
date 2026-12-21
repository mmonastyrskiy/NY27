import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/media",
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchMedia: vi.fn() };
});

import MediaPage from "@/app/media/page";
import { fetchMedia, type MediaItem } from "@/lib/api";

const PHOTO: MediaItem = {
  id: 1,
  filename: "8f2a1c0e.jpg",
  folder: "",
  original_name: "snow.jpg",
  mime_type: "image/jpeg",
  size: 2048,
  kind: "photo",
  created_at: "2027-01-01T12:00:00Z",
};

const VIDEO: MediaItem = {
  id: 2,
  filename: "c0ffee.mp4",
  folder: "",
  original_name: "fireworks.mp4",
  mime_type: "video/mp4",
  size: 1048576,
  kind: "video",
  created_at: "2027-01-02T12:00:00Z",
};

describe("Страница «Медиатека»", () => {
  beforeEach(() => {
    vi.mocked(fetchMedia).mockReset();
  });

  it("сохраняет форму загрузки и показывает медиа из существующего API", async () => {
    vi.mocked(fetchMedia).mockResolvedValue([PHOTO, VIDEO]);

    render(await MediaPage());

    expect(screen.getByRole("heading", { level: 1, name: /Медиатека/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Добавить файл" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Загрузить" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Фото" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Видео" })).toHaveAttribute("aria-pressed", "false");

    expect(
      screen.getByRole("heading", { level: 2, name: "Загруженные файлы" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Файлов: 2")).toBeInTheDocument();
    expect(screen.getByText("snow.jpg")).toBeInTheDocument();
    expect(screen.getByText("fireworks.mp4")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Открыть видео «fireworks.mp4»" }),
    ).toBeInTheDocument();
  });

  it("показывает ошибку API, но оставляет форму загрузки доступной", async () => {
    vi.mocked(fetchMedia).mockRejectedValue(new Error("API недоступен"));

    render(await MediaPage());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Не удалось загрузить ленту: API недоступен",
    );
    expect(screen.getByRole("heading", { level: 2, name: "Добавить файл" })).toBeInTheDocument();
    expect(screen.getByText("Файлов: 0")).toBeInTheDocument();
    expect(screen.getByText("Пока ничего не загружено")).toBeInTheDocument();
  });
});
