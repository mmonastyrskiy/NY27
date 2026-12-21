"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { writeSlideModeCookie } from "@/lib/slide-mode";

interface ContextSwitcherProps {
  initialSlideshow: boolean;
}

/**
 * Переключатель режима показа. Значение хранится в обычной cookie
 * `show-slide`: `1` — слайд-шоу, отсутствие/иное значение — все задания.
 */
export function ContextSwitcher({ initialSlideshow }: ContextSwitcherProps) {
  const router = useRouter();
  const [slideshow, setSlideshow] = useState(initialSlideshow);

  const chooseMode = (enabled: boolean) => {
    writeSlideModeCookie(enabled);
    setSlideshow(enabled);
    router.refresh();
  };

  return (
    <section className="context-switcher" aria-labelledby="context-switcher-options-title">
      <div className="context-switcher__head">
        <p className="eyebrow">Настройка показа</p>
        <h2 id="context-switcher-options-title" className="section-title">
          Выберите режим
        </h2>
      </div>

      <div
        className="context-switcher__options"
        role="group"
        aria-label="Режим показа заданий"
      >
        <button
          type="button"
          className="context-switcher__option"
          aria-pressed={slideshow}
          aria-label="Слайд-шоу — показывать задания по одному"
          onClick={() => chooseMode(true)}
        >
          <span className="context-switcher__option-kicker">По одному</span>
          <span className="context-switcher__option-title">Слайд-шоу</span>
          <span className="context-switcher__option-text">
            На странице конкурса открыто одно задание. Переключайтесь кнопками «Назад» и
            «Далее».
          </span>
          <span className="context-switcher__option-state">
            {slideshow ? "Включено" : "Выбрать"}
          </span>
        </button>

        <button
          type="button"
          className="context-switcher__option"
          aria-pressed={!slideshow}
          aria-label="Все задания — показывать сразу"
          onClick={() => chooseMode(false)}
        >
          <span className="context-switcher__option-kicker">Сетка</span>
          <span className="context-switcher__option-title">Все задания</span>
          <span className="context-switcher__option-text">
            На странице конкурса одновременно видны все карточки заданий — как в обычном
            режиме.
          </span>
          <span className="context-switcher__option-state">
            {!slideshow ? "Включено" : "Выбрать"}
          </span>
        </button>
      </div>

      <p className="context-switcher__current" role="status" aria-live="polite">
        {slideshow
          ? "Сейчас включён режим слайд-шоу: на странице конкурса показывается одно задание."
          : "Сейчас на странице конкурса показываются все задания сразу."}
      </p>

      <p className="context-switcher__hint">
        Настройка действует на этом устройстве для всех конкурсов. Она хранится в cookie{" "}
        <code>show-slide=1</code>. Чтобы вернуть обычный вид, выключите слайд-шоу здесь или
        удалите cookie в настройках браузера.
      </p>
    </section>
  );
}
