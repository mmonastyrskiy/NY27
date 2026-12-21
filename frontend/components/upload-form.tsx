"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useRef, useState } from "react";

import { ApiError, uploadMedia, type MediaKind } from "@/lib/api";
import { formatFileSize } from "@/lib/format";

const INPUT_ACCEPT: Record<MediaKind, string> = {
  photo: "image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp",
  video: "video/mp4,video/webm,video/quicktime,video/x-msvideo,video/x-matroska,.mp4,.webm,.mov,.avi,.mkv",
  music:
    "audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/wav,audio/x-wav,audio/wave,audio/flac,audio/x-flac,audio/opus,.mp3,.m4a,.aac,.ogg,.wav,.flac,.opus",
};

const FORMAT_HINTS: Record<MediaKind, string> = {
  photo: "JPG, PNG, GIF или WebP",
  video: "MP4, WebM, MOV, AVI или MKV",
  music: "MP3, M4A, AAC, OGG, WAV, FLAC или OPUS",
};

export function UploadForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<MediaKind>("photo");
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleKindChange(nextKind: MediaKind) {
    if (nextKind === kind || isUploading) {
      return;
    }
    setKind(nextKind);
    setFile(null);
    setError(null);
    setSuccess(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Сначала выберите файл.");
      return;
    }

    setError(null);
    setSuccess(null);
    setIsUploading(true);
    try {
      const uploaded = await uploadMedia(kind, file);
      setSuccess(`Файл «${uploaded.original_name}» загружен.`);
      setFile(null);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
      router.refresh();
    } catch (uploadError: unknown) {
      setError(
        uploadError instanceof ApiError
          ? uploadError.message
          : "Не удалось загрузить файл. Проверьте соединение с API.",
      );
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <section className="upload-panel" aria-labelledby="upload-title">
      <div className="upload-header">
        <div>
          <p className="eyebrow">Новая загрузка</p>
          <h2 id="upload-title">Добавить файл</h2>
        </div>
        <div className="kind-switch" role="group" aria-label="Тип файла">
          <button
            type="button"
            aria-pressed={kind === "photo"}
            onClick={() => handleKindChange("photo")}
            disabled={isUploading}
          >
            Фото
          </button>
          <button
            type="button"
            aria-pressed={kind === "video"}
            onClick={() => handleKindChange("video")}
            disabled={isUploading}
          >
            Видео
          </button>
          <button
            type="button"
            aria-pressed={kind === "music"}
            onClick={() => handleKindChange("music")}
            disabled={isUploading}
          >
            Музыка
          </button>
        </div>
      </div>

      <form className="upload-form" onSubmit={handleSubmit}>
        <label className="file-picker">
          <input
            key={kind}
            ref={inputRef}
            className="visually-hidden"
            type="file"
            name="file"
            accept={INPUT_ACCEPT[kind]}
            onChange={handleFileChange}
            disabled={isUploading}
          />
          <span className="file-picker-icon" aria-hidden="true">
            ↑
          </span>
          <span className="file-picker-text">
            <span className="file-picker-title">{file ? file.name : "Файл не выбран"}</span>
            <span className="file-picker-hint">
              {file ? formatFileSize(file.size) : FORMAT_HINTS[kind]}
            </span>
          </span>
          <span className="file-picker-action" aria-hidden="true">
            Выбрать
          </span>
        </label>
        <button className="upload-button" type="submit" disabled={!file || isUploading}>
          {isUploading ? "Загрузка…" : "Загрузить"}
        </button>
      </form>

      {error ? (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="notice notice-success" role="status">
          {success}
        </p>
      ) : null}
    </section>
  );
}
