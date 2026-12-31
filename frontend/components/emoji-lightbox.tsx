"use client";

import { FULLSCREEN_LIGHTBOX_HINT, FullscreenLightbox } from "@/components/fullscreen-lightbox";

interface EmojiLightboxProps {
  emoji: string;
  title: string;
  onClose: () => void;
}

/**
 * Полноэкранное модальное окно с крупным эмодзи задания. Оболочка (портал,
 * закрытие, focus trap, возврат фокуса) общая с `ImageLightbox`.
 */
export function EmojiLightbox({ emoji, title, onClose }: EmojiLightboxProps) {
  const tokens = emoji.trim().split(/\s+/).filter(Boolean).length;

  return (
    <FullscreenLightbox
      title={title}
      closeLabel="Закрыть изображение"
      hint={FULLSCREEN_LIGHTBOX_HINT}
      onClose={onClose}
    >
      <p
        className="emoji-lightbox__prompt"
        data-tokens={Math.min(Math.max(tokens, 1), 3)}
      >
        {emoji}
      </p>
    </FullscreenLightbox>
  );
}
