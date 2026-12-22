import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const MUSIC: MediaItem = {
  id: 3,
  filename: "contest1/зима.mp3",
  folder: "contest1",
  original_name: "зима.mp3",
  mime_type: "audio/mpeg",
  size: 3145728,
  kind: "music",
  created_at: "2027-01-03T12:00:00Z",
};

describe("Страница «Медиатека»", () => {
  beforeEach(() => {
    vi.mocked(fetchMedia).mockReset();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  it("показывает фото, видео и музыку и третий тип в форме загрузки", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchMedia).mockResolvedValue([PHOTO, VIDEO, MUSIC]);

    render(await MediaPage());

    expect(screen.getByRole("heading", { level: 1, name: /Медиатека/ })).toBeInTheDocument();
    expect(screen.getByText("Фото, видео и музыка")).toBeInTheDocument();
    expect(screen.getByText(/Загружайте изображения, видео и музыку/)).toBeInTheDocument();

    expect(screen.getByRole("heading", { level: 2, name: "Добавить файл" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Загрузить" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Фото" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Видео" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const musicTab = screen.getByRole("button", { name: "Музыка" });
    expect(musicTab).toHaveAttribute("aria-pressed", "false");

    expect(
      screen.getByRole("heading", { level: 2, name: "Загруженные файлы" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Файлов: 3")).toBeInTheDocument();
    expect(screen.getByText("snow.jpg")).toBeInTheDocument();
    expect(screen.getByText("fireworks.mp4")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Открыть видео «fireworks.mp4»" }),
    ).toBeInTheDocument();

    const musicArticle = screen.getByRole("article", { name: "зима.mp3" });
    expect(within(musicArticle).getByText("Музыка")).toBeInTheDocument();
    expect(within(musicArticle).getByText("3 МБ")).toBeInTheDocument();
    expect(
      within(musicArticle).getByRole("button", { name: "Воспроизвести „зима.mp3“" }),
    ).toBeInTheDocument();
    expect(within(musicArticle).getByRole("slider", { name: "Позиция воспроизведения" }))
      .toBeInTheDocument();
    expect(within(musicArticle).getByText("0:00 / 0:00")).toBeInTheDocument();

    const musicAudio = musicArticle.querySelector("audio");
    expect(musicAudio).not.toBeNull();
    expect(musicAudio?.getAttribute("src")).toContain(
      "/api/v1/media/music/contest1/%D0%B7%D0%B8%D0%BC%D0%B0.mp3",
    );
    // В общей медиатеке фрагментных кнопок нет — их получает только конкурс.
    expect(
      within(musicArticle).queryByRole("group", { name: "Прослушать фрагмент" }),
    ).not.toBeInTheDocument();
    expect(
      within(musicArticle).queryByRole("button", { name: /фрагмент/i }),
    ).not.toBeInTheDocument();

    // Переключение на «Музыку» меняет accept и подсказку формата.
    await user.click(musicTab);
    expect(musicTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Фото" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    expect(fileInput?.getAttribute("accept")).toContain(".mp3");
    expect(fileInput?.getAttribute("accept")).toContain(".opus");
    expect(fileInput?.getAttribute("accept")).toContain("audio/mpeg");
    expect(
      screen.getByText("MP3, M4A, AAC, OGG, WAV, FLAC или OPUS"),
    ).toBeInTheDocument();
  });

  it("фото и видео открывают свои модалки, а музыка — нет", async () => {
    const user = userEvent.setup();
    vi.mocked(fetchMedia).mockResolvedValue([PHOTO, VIDEO, MUSIC]);

    render(await MediaPage());

    const musicArticle = screen.getByRole("article", { name: "зима.mp3" });
    expect(within(musicArticle).queryByRole("img")).not.toBeInTheDocument();
    expect(within(musicArticle).queryByText("Фото")).not.toBeInTheDocument();
    expect(within(musicArticle).queryByText("Видео")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(
      within(musicArticle).getByRole("button", { name: "Воспроизвести „зима.mp3“" }),
    );
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Открыть фото «snow.jpg»" }));
    expect(screen.getByRole("dialog")).toHaveAccessibleName("snow.jpg");
    await user.click(screen.getByRole("button", { name: "Закрыть изображение" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Открыть видео «fireworks.mp4»" }));
    expect(screen.getByRole("dialog")).toHaveAccessibleName("fireworks.mp4");
    expect(screen.getByRole("dialog").querySelector("video")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Закрыть плеер" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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
    expect(
      screen.getByText("Добавьте первое фото, видео или музыку — файл появится здесь."),
    ).toBeInTheDocument();
  });
});
