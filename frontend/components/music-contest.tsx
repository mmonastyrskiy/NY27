"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { AnswerRevealDialog } from "@/components/answer-reveal-dialog";
import { ContestRevealControl } from "@/components/contest-reveal-controls";
import { ContestSlideshowNav } from "@/components/contest-slideshow-nav";
import { HotkeyHint } from "@/components/hotkey-hint";
import { MusicCard } from "@/components/music-card";
import {
  isMusicContestQuestion,
  revealContestAnswer,
  type ContestQuestion,
  type MusicContestQuestion,
} from "@/lib/api";
import { songsCountLabel } from "@/lib/contest-text";
import { useContestSlideshow } from "@/lib/use-contest-slideshow";
import { contestRevealStatusId, useContestReveal } from "@/lib/use-contest-reveal";

const CONTEST_SLUG = "music";
const FRAGMENT_DURATIONS = [3, 7, 15] as const;
const RESET_CONFIRM_MESSAGE =
  "Сбросить прогресс конкурса? Все отгаданные названия песен будут скрыты.";

interface MusicContestProps {
  questions: ContestQuestion[];
  slideshow?: boolean;
  skipRevealConfirm?: boolean;
  /** Обратное направление фрагментов нераскрытых песен (cookie `reverse-songs=1`). */
  reverseSongs?: boolean;
}

interface MusicContestContentProps {
  questions: MusicContestQuestion[];
  slideshow: boolean;
  skipRevealConfirm: boolean;
  reverseSongs: boolean;
}

/**
 * Клиентская часть музыкального конкурса: нейтральные карточки с плеером,
 * проверка названий песен на сервере и прогресс в localStorage.
 */
export function MusicContest({
  questions,
  slideshow = false,
  skipRevealConfirm = false,
  reverseSongs = false,
}: MusicContestProps) {
  const musicQuestions = useMemo(
    () => questions.filter(isMusicContestQuestion),
    [questions],
  );

  if (musicQuestions.length === 0) {
    return null;
  }

  return (
    <MusicContestContent
      questions={musicQuestions}
      slideshow={slideshow}
      skipRevealConfirm={skipRevealConfirm}
      reverseSongs={reverseSongs}
    />
  );
}

