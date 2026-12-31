"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AnswerRevealDialog } from "@/components/answer-reveal-dialog";
import { ContestRevealControl } from "@/components/contest-reveal-controls";
import { ContestSlideshowNav } from "@/components/contest-slideshow-nav";
import { HotkeyHint } from "@/components/hotkey-hint";
import { ImageLightbox } from "@/components/image-lightbox";
import { mediaUrl, type ImageContestQuestion } from "@/lib/api";
import { picturesCountLabel } from "@/lib/contest-text";
import { useContestSlideshow } from "@/lib/use-contest-slideshow";
import { contestRevealStatusId, useContestReveal } from "@/lib/use-contest-reveal";
import { useSlideshowArrows } from "@/lib/use-slideshow-arrows";
import { useSpaceHotkey } from "@/lib/use-space-hotkey";

const CONTEST_SLUG = "ti-cozel";

interface TiCozelContestProps {
  questions: ImageContestQuestion[];
  slideshow?: boolean;
  skipRevealConfirm?: boolean;
}

/**
 * Клиентская часть конкурса «Ти – козел. Крылатые фразы»: карточки заданий,
 * проверка ответов на сервере и прогресс в localStorage.
 */
export function TiCozelContest({
  questions,
  slideshow = false,
  skipRevealConfirm = false,
}: TiCozelContestProps) {
  const [activeImage, setActiveImage] = useState<ImageContestQuestion | null>(null);
  const taskListRef = useRef<HTMLUListElement>(null);
  const visibleTaskRef = useRef<HTMLLIElement>(null);
  const shouldFocusTaskRef = useRef(false);
  const closeImage = useCallback(() => setActiveImage(null), []);
  const {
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
    revealed,
    revealPending,
    revealError,
    confirmQuestion,
    confirmQuestionId,
    anyRevealPending,
    hasPendingAnswerCheck,
    requestReveal,
    confirmReveal,
    cancelReveal,
  } = useContestReveal({
    slug: CONTEST_SLUG,
    questions,
    resetConfirmMessage:
      "Сбросить прогресс конкурса? Все отгаданные фразы будут скрыты.",
    skipConfirm: skipRevealConfirm,
  });
  const { currentIndex, visibleQuestions, goPrevious, goNext } = useContestSlideshow(
    questions,
    slideshow,
  );
  const visibleQuestion = visibleQuestions[0] ?? null;

  // В слайд-шоу Пробел открывает картинку единственного видимого задания.
  // Если уже открыт лайтбокс, общий фильтр не пропустит событие (aria-modal).
  useSpaceHotkey(slideshow && visibleQuestion !== null, () => {
    if (visibleQuestion) {
      setActiveImage(visibleQuestion);
    }
  });

  useEffect(() => {
    if (!shouldFocusTaskRef.current) {
      return;
    }
    shouldFocusTaskRef.current = false;
    visibleTaskRef.current?.focus({ preventScroll: true });
  }, [currentIndex]);

  const scrollToTasks = () => {
    taskListRef.current?.scrollIntoView?.({ block: "start" });
  };

  const handlePreviousSlide = () => {
    if (currentIndex <= 0) {
      return;
    }
    shouldFocusTaskRef.current = true;
    setActiveImage(null);
    cancelReveal();
    goPrevious();
    scrollToTasks();
  };

  const handleNextSlide = () => {
    if (currentIndex >= total - 1) {
      return;
    }
    shouldFocusTaskRef.current = true;
    setActiveImage(null);
    cancelReveal();
    goNext();
    scrollToTasks();
  };

  // Стрелки ←/→ в слайд-шоу переключают задания так же, как кнопки навигации.
  useSlideshowArrows(slideshow, handlePreviousSlide, handleNextSlide);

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

      <ul
        ref={taskListRef}
        className={`contest-tasks${slideshow ? " contest-tasks--slideshow" : ""}`}
      >
        {visibleQuestions.map((question) => {
          const isSolved = Boolean(solved[question.id]);
          const revealedAnswer = isSolved ? undefined : revealed[question.id];
          const isRevealed = revealedAnswer !== undefined;
          const isPending = Boolean(pending[question.id]);
          const isRevealPending = Boolean(revealPending[question.id]);
          const itemFeedback = feedback[question.id];
          const visibleFeedback = isSolved || isRevealed ? undefined : itemFeedback;
          const inputId = `contest-answer-${question.id}`;
          const feedbackId = `contest-feedback-${question.id}`;
          const titleId = `contest-task-title-${question.id}`;
          const value = isRevealed
            ? (revealedAnswer ?? "")
            : isSolved
              ? (solved[question.id] ?? values[question.id] ?? "")
              : (values[question.id] ?? "");

          return (
            <li
              key={question.id}
              ref={slideshow ? visibleTaskRef : undefined}
              tabIndex={slideshow ? -1 : undefined}
              className={`contest-task${
                isSolved ? " is-solved" : isRevealed ? " is-revealed" : ""
              }`}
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
                    aria-keyshortcuts={slideshow ? "Space" : undefined}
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
                      void handleSubmit(event, question.id);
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
                        disabled={
                          isSolved ||
                          isPending ||
                          isRevealed ||
                          isRevealPending ||
                          anyRevealPending
                        }
                        aria-invalid={visibleFeedback ? true : undefined}
                        aria-describedby={
                          isRevealed
                            ? contestRevealStatusId(question.id)
                            : visibleFeedback
                              ? feedbackId
                              : undefined
                        }
                      />
                      <button
                        type="submit"
                        className="button button--gold contest-task__submit"
                        disabled={isSolved || isPending || isRevealed || anyRevealPending}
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
                    ) : visibleFeedback ? (
                      <p
                        className={`contest-task__message contest-task__message--${visibleFeedback.kind}`}
                      >
                        {visibleFeedback.message}
                      </p>
                    ) : null}
                  </div>

                  <ContestRevealControl
                    questionId={question.id}
                    questionPosition={question.position}
                    revealedAnswer={revealedAnswer}
                    solved={isSolved}
                    pending={isRevealPending}
                    busy={hasPendingAnswerCheck || anyRevealPending}
                    error={revealError[question.id]}
                    skipConfirm={skipRevealConfirm}
                    dialogOpen={confirmQuestionId === question.id && !skipRevealConfirm}
                    onRequest={requestReveal}
                  />
                </div>
              </article>
            </li>
          );
        })}
      </ul>

      {slideshow ? (
        <>
          <ContestSlideshowNav
            current={currentIndex}
            total={total}
            onPrevious={handlePreviousSlide}
            onNext={handleNextSlide}
          />
          <HotkeyHint className="contest-hotkey-hint">увеличить картинку</HotkeyHint>
        </>
      ) : null}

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

      {confirmQuestion ? (
        <AnswerRevealDialog
          questionPosition={confirmQuestion.position}
          pending={Boolean(revealPending[confirmQuestion.id])}
          error={revealError[confirmQuestion.id]}
          confirmDisabled={hasPendingAnswerCheck}
          onCancel={cancelReveal}
          onConfirm={confirmReveal}
        />
      ) : null}
    </div>
  );
}
