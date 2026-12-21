"use client";

import { useCallback, useEffect, useState } from "react";

import { PlayIcon } from "@/components/icons";
import { ImageLightbox } from "@/components/image-lightbox";
import { VideoPlayerModal } from "@/components/video-player-modal";
import { mediaUrl, type MediaItem } from "@/lib/api";
import { formatDateTime, formatFileSize } from "@/lib/format";

interface MediaGalleryProps {
  items: MediaItem[];
}

function MediaDate({ iso }: { iso: string }) {
  // Первый рендер одинаков на сервере и клиенте (UTC), а после гидрации
  // показываем время в часовом поясе пользователя — без hydration mismatch.
  const [text, setText] = useState(() => formatDateTime(iso, { timeZone: "UTC" }));

  useEffect(() => {
    setText(formatDateTime(iso));
  }, [iso]);

  return (
    <time className="media-date" dateTime={iso}>
      {text}
    </time>
  );
}

export function MediaGallery({ items }: MediaGalleryProps) {
  const [activeVideo, setActiveVideo] = useState<MediaItem | null>(null);
  const [activeImage, setActiveImage] = useState<MediaItem | null>(null);
  const closeVideo = useCallback(() => setActiveVideo(null), []);
  const closeImage = useCallback(() => setActiveImage(null), []);

  return (
    <section className="gallery-section" aria-labelledby="gallery-title">
      <div className="section-heading">
        <h2 id="gallery-title">Загруженные файлы</h2>
        <span className="section-count">Файлов: {items.length}</span>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            +
          </span>
          <h3>Пока ничего не загружено</h3>
          <p>Добавьте первое фото или видео — файл появится здесь.</p>
        </div>
      ) : (
        <ul className="media-grid">
          {items.map((item) => {
            const url = mediaUrl(item);
            return (
              <li key={item.id} className="media-card">
                {item.kind === "photo" ? (
                  <button
                    type="button"
                    className="media-preview media-preview--photo"
                    onClick={() => setActiveImage(item)}
                    aria-label={`Открыть фото «${item.original_name}»`}
                    aria-haspopup="dialog"
                  >
                    <span className="media-kind">Фото</span>
                    <img src={url} alt={item.original_name} loading="lazy" />
                    <span className="media-preview__zoom" aria-hidden="true">
                      Увеличить
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="media-preview media-preview--video"
                    onClick={() => setActiveVideo(item)}
                    aria-label={`Открыть видео «${item.original_name}»`}
                  >
                    <span className="media-kind">Видео</span>
                    <video
                      src={url}
                      preload="metadata"
                      muted
                      playsInline
                      aria-hidden="true"
                      tabIndex={-1}
                    />
                    <span className="media-play" aria-hidden="true">
                      <PlayIcon width={26} height={26} />
                    </span>
                  </button>
                )}
                <div className="media-body">
                  <p className="media-name" title={item.original_name}>
                    {item.original_name}
                  </p>
                  <p className="media-meta">
                    <span>{formatFileSize(item.size)}</span>
                    <span aria-hidden="true">·</span>
                    <MediaDate iso={item.created_at} />
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {activeVideo ? <VideoPlayerModal item={activeVideo} onClose={closeVideo} /> : null}
      {activeImage ? (
        <ImageLightbox
          src={mediaUrl(activeImage)}
          alt={activeImage.original_name}
          title={activeImage.original_name}
          onClose={closeImage}
        />
      ) : null}
    </section>
  );
}
