import { mediaUrl, type MediaItem } from "@/lib/api";
import { formatDateTime, formatFileSize } from "@/lib/format";

interface MediaGalleryProps {
  items: MediaItem[];
}

export function MediaGallery({ items }: MediaGalleryProps) {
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
                <div className="media-preview">
                  <span className="media-kind">{item.kind === "photo" ? "Фото" : "Видео"}</span>
                  {item.kind === "photo" ? (
                    <img src={url} alt={item.original_name} loading="lazy" />
                  ) : (
                    <video src={url} controls preload="metadata" aria-label={item.original_name} />
                  )}
                </div>
                <div className="media-body">
                  <p className="media-name" title={item.original_name}>
                    {item.original_name}
                  </p>
                  <p className="media-meta">
                    <span>{formatFileSize(item.size)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(item.created_at)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
