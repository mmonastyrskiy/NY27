"use client";

import { contestRevealStatusId } from "@/lib/use-contest-reveal";

interface ContestRevealControlProps {
  questionId: string;
  questionPosition: number;
  /** Канонический ответ, если задание уже раскрыто на этой странице. */
  revealedAnswer?: string;
  /** Исполнитель раскрытого ответа (только у музыкального конкурса). */
  revealedArtist?: string;
  solved: boolean;
  pending: boolean;
  /** Другой запрос (проверка или раскрытие) временно блокирует действие. */
  busy: boolean;
  error?: string;
  skipConfirm: boolean;
  /** Открыт ли сейчас общий диалог подтверждения для этого задания. */
  dialogOpen: boolean;
  onRequest: (questionId: string) => void;
}

/**
 * Общие элементы раскрытия для карточек всех конкурсов: кнопка-триггер,
 * инлайн-ошибка без подтверждения и статус раскрытого ответа.
 */
export function ContestRevealControl({
  questionId,
  questionPosition,
  revealedAnswer,
  revealedArtist,
  solved,
  pending,
  busy,
  error,
  skipConfirm,
  dialogOpen,
  onRequest,
}: ContestRevealControlProps) {
  if (revealedAnswer !== undefined) {
    return (
      <div className="contest-reveal">
        <div
          id={contestRevealStatusId(questionId)}
          className="contest-reveal__status"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          tabIndex={-1}
        >
          <span>Ответ раскрыт — прогресс не засчитан</span>
          <span className="visually-hidden"> Ответ: {revealedAnswer}</span>
          {revealedArtist ? (
            <span className="contest-reveal__artist">
              Исполнитель: {revealedArtist}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  if (solved) {
    return null;
  }

  const showInlineError = Boolean(error) && !(dialogOpen && !skipConfirm);

  return (
    <div className="contest-reveal">
      <button
        type="button"
        className="button button--ghost contest-reveal__trigger"
        aria-label={pending ? undefined : `Показать ответ к заданию №${questionPosition}`}
        aria-haspopup={skipConfirm ? undefined : "dialog"}
        disabled={pending || busy}
        aria-busy={pending || busy || undefined}
        onClick={() => onRequest(questionId)}
      >
        {pending ? "Раскрываем…" : "Показать ответ"}
      </button>
      {showInlineError ? (
        <p className="contest-reveal__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
