"use client";

import { useEffect, useRef } from "react";

import { hasOpenModalDialog, isEditableSpaceTarget } from "@/lib/use-space-hotkey";

/**
 * Стрелки ←/→ переключают задания в режиме слайд-шоу так же, как кнопки
 * навигации. Слушает document только при `enabled`: не мешает вводу в поля и
 * редактируемые элементы, не срабатывает при открытом модальном окне,
 * с модификаторами и во время IME-композиции.
 */
export function useSlideshowArrows(
  enabled: boolean,
  onPrevious: () => void,
  onNext: () => void,
): void {
  const handlersRef = useRef({ onPrevious, onNext });

  handlersRef.current = { onPrevious, onNext };

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }
      if (hasOpenModalDialog() || isEditableSpaceTarget(event.target)) {
        return;
      }

      event.preventDefault();
      const { onPrevious: previous, onNext: next } = handlersRef.current;
      if (event.key === "ArrowLeft") {
        previous();
      } else {
        next();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);
}
