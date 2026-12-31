"use client";

import { FULLSCREEN_LIGHTBOX_HINT, FullscreenLightbox } from "@/components/fullscreen-lightbox";

interface ImageLightboxProps {
  src: string;
  alt: string;
  title: string;
  onClose: () => void;
}

/**
 * Модальное окно для увеличенного изображения. Рендерится через portal поверх
 * страницы, закрывается крестиком, кликом по фону, Escape и Пробелом, удерживает
 * фокус внутри диалога и возвращает его на картинку-триггер после закрытия.
 */
export function ImageLightbox({ src, alt, title, onClose }: ImageLightboxProps) {
  return (
    <FullscreenLightbox
      title={title}
      closeLabel="Закрыть изображение"
      hint={FULLSCREEN_LIGHTBOX_HINT}
      onClose={onClose}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="image-lightbox__image" src={src} alt={alt} />
    </FullscreenLightbox>
  );
}
