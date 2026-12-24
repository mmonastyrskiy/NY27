import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchMedia: vi.fn() };
});

import { fetchMedia, type MediaItem } from "@/lib/api";
import {
  fetchKaraokeVideos,
  KARAOKE_PAGE_SIZE,
  KARAOKE_VIDEO_FOLDER,
  karaokeDisplayTitle,
  sortKaraokeVideos,
} from "@/lib/karaoke";

function makeMedia(
  id: number,
  originalName: string,
  kind: MediaItem["kind"] = "video",
): MediaItem {
  return {
    id,
    filename: `${KARAOKE_VIDEO_FOLDER}/${originalName}`,
    folder: KARAOKE_VIDEO_FOLDER,
    original_name: originalName,
    mime_type: kind === "video" ? "video/mp4" : "image/jpeg",
    size: 1024,
    kind,
    created_at: "2027-01-01T12:00:00Z",
  };
}

describe("Караоке: данные из медиатеки", () => {
  beforeEach(() => {
    vi.mocked(fetchMedia).mockReset();
  });

  it("строит видимое название из original_name без расширения", () => {
    expect(karaokeDisplayTitle({ original_name: "На заре.mp4" })).toBe("На заре");
    expect(karaokeDisplayTitle({ original_name: "Песня без расширения" })).toBe(
      "Песня без расширения",
    );
    expect(karaokeDisplayTitle({ original_name: "  Зима.webm  " })).toBe("Зима");
    expect(karaokeDisplayTitle({ original_name: ".mp4" })).toBe(".mp4");
  });

  it("сортирует по названию по-русски, а одинаковые названия — по id", () => {
    const items = [
      makeMedia(9, "Яблоко.mp4"),
      makeMedia(7, "Песня.mp4"),
      makeMedia(2, "Альфа.mp4"),
      makeMedia(5, "Песня.webm"),
      makeMedia(4, "Зима.mp4"),
    ];

    expect(sortKaraokeVideos(items).map((item) => item.id)).toEqual([2, 4, 5, 7, 9]);
    expect(items.map((item) => item.id)).toEqual([9, 7, 2, 5, 4]);
  });

  it("запрашивает только видео из папки karaoke и проходит все страницы API", async () => {
    const firstPage = Array.from({ length: KARAOKE_PAGE_SIZE }, (_, index) =>
      index === 0
        ? makeMedia(index + 1, "Фото.jpg", "photo")
        : makeMedia(index + 1, `Песня ${index + 1}.mp4`),
    );
    const secondPage = [makeMedia(1000, "Последняя.mp4"), makeMedia(1001, "Музыка.mp3", "music")];
    vi.mocked(fetchMedia)
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce(secondPage);

    const videos = await fetchKaraokeVideos();

    expect(fetchMedia).toHaveBeenNthCalledWith(1, {
      kind: "video",
      folder: "karaoke",
      limit: 200,
      offset: 0,
    });
    expect(fetchMedia).toHaveBeenNthCalledWith(2, {
      kind: "video",
      folder: "karaoke",
      limit: 200,
      offset: 200,
    });
    expect(videos).toHaveLength(200);
    expect(videos.every((item) => item.kind === "video")).toBe(true);
    expect(videos.map((item) => item.id)).toContain(1000);
    expect(videos.map((item) => item.id)).not.toContain(1);

    vi.mocked(fetchMedia).mockResolvedValueOnce(firstPage).mockResolvedValueOnce([]);
    await fetchKaraokeVideos();
    expect(fetchMedia).toHaveBeenCalledTimes(4);
  });

  it("не зацикливается, если API повторно отдаёт уже полученную страницу", async () => {
    const page = Array.from({ length: KARAOKE_PAGE_SIZE }, (_, index) =>
      makeMedia(index + 1, `Песня ${index + 1}.mp4`),
    );
    vi.mocked(fetchMedia).mockResolvedValueOnce(page).mockResolvedValueOnce(page);

    const videos = await fetchKaraokeVideos();

    expect(fetchMedia).toHaveBeenCalledTimes(2);
    expect(videos).toHaveLength(KARAOKE_PAGE_SIZE);
  });
});
