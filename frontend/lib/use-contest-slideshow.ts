"use client";

import { useState } from "react";

export interface ContestSlideshowState<T> {
  /** Индекс текущего задания в слайд-шоу, начиная с нуля. */
  currentIndex: number;
  /** Одно задание в слайд-шоу или весь список в обычном режиме. */
  visibleQuestions: ReadonlyArray<T>;
  goPrevious: () => void;
  goNext: () => void;
  resetSlide: () => void;
}

/**
 * Общее состояние слайд-шоу для конкурсов. В обычном режиме возвращает весь
 * список, в режиме показа по одному — только текущее задание. Индекс всегда
 * ограничен длиной списка, чтобы смена набора вопросов не ломала рендер.
 */
export function useContestSlideshow<T>(
  questions: ReadonlyArray<T>,
  enabled: boolean,
): ContestSlideshowState<T> {
  const [requestedIndex, setRequestedIndex] = useState(0);
  const lastIndex = Math.max(questions.length - 1, 0);
  const currentIndex = Math.min(requestedIndex, lastIndex);

  const goPrevious = () => {
    if (enabled && currentIndex > 0) {
      setRequestedIndex(currentIndex - 1);
    }
  };

  const goNext = () => {
    if (enabled && currentIndex < lastIndex) {
      setRequestedIndex(currentIndex + 1);
    }
  };

  return {
    currentIndex,
    visibleQuestions: enabled
      ? questions.slice(currentIndex, currentIndex + 1)
      : questions,
    goPrevious,
    goNext,
    resetSlide: () => setRequestedIndex(0),
  };
}
