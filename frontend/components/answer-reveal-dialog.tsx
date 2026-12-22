"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { CloseIcon } from "@/components/icons";

interface AnswerRevealDialogProps {
  questionPosition: number;
  pending: boolean;
  error?: string;
  confirmDisabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Доступное подтверждение раскрытия ответа. Рендерится порталом в `body`,
 * закрывается по Escape, фону, крестику и «Отмене», удерживает фокус внутри
 * диалога, блокирует прокрутку и возвращает фокус на кнопку-триггер.
 */
export function AnswerRevealDialog({
  questionPosition,
  pending,
  error,
  confirmDisabled = false,
  onCancel,
  onConfirm,
}: AnswerRevealDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancelRef.current();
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
      const activeIsFocusable =
        active instanceof HTMLElement && focusable.includes(active);

      if (event.shiftKey) {
        if (active === first || !activeIsFocusable) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !activeIsFocusable) {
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
  }, []);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="answer-reveal">
      <button
        type="button"
        className="answer-reveal__backdrop"
        aria-hidden="true"
        tabIndex={-1}
        onClick={() => onCancelRef.current()}
      />

      <div
        ref={dialogRef}
        className="answer-reveal__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
      >
        <header className="answer-reveal__header">
          <h2 id={titleId} className="answer-reveal__title">
            Показать ответ к заданию №{questionPosition}?
          </h2>
          <button
            type="button"
            className="icon-button answer-reveal__close"
            onClick={() => onCancelRef.current()}
            aria-label="Закрыть окно подтверждения"
          >
            <CloseIcon />
          </button>
        </header>

        <p id={descriptionId} className="answer-reveal__description">
          Правильный ответ будет вписан в поле и заблокирует его. Это действие не
          засчитывается как отгаданное.
        </p>

        {error ? (
          <p className="answer-reveal__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="answer-reveal__actions">
          <button
            ref={cancelButtonRef}
            type="button"
            className="button button--ghost"
            onClick={() => onCancelRef.current()}
          >
            Отмена
          </button>
          <button
            type="button"
            className="button button--gold"
            disabled={pending || confirmDisabled}
            aria-busy={pending || undefined}
            onClick={() => {
              void onConfirm();
            }}
          >
            {pending ? "Раскрываем…" : "Показать ответ"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
