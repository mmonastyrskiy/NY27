"use client";

import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { CloseIcon } from "@/components/icons";
import { VideoPlayer } from "@/components/video-player";
import { mediaUrl, type MediaItem } from "@/lib/api";
import { formatDateTime, formatFileSize } from "@/lib/format";

interface VideoPlayerModalProps {
  item: MediaItem;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Модальное окно с видеоплеером. Рендерится через portal поверх всей страницы,
 * закрывается по крестику, клику по фону и Escape, удерживает фокус внутри
 * диалога и поддерживает нативный полноэкранный режим.
 */
export function VideoPlayerModal({ item, onClose }: VideoPlayerModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Соотношение сторон реального ролика: вертикальные видео получают узкое
  // окно без больших чёрных полей, горизонтальные — широкое.
  const [videoRatio, setVideoRatio] = useState(16 / 9);

  const close = useCallback(() => {
    if (
      document.fullscreenElement === dialogRef.current &&
      typeof document.exitFullscreen === "function"
    ) {
      void document.exitFullscreen().catch(() => undefined);
    }
    onClose();
  }, [onClose]);

  const toggleFullscreen = useCallback(async () => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    try {
      if (document.fullscreenElement === dialog) {
        if (typeof document.exitFullscreen === "function") {
          await document.exitFullscreen();
        }
      } else if (typeof dialog.requestFullscreen === "function") {
        await dialog.requestFullscreen();
      }
    } catch {
      // Браузер может запретить полноэкранный режим — плеер останется в модальном окне.
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    dialog?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // В полноэкранном режиме первый Escape должен только выйти из него.
        if (document.fullscreenElement) {
          event.preventDefault();
          if (typeof document.exitFullscreen === "function") {
            void document.exitFullscreen().catch(() => undefined);
          }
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

    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === dialogRef.current);
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [close]);

  const content = (
    <div className="video-modal">
      <button
        type="button"
        className="video-modal__backdrop"
        aria-hidden="true"
        tabIndex={-1}
        onClick={close}
      />

      <div
        ref={dialogRef}
        className="video-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        style={{ "--video-ratio": videoRatio } as CSSProperties}
      >
        <header className="video-modal__header">
          <div className="video-modal__heading">
            <p className="eyebrow">Видео</p>
            <h2 id={titleId} className="video-modal__title">
              {item.original_name}
            </h2>
            <p id={descriptionId} className="video-modal__meta">
              <span>{formatFileSize(item.size)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDateTime(item.created_at)}</span>
            </p>
          </div>

          <button
            type="button"
            className="icon-button video-modal__close"
            onClick={close}
            aria-label="Закрыть плеер"
          >
            <CloseIcon />
          </button>
        </header>

        <VideoPlayer
          src={mediaUrl(item)}
          title={item.original_name}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => {
            void toggleFullscreen();
          }}
          onAspectRatioChange={setVideoRatio}
        />
      </div>
    </div>
  );

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(content, document.body);
}
