"use client";

interface ContestSlideshowNavProps {
  /** Индекс текущего задания, начиная с нуля. */
  current: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
}

/** Кнопки переключения заданий в режиме слайд-шоу. */
export function ContestSlideshowNav({
  current,
  total,
  onPrevious,
  onNext,
}: ContestSlideshowNavProps) {
  if (total <= 0) {
    return null;
  }

  return (
    <nav className="contest-slideshow" aria-label="Навигация по заданиям">
      <button
        type="button"
        className="button button--ghost contest-slideshow__button"
        onClick={onPrevious}
        disabled={current <= 0}
        aria-keyshortcuts="ArrowLeft"
      >
        ← Назад
      </button>
      <p
        className="contest-slideshow__status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        Задание {current + 1} из {total}
      </p>
      <button
        type="button"
        className="button button--ghost contest-slideshow__button"
        onClick={onNext}
        disabled={current >= total - 1}
        aria-keyshortcuts="ArrowRight"
      >
        Далее →
      </button>
    </nav>
  );
}
