"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { ImageLightbox } from "@/components/image-lightbox";
import { mediaUrl, submitContestAnswer, type ContestQuestion } from "@/lib/api";
import {
  clearContestProgress,
  readContestProgress,
  writeContestProgress,
} from "@/lib/contest-progress";
import { picturesCountLabel } from "@/lib/contest-text";

const CONTEST_SLUG = "ti-cozel";

interface Feedback {
  kind: "wrong" | "error" | "empty";
  message: string;
}

interface TiCozelContestProps {
  questions: ContestQuestion[];
}

/**
 * Клиентская часть конкурса «Ти – козел. Крылатые фразы»: карточки заданий,
 * проверка ответов на сервере и прогресс в localStorage.
 */
export function TiCozelContest({ questions }: TiCozelContestProps) {
  const [solved, setSolved] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, Feedback | undefined>>({});
  const [activeImage, setActiveImage] = useState<ContestQuestion | null>(null);
  const closeImage = useCallback(() => setActiveImage(null), []);

  // Прогресс читаем только после монтирования — без расхождения гидрации.
  useEffect(() => {
    setSolved(readContestProgress(questions.map((question) => question.id)));
    setHydrated(true);
  }, [questions]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    writeContestProgress(solved);
  }, [solved, hydrated]);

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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>, question: ContestQuestion) => {
    event.preventDefault();
    if (solved[question.id] || pending[question.id]) {
      return;
    }

    const raw = values[question.id] ?? "";
    if (!raw.trim()) {
      setFeedback((current) => ({
        ...current,
        [question.id]: { kind: "empty", message: "Введите вариант ответа." },
      }));
      return;
    }

    setPending((current) => ({ ...current, [question.id]: true }));
    setFeedback((current) => {
      const next = { ...current };
      delete next[question.id];
      return next;
    });

    try {
      const result = await submitContestAnswer(CONTEST_SLUG, question.id, raw.trim());
      if (result.correct) {
        const canonical = result.answer?.trim() ? result.answer : raw.trim();
        setSolved((current) => ({ ...current, [question.id]: canonical }));
        setValues((current) => ({ ...current, [question.id]: canonical }));
      } else {
        setFeedback((current) => ({
          ...current,
          [question.id]: {
            kind: "wrong",
            message: "Пока неверно. Попробуйте ещё раз",
          },
        }));
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "неизвестная ошибка";
      setFeedback((current) => ({
        ...current,
        [question.id]: {
          kind: "error",
          message: `Не удалось проверить ответ: ${message}`,
        },
      }));
    } finally {
      setPending((current) => ({ ...current, [question.id]: false }));
    }
  };

  const handleReset = () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Сбросить прогресс конкурса? Все отгаданные фразы будут скрыты.")
    ) {
      return;
    }
    clearContestProgress();
    setSolved({});
    setValues({});
    setPending({});
    setFeedback({});
  };

  return (
    <div className="ti-cozel">
      <section className="contest-progress" aria-labelledby="contest-progress-title">
        <div className="contest-progress__head">
          <h2 id="contest-progress-title" className="contest-progress__summary">
            Отгадано {solvedCount} из {total}
          </h2>
          <span className="contest-progress__hint">{picturesCountLabel(total)}</span>
        </div>
        <div
          className="contest-progress__bar"
          role="progressbar"
          aria-label="Прогресс конкурса"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={solvedCount}
          aria-valuetext={`Отгадано ${solvedCount} из ${total}`}
        >
          <span
            className="contest-progress__fill"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </section>

      {allSolved ? (
        <section className="contest-congrats" role="status" aria-live="polite">
          <h2 className="contest-congrats__title">Поздравляем!</h2>
          <p className="contest-congrats__text">
            Вы отгадали все {total} крылатых фраз. Конкурс пройден!
          </p>
        </section>
      ) : null}

      <ul className="contest-tasks">
        {questions.map((question) => {
          const isSolved = Boolean(solved[question.id]);
          const isPending = Boolean(pending[question.id]);
          const itemFeedback = feedback[question.id];
          const inputId = `contest-answer-${question.id}`;
          const feedbackId = `contest-feedback-${question.id}`;
          const titleId = `contest-task-title-${question.id}`;
          const value = isSolved
            ? (solved[question.id] ?? values[question.id] ?? "")
            : (values[question.id] ?? "");

          return (
            <li
              key={question.id}
              className={`contest-task${isSolved ? " is-solved" : ""}`}
            >
              <article aria-labelledby={titleId}>
                <div className="contest-task__media">
                  <span className="contest-task__num" aria-hidden="true">
                    {String(question.position).padStart(2, "0")}
                  </span>
                  <button
                    type="button"
                    className="contest-task__image-button"
                    onClick={() => setActiveImage(question)}
                    aria-label={`Увеличить картинку задания №${question.position}`}
                    aria-haspopup="dialog"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      className="contest-task__image"
                      src={mediaUrl(question.image)}
                      alt={`Картинка задания №${question.position}`}
                      loading="lazy"
                    />
                    <span className="contest-task__zoom" aria-hidden="true">
                      Увеличить
                    </span>
                  </button>
                </div>

                <div className="contest-task__body">
                  <h2 id={titleId} className="contest-task__title">
                    Задание №{question.position}
                  </h2>

                  <form
                    className="contest-task__form"
                    onSubmit={(event) => {
                      void handleSubmit(event, question);
                    }}
                  >
                    <label className="contest-task__label" htmlFor={inputId}>
                      Ваш вариант · картинка №{question.position}
                    </label>
                    <div className="contest-task__row">
                      <input
                        id={inputId}
                        className="contest-task__input"
                        name={`answer-${question.id}`}
                        type="text"
                        value={value}
                        onChange={(event) => handleChange(question.id, event.target.value)}
                        placeholder="Ваш вариант"
                        autoComplete="off"
                        spellCheck={false}
                        disabled={isSolved || isPending}
                        aria-invalid={itemFeedback ? true : undefined}
                        aria-describedby={itemFeedback ? feedbackId : undefined}
                      />
                      <button
                        type="submit"
                        className="button button--gold contest-task__submit"
                        disabled={isSolved || isPending}
                        aria-busy={isPending || undefined}
                      >
                        {isPending ? "Проверяем…" : "Проверить"}
                      </button>
                    </div>
                  </form>

                  <div
                    id={feedbackId}
                    className="contest-task__feedback"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {isSolved ? (
                      <div className="contest-task__solved">
                        <p className="contest-task__verdict">Отгадано</p>
                        <p className="contest-task__answer">{solved[question.id]}</p>
                      </div>
                    ) : itemFeedback ? (
                      <p
                        className={`contest-task__message contest-task__message--${itemFeedback.kind}`}
                      >
                        {itemFeedback.message}
                      </p>
                    ) : null}
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>

      <div className="contest-reset">
        <button type="button" className="button button--ghost" onClick={handleReset}>
          Сбросить прогресс
        </button>
      </div>

      {activeImage ? (
        <ImageLightbox
          src={mediaUrl(activeImage.image)}
          alt={`Увеличенная картинка задания №${activeImage.position}`}
          title={`Картинка задания №${activeImage.position}`}
          onClose={closeImage}
        />
      ) : null}
    </div>
  );
}
