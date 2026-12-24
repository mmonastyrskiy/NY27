import { fetchMedia, type MediaItem } from "@/lib/api";

/** Папка с караоке-видео относительно корня видеохранилища backend. */
export const KARAOKE_VIDEO_FOLDER = "karaoke";
export const KARAOKE_PAGE_SIZE = 200;

const karaokeTitleCollator = new Intl.Collator("ru", {
  numeric: true,
  sensitivity: "base",
});

/** Название ролика для интерфейса: original_name без последнего расширения. */
export function karaokeDisplayTitle(item: Pick<MediaItem, "original_name">): string {
  const originalName = item.original_name.trim();
  const lastDot = originalName.lastIndexOf(".");
  const withoutExtension = lastDot > 0 ? originalName.slice(0, lastDot) : originalName;
  return withoutExtension.trim() || originalName;
}

/** Алфавитный порядок роликов; при одинаковых названиях — по id. */
export function sortKaraokeVideos(items: readonly MediaItem[]): MediaItem[] {
  return [...items].sort((left, right) => {
    const byTitle = karaokeTitleCollator.compare(
      karaokeDisplayTitle(left),
      karaokeDisplayTitle(right),
    );
    return byTitle !== 0 ? byTitle : left.id - right.id;
  });
}

/**
 * Загрузить все видео из папки karaoke через существующий медиа-API.
 * API отдаёт страницы не длиннее 200 элементов, поэтому идём по offset до
 * последней неполной страницы и защищаемся от повторной выдачи.
 */
export async function fetchKaraokeVideos(): Promise<MediaItem[]> {
  const videos: MediaItem[] = [];
  const seenIds = new Set<number>();
  let offset = 0;

  while (true) {
    const page = await fetchMedia({
      kind: "video",
      folder: KARAOKE_VIDEO_FOLDER,
      limit: KARAOKE_PAGE_SIZE,
      offset,
    });
    const newVideos = page.filter(
      (item) => item.kind === "video" && !seenIds.has(item.id),
    );
    for (const item of newVideos) {
      seenIds.add(item.id);
      videos.push(item);
    }

    if (page.length < KARAOKE_PAGE_SIZE || newVideos.length === 0) {
      break;
    }
    offset += page.length;
  }

  return videos;
}
