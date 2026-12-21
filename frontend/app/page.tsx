import { MediaGallery } from "@/components/media-gallery";
import { UploadForm } from "@/components/upload-form";
import { fetchMedia, type MediaItem } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let items: MediaItem[] = [];
  let loadError: string | null = null;

  try {
    items = await fetchMedia();
  } catch (error: unknown) {
    loadError =
      error instanceof Error ? error.message : "Не удалось получить список медиафайлов";
  }

  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">NY27 · медиатека</p>
        <h1>Ваши фото и видео в одном месте</h1>
        <p className="lead">
          Загружайте изображения и видео — файлы сохранятся на сервере и появятся в общей
          ленте.
        </p>
      </header>

      <UploadForm />

      {loadError ? (
        <p className="notice notice-error" role="alert">
          Не удалось загрузить ленту: {loadError}
        </p>
      ) : null}

      <MediaGallery items={items} />

      <footer className="page-footer">NY27 · FastAPI + Next.js</footer>
    </main>
  );
}