function MusicContestContent({
  questions,
  slideshow,
  skipRevealConfirm,
  reverseSongs,
}: MusicContestContentProps) {
  const taskListRef = useRef<HTMLUListElement>(null);
  const visibleTaskRef = useRef<HTMLLIElement>(null);
  const shouldFocusTaskRef = useRef(false);
  const artistEnrichmentAttemptedRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  const {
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
    revealed,
    revealedArtists,
    revealPending,
    revealError,
    confirmQuestion,
    confirmQuestionId,
    anyRevealPending,
    hasPendingAnswerCheck,
    requestReveal,
    confirmReveal,
    cancelReveal,
    rememberSolvedArtist,
  } = useContestReveal({
    slug: CONTEST_SLUG,
    questions,
    resetConfirmMessage: RESET_CONFIRM_MESSAGE,
    skipConfirm: skipRevealConfirm,
  });
  const solvedRef = useRef(solved);
  solvedRef.current = solved;
  // Одноразовый сигнал «песня только что раскрылась» для автозапуска её
  // обычного полного трека. Храним счётчик по id: он увеличивается только
  // при переходе «нераскрыта → раскрыта» после успешной проверки/раскрытия.
  const [normalPlaybackTokens, setNormalPlaybackTokens] = useState<Record<string, number>>({});
  const revealedIdsRef = useRef<Set<string> | null>(null);
  const { currentIndex, visibleQuestions, goPrevious, goNext } = useContestSlideshow(
    questions,
    slideshow,
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!reverseSongs) {
      revealedIdsRef.current = null;
      return;
    }
    // Ждём чтения localStorage: уже отгаданные при загрузке песни не должны
    // получить автозапуск.
    if (!hydrated) {
      return;
    }
    const visibleIds = new Set<string>();
    for (const question of questions) {
      if (solved[question.id] || revealed[question.id] !== undefined) {
        visibleIds.add(question.id);
      }
    }
    const previous = revealedIdsRef.current;
    revealedIdsRef.current = visibleIds;
    if (previous === null) {
      return;
    }
    const newlyRevealed = Array.from(visibleIds).filter((id) => !previous.has(id));
    if (newlyRevealed.length === 0) {
      return;
    }
    setNormalPlaybackTokens((current) => {
      const next = { ...current };
      for (const questionId of newlyRevealed) {
        next[questionId] = (next[questionId] ?? 0) + 1;
      }
      return next;
    });
  }, [hydrated, questions, reverseSongs, revealed, solved]);

  // Старый прогресс хранит только название. Для уже решённых вопросов без
  // исполнителя один раз берём его из существующего stateless reveal.
  // Это не переводит задание в «раскрыто» и не меняет прогресс.
  useEffect(() => {
    for (const attemptedId of Array.from(artistEnrichmentAttemptedRef.current)) {
      if (!(attemptedId in solved)) {
        artistEnrichmentAttemptedRef.current.delete(attemptedId);
      }
    }
    for (const questionId of Object.keys(solved)) {
      if (solvedArtists[questionId]) {
        continue;
      }
      if (artistEnrichmentAttemptedRef.current.has(questionId)) {
        continue;
      }
      artistEnrichmentAttemptedRef.current.add(questionId);
      void revealContestAnswer(CONTEST_SLUG, questionId)
        .then((result) => {
          const artist = result.artist?.trim();
          if (mountedRef.current && artist && solvedRef.current[questionId]) {
            rememberSolvedArtist(questionId, artist);
          }
        })
        .catch(() => {
          // Прогресс остаётся решённым; попробуем восстановить исполнителя
          // при следующем открытии страницы.
        });
    }
  }, [rememberSolvedArtist, solved, solvedArtists]);

  // После кнопок «Назад»/«Далее» фокус не должен оставаться на кнопке
  // навигации: иначе следующий Пробел снова переключит слайд. Переводим
  // его на контейнер нового задания (tabIndex=-1) — тогда Пробел снова
  // управляет текущей мелодией.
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
    cancelReveal();
    goPrevious();
    scrollToTasks();
  };

  const handleNextSlide = () => {
    if (currentIndex >= total - 1) {
      return;
    }
    shouldFocusTaskRef.current = true;
    cancelReveal();
    goNext();
    scrollToTasks();
  };

  return (
    <div className="music-contest">
      <section className="contest-progress" aria-labelledby="contest-progress-title">
        <div className="contest-progress__head">
          <h2 id="contest-progress-title" className="contest-progress__summary">
            Отгадано {solvedCount} из {total}
          </h2>
          <span className="contest-progress__hint">{songsCountLabel(total)}</span>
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
            Вы угадали все {songsCountLabel(total)}. Конкурс пройден!
          </p>
        </section>
      ) : null}

      <ul
        ref={taskListRef}
        className={`contest-tasks music-tasks${
          slideshow ? " contest-tasks--slideshow" : ""
        }`}
      >
        {visibleQuestions.map((question) => {
          const isSolved = Boolean(solved[question.id]);
          const revealedAnswer = isSolved ? undefined : revealed[question.id];
          const isRevealed = revealedAnswer !== undefined;
          const isHidden = !isSolved && !isRevealed;
          const isPending = Boolean(pending[question.id]);
          const isRevealPending = Boolean(revealPending[question.id]);
          const itemFeedback = feedback[question.id];
          const visibleFeedback = isSolved || isRevealed ? undefined : itemFeedback;
          const inputId = `music-answer-${question.id}`;
          const feedbackId = `music-feedback-${question.id}`;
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
              className={`contest-task music-task${
                isSolved ? " is-solved" : isRevealed ? " is-revealed" : ""
              }`}
            >
              <div className="music-task__card">
                <div className="music-task__audio">
                  <span
                    className="contest-task__num music-task__num"
                    aria-hidden="true"
                  >
                    {String(question.position).padStart(2, "0")}
                  </span>
                  <MusicCard
                    item={question.audio}
                    title={`Мелодия №${question.position}`}
                    eyebrow="Угадайте песню"
                    showMeta={false}
                    className="music-task__music"
                    fragmentDurations={FRAGMENT_DURATIONS}
                    spaceShortcut={slideshow}
                    reverseFragments={reverseSongs && isHidden}
                    normalPlaybackToken={
                      reverseSongs ? (normalPlaybackTokens[question.id] ?? 0) : 0
                    }
                  />
                </div>

                <div className="contest-task__body music-task__body">
                  <form
                    className="contest-task__form"
                    onSubmit={(event) => {
                      void handleSubmit(event, question.id);
                    }}
                  >
                    <label className="contest-task__label" htmlFor={inputId}>
                      Название песни · мелодия №{question.position}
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
                        {solvedArtists[question.id] ? (
                          <p className="contest-task__artist">
                            Исполнитель: {solvedArtists[question.id]}
                          </p>
                        ) : null}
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
                    revealedArtist={
                      isRevealed ? revealedArtists[question.id] : undefined
                    }
                    solved={isSolved}
                    pending={isRevealPending}
                    busy={hasPendingAnswerCheck || anyRevealPending}
                    error={revealError[question.id]}
                    skipConfirm={skipRevealConfirm}
                    dialogOpen={confirmQuestionId === question.id && !skipRevealConfirm}
                    onRequest={requestReveal}
                  />
                </div>
              </div>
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
          <HotkeyHint className="contest-hotkey-hint">
            воспроизвести или приостановить мелодию
          </HotkeyHint>
        </>
      ) : null}

      <div className="contest-reset">
        <button type="button" className="button button--ghost" onClick={handleReset}>
          Сбросить прогресс
        </button>
      </div>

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
