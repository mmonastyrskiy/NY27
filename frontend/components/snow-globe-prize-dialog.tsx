"use client";

import { useCallback, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import type { SnowGlobePrizeSnapshot } from "@/lib/api";

export interface SnowGlobePrizeDialogProps {
  prize: SnowGlobePrizeSnapshot;
  number: number;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/**
 * Доступное модальное окно подарка: focus trap, возврат фокуса, Escape,
 * клик по подложке, крестик и «Отлично!». Закрытое окно в DOM не остаётся.
 */
export function SnowGlobePrizeDialog({ prize, number, onClose }: SnowGlobePrizeDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const okButtonRef = useRef<HTMLButtonElement>(null);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    },
    [onClose],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const getFocusable = (): HTMLElement[] =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => !element.hasAttribute("disabled") && element.tabIndex !== -1,
      );

    okButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const items = getFocusable();
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const activeIsFocusable = active instanceof HTMLElement && items.includes(active);
      if (event.shiftKey) {
        if (!activeIsFocusable || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!activeIsFocusable || active === last) {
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
  }, [onClose]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="sg-dialog"
      data-testid="snow-globe-dialog-backdrop"
      onClick={handleBackdropClick}
    >
      <div
        ref={dialogRef}
        className="sg-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
      >
        <button
          type="button"
          className="sg-dialog__close"
          aria-label="Закрыть"
          onClick={onClose}
        >
          ×
        </button>
        <div className="sg-dialog__content">
          <h2 id={titleId} className="sg-dialog__title">
            Ваш подарок
          </h2>
          <p className="sg-dialog__number">
            Ваш номер: <strong>{number}</strong>
          </p>
          <div className="sg-dialog__emoji" aria-hidden="true">
            {prize.emoji}
          </div>
          <h3 className="sg-dialog__prize-title">{prize.title}</h3>
          <p id={descriptionId} className="sg-dialog__description">
            {prize.description}
          </p>
          <button
            ref={okButtonRef}
            type="button"
            className="sg-button sg-button--gold sg-dialog__ok"
            onClick={onClose}
          >
            Отлично!
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
