"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { revealContestAnswer } from "@/lib/api";
import { useContestState, type ContestState } from "@/lib/use-contest";

export interface ContestRevealQuestion {
  id: string;
  position: number;
}

/** DOM-id блока статуса раскрытия: на него переводится фокус после успеха. */
export function contestRevealStatusId(questionId: string): string {
  return `contest-reveal-status-${questionId}`;
}

export interface ContestRevealState {
  revealed: Record<string, string>;
  revealedArtists: Record<string, string>;
  revealPending: Record<string, boolean>;
  revealError: Record<string, string | undefined>;
  confirmQuestionId: string | null;
  confirmQuestion: ContestRevealQuestion | null;
  anyRevealPending: boolean;
  requestReveal: (questionId: string) => void;
  confirmReveal: () => Promise<void>;
  cancelReveal: () => void;
  resetReveal: () => void;
}

export interface UseContestRevealStateOptions {
  slug: string;
  questions: ReadonlyArray<ContestRevealQuestion>;
  skipConfirm: boolean;
}

function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) {
    return record;
  }
  const next = { ...record };
  delete next[key];
  return next;
}

/**
 * Состояние явного раскрытия ответа: оно живёт только в памяти текущей
 * страницы, индексируется по `question.id` и не попадает в localStorage.
 */
export function useContestRevealState({
  slug,
  questions,
  skipConfirm,
}: UseContestRevealStateOptions): ContestRevealState {
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [revealedArtists, setRevealedArtists] = useState<Record<string, string>>({});
  const [revealPending, setRevealPending] = useState<Record<string, boolean>>({});
  const [revealError, setRevealError] = useState<Record<string, string | undefined>>({});
  const [confirmQuestionId, setConfirmQuestionId] = useState<string | null>(null);
  const [focusStatusQuestionId, setFocusStatusQuestionId] = useState<string | null>(null);

  const revealedRef = useRef<Record<string, string>>({});
  const pendingRef = useRef<Record<string, boolean>>({});
  const confirmRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);

  const startReveal = useCallback(
    async (questionId: string): Promise<void> => {
      if (revealedRef.current[questionId] !== undefined) {
        return;
      }
      if (pendingRef.current[questionId] || Object.values(pendingRef.current).some(Boolean)) {
        return;
      }

      const generation = generationRef.current;
      pendingRef.current = { ...pendingRef.current, [questionId]: true };
      setRevealPending((current) => ({ ...current, [questionId]: true }));
      setRevealError((current) => omitKey(current, questionId));

      try {
        const result = await revealContestAnswer(slug, questionId);
        if (!mountedRef.current || generation !== generationRef.current) {
          return;
        }

        revealedRef.current = { ...revealedRef.current, [questionId]: result.answer };
        setRevealed((current) => ({ ...current, [questionId]: result.answer }));
        const artist = result.artist?.trim();
        setRevealedArtists((current) =>
          artist
            ? { ...current, [questionId]: artist }
            : omitKey(current, questionId),
        );
        setRevealError((current) => omitKey(current, questionId));
        if (confirmRef.current === questionId) {
          confirmRef.current = null;
          setConfirmQuestionId(null);
        }
        setFocusStatusQuestionId(questionId);
      } catch (error: unknown) {
        if (!mountedRef.current || generation !== generationRef.current) {
          return;
        }
        const detail =
          error instanceof Error && error.message.trim()
            ? error.message
            : "неизвестная ошибка";
        setRevealError((current) => ({
          ...current,
          [questionId]: `Не удалось раскрыть ответ: ${detail}`,
        }));
      } finally {
        if (mountedRef.current && generation === generationRef.current) {
          pendingRef.current = { ...pendingRef.current, [questionId]: false };
          setRevealPending((current) => omitKey(current, questionId));
        }
      }
    },
    [slug],
  );

  const requestReveal = useCallback(
    (questionId: string): void => {
      if (revealedRef.current[questionId] !== undefined) {
        return;
      }
      if (pendingRef.current[questionId] || Object.values(pendingRef.current).some(Boolean)) {
        return;
      }
      // Одновременно открыт максимум один общий диалог подтверждения.
      if (confirmRef.current !== null) {
        return;
      }
      if (!questions.some((question) => question.id === questionId)) {
        return;
      }

      setRevealError((current) => omitKey(current, questionId));
      if (skipConfirm) {
        void startReveal(questionId);
        return;
      }
      confirmRef.current = questionId;
      setConfirmQuestionId(questionId);
    },
    [questions, skipConfirm, startReveal],
  );

  const confirmReveal = useCallback(async (): Promise<void> => {
    const questionId = confirmRef.current;
    if (questionId === null) {
      return;
    }
    if (pendingRef.current[questionId] || revealedRef.current[questionId] !== undefined) {
      return;
    }
    if (Object.values(pendingRef.current).some(Boolean)) {
      return;
    }
    await startReveal(questionId);
  }, [startReveal]);

  const cancelReveal = useCallback((): void => {
    const questionId = confirmRef.current;
    if (questionId === null) {
      return;
    }
    confirmRef.current = null;
    setConfirmQuestionId(null);
    setRevealError((current) => omitKey(current, questionId));
  }, []);

  const resetReveal = useCallback((): void => {
    generationRef.current += 1;
    pendingRef.current = {};
    confirmRef.current = null;
    revealedRef.current = {};
    setRevealed({});
    setRevealedArtists({});
    setRevealPending({});
    setRevealError({});
    setConfirmQuestionId(null);
    setFocusStatusQuestionId(null);
  }, []);

  const confirmQuestion = useMemo(
    () =>
      confirmQuestionId === null
        ? null
        : (questions.find((question) => question.id === confirmQuestionId) ?? null),
    [confirmQuestionId, questions],
  );

  // После успеха фокус уходит на статус раскрытого задания. Для skip-confirm
  // диалога нет, а для подтверждённого вариант cleanup диалога срабатывает
  // раньше этого эффекта, поэтому итоговый фокус всегда на статусе.
  useEffect(() => {
    if (focusStatusQuestionId === null || typeof document === "undefined") {
      return;
    }
    const status = document.getElementById(contestRevealStatusId(focusStatusQuestionId));
    if (!status) {
      return;
    }
    status.focus();
    setFocusStatusQuestionId(null);
  }, [focusStatusQuestionId]);

  return {
    revealed,
    revealedArtists,
    revealPending,
    revealError,
    confirmQuestionId,
    confirmQuestion,
    anyRevealPending: Object.values(revealPending).some(Boolean),
    requestReveal,
    confirmReveal,
    cancelReveal,
    resetReveal,
  };
}

