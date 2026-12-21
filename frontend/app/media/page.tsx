import type { Metadata } from "next";

import { MediaGallery } from "@/components/media-gallery";
import { PageHeader } from "@/components/page-header";
import { UploadForm } from "@/components/upload-form";
import { fetchMedia, type MediaItem } from "@/lib/api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Медиатека",
};

export default async function MediaPage() {
  let items: MediaItem[] = [];
  let loadError: string | null = null;

  try {
    items = await fetchMedia();
  } catch (error: unknown) {
    loadError =
      error instanceof Error ? error.message : "Не удалось получить список медиафайлов";
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Фото, видео и музыка"
        title={
          <>
            Медиатека <span className="grad-gold">NY27</span>
          </>
        }
      >
        Загружайте изображения, видео и музыку — файлы сохранятся на сервере и появятся в
        общей зимней ленте.
      </PageHeader>

      <UploadForm />

      {loadError ? (
        <p className="notice notice-error" role="alert">
          Не удалось загрузить ленту: {loadError}
        </p>
      ) : null}

      <MediaGallery items={items} />
    </div>
  );
}
