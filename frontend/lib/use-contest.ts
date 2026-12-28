"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { submitContestAnswer } from "@/lib/api";
import {
  clearContestProgress,
  readContestProgress,
  readContestProgressArtists,
  writeContestProgress,
} from "@/lib/contest-progress";

export interface ContestFeedback {
  kind: "wrong" | "error" | "empty";
  message: string;
}

interface ContestQuestionRef {
  id: string;
}

export interface ContestState {
  /** Прогресс из localStorage уже прочитан после монтирования. */
  hydrated: boolean;
  solved: Record<string, string>;
  solvedArtists: Record<string, string>;
  values: Record<string, string>;
  pending: Record<string, boolean>;
  feedback: Record<string, ContestFeedback | undefined>;
  total: number;
  solvedCount: number;
  allSolved: boolean;
  progressPercent: number;
  handleChange: (questionId: string, value: string) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>, questionId: string) => Promise<void>;
  handleReset: () => void;
  clearFeedback: (questionId: string) => void;
  /** Запомнить исполнителя для уже решённого задания (например, из старого прогресса). */
  rememberSolvedArtist: (questionId: string, artist: string) => void;
}

export interface UseContestStateOptions {
  /** Дополнительный guard формы: например, раскрытое или блокирующее задание. */
  blockSubmit?: (questionId: string) => boolean;
  /** Очистка соседнего состояния раскрытия после подтверждённого сброса. */
  onReset?: () => void;
}

/**
 * Общая клиентская логика конкурса: значения полей, проверка ответа на
 * сервере, состояния отправки/ошибки и прогресс в localStorage по slug.
 */
export function useContestState(
  questions: ReadonlyArray<ContestQuestionRef>,
  slug: string,
  resetConfirmMessage: string,
  options?: UseContestStateOptions,
): ContestState {
  const [solved, setSolved] = useState<Record<string, string>>({});
  const [solvedArtists, setSolvedArtists] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, ContestFeedback | undefined>>({});
  const checkGenerationRef = useRef(0);

  const knownQuestionIds = useMemo(
    () => questions.map((question) => question.id),
    [questions],
  );

  // Прогресс читаем только после монтирования — без расхождения гидрации.
  useEffect(() => {
    setSolved(readContestProgress(knownQuestionIds, slug));
    setSolvedArtists(readContestProgressArtists(knownQuestionIds, slug));
    setHydrated(true);
  }, [knownQuestionIds, slug]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    writeContestProgress(solved, slug, solvedArtists);
  }, [solved, solvedArtists, hydrated, slug]);

  const total = questions.length;
  const solvedCount = questions.reduce(
    (count, question) => count + (solved[question.id] ? 1 : 0),
    0,
  );
  const allSolved = total > 0 && solvedCount === total;
  const progressPercent = total > 0 ? Math.round((solvedCount / total) * 100) : 0;

  const clearFeedback = useCallback((questionId: string) => {
    setFeedback((current) => {
      if (!current[questionId]) {
        return current;
      }
      const next = { ...current };
      delete next[questionId];
      return next;
    });
  }, []);

  const rememberSolvedArtist = useCallback((questionId: string, artist: string): void => {
    const normalized = artist.trim();
    if (!normalized) {
      return;
    }
    setSolvedArtists((current) => ({ ...current, [questionId]: normalized }));
  }, []);

  const handleChange = (questionId: string, value: string) => {
    setValues((current) => ({ ...current, [questionId]: value }));
    clearFeedback(questionId);
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
    questionId: string,
  ): Promise<void> => {
    event.preventDefault();
    if (solved[questionId] || pending[questionId] || options?.blockSubmit?.(questionId)) {
      return;
    }

    const raw = values[questionId] ?? "";
    if (!raw.trim()) {
      setFeedback((current) => ({
        ...current,
        [questionId]: { kind: "empty", message: "Введите вариант ответа." },
      }));
      return;
    }

    const generation = checkGenerationRef.current;
    setPending((current) => ({ ...current, [questionId]: true }));
    clearFeedback(questionId);

    try {
      const result = await submitContestAnswer(slug, questionId, raw.trim());
      if (generation !== checkGenerationRef.current) {
        return;
      }
      if (result.correct) {
        const canonical = result.answer?.trim() ? result.answer : raw.trim();
        setSolved((current) => ({ ...current, [questionId]: canonical }));
        setValues((current) => ({ ...current, [questionId]: canonical }));
        const artist = result.artist?.trim();
        if (artist) {
          setSolvedArtists((current) => ({ ...current, [questionId]: artist }));
        }
      } else {
        setFeedback((current) => ({
          ...current,
          [questionId]: {
            kind: "wrong",
            message: "Пока неверно. Попробуйте ещё раз",
          },
        }));
      }
    } catch (error: unknown) {
      if (generation !== checkGenerationRef.current) {
        return;
      }
      const message = error instanceof Error ? error.message : "неизвестная ошибка";
      setFeedback((current) => ({
        ...current,
        [questionId]: {
          kind: "error",
          message: `Не удалось проверить ответ: ${message}`,
        },
      }));
    } finally {
      if (generation === checkGenerationRef.current) {
        setPending((current) => ({ ...current, [questionId]: false }));
      }
    }
  };

  const handleReset = () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(resetConfirmMessage)
    ) {
      return;
    }
    clearContestProgress(slug);
    checkGenerationRef.current += 1;
    setSolved({});
    setSolvedArtists({});
    setValues({});
    setPending({});
    setFeedback({});
    options?.onReset?.();
  };

  return {
    hydrated,
    solved,
    solvedArtists,
    values,
    pending,
    feedback,
    total,
    solvedCount,
    allSolved,
    progressPercent,
    handleChange,
    handleSubmit,
    handleReset,
    clearFeedback,
    rememberSolvedArtist,
  };
}
