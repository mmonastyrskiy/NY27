"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { CloseIcon } from "@/components/icons";

interface ImageLightboxProps {
  src: string;
  alt: string;
  title: string;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Модальное окно для увеличенного изображения. Рендерится через portal поверх
 * страницы, закрывается крестиком, кликом по фону, Escape и Пробелом, удерживает
 * фокус внутри диалога и возвращает его на картинку-триггер после закрытия.
 */
export function ImageLightbox({ src, alt, title, onClose }: ImageLightboxProps) {
  const titleId = useId();
  const hintId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    dialog?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }

      // Пробел — переключатель «развернуть / свернуть»: если лайтбокс уже
      // открыт, он закрывается тем же Пробелом (фокус в диалоге — на самом
      // контейнере, поэтому нативная активация кнопки тут не участвует).
      const isSpace = event.code === "Space" || event.key === " " || event.key === "Spacebar";
      if (isSpace) {
        if (
          event.repeat ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey
        ) {
          return;
        }
        event.preventDefault();
        close();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const container = dialogRef.current;
      if (!container) {
        return;
      }

      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [close]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="image-lightbox">
      <button
        type="button"
        className="image-lightbox__backdrop"
        aria-hidden="true"
        tabIndex={-1}
        onClick={close}
      />

      <div
        ref={dialogRef}
        className="image-lightbox__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        tabIndex={-1}
      >
        <header className="image-lightbox__header">
          <h2 id={titleId} className="image-lightbox__title">
            {title}
          </h2>
          <button
            type="button"
            className="icon-button image-lightbox__close"
            onClick={close}
            aria-label="Закрыть изображение"
          >
            <CloseIcon />
          </button>
        </header>

        <div className="image-lightbox__stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="image-lightbox__image" src={src} alt={alt} />
        </div>

        <p id={hintId} className="image-lightbox__hint">
          Нажмите Esc, Пробел или кликните по фону, чтобы закрыть
        </p>
      </div>
    </div>,
    document.body,
  );
}
