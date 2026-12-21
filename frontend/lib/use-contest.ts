"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import { submitContestAnswer } from "@/lib/api";
import {
  clearContestProgress,
  readContestProgress,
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
  solved: Record<string, string>;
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
}

/**
 * Общая клиентская логика конкурса: значения полей, проверка ответа на
 * сервере, состояния отправки/ошибки и прогресс в localStorage по slug.
 */
export function useContestState(
  questions: ReadonlyArray<ContestQuestionRef>,
  slug: string,
  resetConfirmMessage: string,
): ContestState {
  const [solved, setSolved] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, ContestFeedback | undefined>>({});

  const knownQuestionIds = useMemo(
    () => questions.map((question) => question.id),
    [questions],
  );

  // Прогресс читаем только после монтирования — без расхождения гидрации.
  useEffect(() => {
    setSolved(readContestProgress(knownQuestionIds, slug));
    setHydrated(true);
  }, [knownQuestionIds, slug]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    writeContestProgress(solved, slug);
  }, [solved, hydrated, slug]);

  const total = questions.length;
  const solvedCount = questions.reduce(
    (count, question) => count + (solved[question.id] ? 1 : 0),
    0,
  );
  const allSolved = total > 0 && solvedCount === total;
  const progressPercent = total > 0 ? Math.round((solvedCount / total) * 100) : 0;

  const handleChange = (questionId: string, value: string) => {
    setValues((current) => ({ ...current, [questionId]: value }));
    setFeedback((current) => {
      if (!current[questionId]) {
        return current;
      }
      const next = { ...current };
      delete next[questionId];
      return next;
    });
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
    questionId: string,
  ): Promise<void> => {
    event.preventDefault();
    if (solved[questionId] || pending[questionId]) {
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

    setPending((current) => ({ ...current, [questionId]: true }));
    setFeedback((current) => {
      const next = { ...current };
      delete next[questionId];
      return next;
    });

    try {
      const result = await submitContestAnswer(slug, questionId, raw.trim());
      if (result.correct) {
        const canonical = result.answer?.trim() ? result.answer : raw.trim();
        setSolved((current) => ({ ...current, [questionId]: canonical }));
        setValues((current) => ({ ...current, [questionId]: canonical }));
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
      const message = error instanceof Error ? error.message : "неизвестная ошибка";
      setFeedback((current) => ({
        ...current,
        [questionId]: {
          kind: "error",
          message: `Не удалось проверить ответ: ${message}`,
        },
      }));
    } finally {
      setPending((current) => ({ ...current, [questionId]: false }));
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
    setSolved({});
    setValues({});
    setPending({});
    setFeedback({});
  };

  return {
    solved,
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
  };
}