export interface UseContestRevealOptions {
  slug: string;
  questions: ReadonlyArray<ContestRevealQuestion>;
  resetConfirmMessage: string;
  skipConfirm?: boolean;
}

export interface ContestRevealResultState extends ContestState {
  revealed: Record<string, string>;
  revealedArtists: Record<string, string>;
  revealPending: Record<string, boolean>;
  revealError: Record<string, string | undefined>;
  confirmQuestionId: string | null;
  confirmQuestion: ContestRevealQuestion | null;
  anyRevealPending: boolean;
  hasPendingAnswerCheck: boolean;
  skipRevealConfirm: boolean;
  requestReveal: (questionId: string) => void;
  confirmReveal: () => Promise<void>;
  cancelReveal: () => void;
  resetReveal: () => void;
}

/**
 * Общая логика конкурса + раскрытия. Она связывает обычную проверку ответа и
 * раскрытие: раскрытое задание нельзя отправить на проверку, а проверка и
 * раскрытие не выполняются одновременно.
 */
export function useContestReveal({
  slug,
  questions,
  resetConfirmMessage,
  skipConfirm = false,
}: UseContestRevealOptions): ContestRevealResultState {
  const reveal = useContestRevealState({ slug, questions, skipConfirm });
  const contest = useContestState(questions, slug, resetConfirmMessage, {
    blockSubmit: (questionId) =>
      reveal.revealed[questionId] !== undefined ||
      reveal.confirmQuestionId !== null ||
      reveal.anyRevealPending,
    onReset: reveal.resetReveal,
  });
  const hasPendingAnswerCheck = Object.values(contest.pending).some(Boolean);
  const { clearFeedback } = contest;
  const { revealed } = reveal;

  useEffect(() => {
    for (const questionId of Object.keys(revealed)) {
      clearFeedback(questionId);
    }
  }, [clearFeedback, revealed]);

  const requestReveal = (questionId: string): void => {
    if (hasPendingAnswerCheck) {
      return;
    }
    reveal.requestReveal(questionId);
  };

  const confirmReveal = async (): Promise<void> => {
    if (hasPendingAnswerCheck) {
      return;
    }
    await reveal.confirmReveal();
  };

  return {
    ...contest,
    ...reveal,
    hasPendingAnswerCheck,
    skipRevealConfirm: skipConfirm,
    requestReveal,
    confirmReveal,
  };
}
