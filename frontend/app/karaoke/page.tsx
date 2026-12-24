import type { Metadata } from "next";

import { KaraokeGallery } from "@/components/karaoke-gallery";
import { MusicNoteIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { fetchKaraokeVideos, sortKaraokeVideos } from "@/lib/karaoke";
import type { MediaItem } from "@/lib/api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Караоке",
  description:
    "Караоке NY27: выберите любимую песню, включите видео и подпевайте под знакомую мелодию.",
};

export default async function KaraokePage() {
  let videos: MediaItem[] = [];
  let loadError: string | null = null;

  try {
    videos = sortKaraokeVideos(await fetchKaraokeVideos());
  } catch (error: unknown) {
    loadError = error instanceof Error ? error.message : "Не удалось получить список видео";
  }

  return (
    <div className="page karaoke-page">
      <PageHeader eyebrow="Пойте вместе" title={<span className="grad-gold">Караоке</span>}>
        Выберите любимую песню, включите ролик и подпевайте — текст и мелодия уже в видео.
      </PageHeader>

      {loadError ? (
        <section className="notice notice-error karaoke-error" role="alert">
          <div className="karaoke-error__copy">
            <p>Не удалось загрузить караоке-видео.</p>
            <p>{loadError}</p>
          </div>
          <a className="button button--ghost" href="/karaoke">
            Повторить
          </a>
        </section>
      ) : videos.length === 0 ? (
        <section
          className="empty-state karaoke-empty"
          aria-labelledby="karaoke-empty-title"
          role="status"
        >
          <span className="empty-icon karaoke-empty__icon" aria-hidden="true">
            <MusicNoteIcon width={26} height={26} />
          </span>
          <h3 id="karaoke-empty-title">Караоке-видео пока не добавлены</h3>
          <p>Загляните сюда позже — здесь появятся песни, которые можно спеть под любимую мелодию.</p>
        </section>
      ) : (
        <KaraokeGallery items={videos} />
      )}
    </div>
  );
}
