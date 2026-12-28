"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { writeReverseSongsCookie } from "@/lib/reverse-songs";
import { writeSlideModeCookie } from "@/lib/slide-mode";

interface ContextSwitcherProps {
  initialSlideshow: boolean;
  initialReverseSongs: boolean;
}

/**
 * Переключатель режима показа. Значение хранится в обычной cookie
 * `show-slide`: `1` — слайд-шоу, отсутствие/иное значение — все задания.
 * Отдельный переключатель направления фрагментов хранится в cookie
 * `reverse-songs=1` и не зависит от режима показа.
 */
export function ContextSwitcher({
  initialSlideshow,
  initialReverseSongs,
}: ContextSwitcherProps) {
  const router = useRouter();
  const [slideshow, setSlideshow] = useState(initialSlideshow);
  const [reverseSongs, setReverseSongs] = useState(initialReverseSongs);

  const chooseMode = (enabled: boolean) => {
    writeSlideModeCookie(enabled);
    setSlideshow(enabled);
    router.refresh();
  };

  const chooseDirection = (enabled: boolean) => {
    writeReverseSongsCookie(enabled);
    setReverseSongs(enabled);
    router.refresh();
  };

  return (
    <>
      <section
        className="context-switcher"
        aria-labelledby="context-switcher-options-title"
      >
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

      <section
        className="context-switcher context-switcher--direction"
        aria-labelledby="context-switcher-direction-title"
      >
        <div className="context-switcher__head">
          <p className="eyebrow">Музыкальный конкурс</p>
          <h2 id="context-switcher-direction-title" className="section-title">
            Направление фрагментов
          </h2>
        </div>

        <div
          className="context-switcher__options"
          role="group"
          aria-label="Направление фрагментов"
        >
          <button
            type="button"
            className="context-switcher__option"
            aria-pressed={!reverseSongs}
            aria-label="Обычное направление — фрагменты играют с начала"
            onClick={() => chooseDirection(false)}
          >
            <span className="context-switcher__option-kicker">С начала</span>
            <span className="context-switcher__option-title">Обычное направление</span>
            <span className="context-switcher__option-text">
              Фрагменты «3с», «7с» и «15с» нераскрытых песен звучат как раньше — с начала
              вперёд. После раскрытия песня не запускается сама.
            </span>
            <span className="context-switcher__option-state">
              {!reverseSongs ? "Включено" : "Выбрать"}
            </span>
          </button>

          <button
            type="button"
            className="context-switcher__option"
            aria-pressed={reverseSongs}
            aria-label="Обратное направление — фрагменты играют с конца"
            onClick={() => chooseDirection(true)}
          >
            <span className="context-switcher__option-kicker">С конца</span>
            <span className="context-switcher__option-title">Обратное направление</span>
            <span className="context-switcher__option-text">
              Фрагменты нераскрытых песен играют от конца к началу. После раскрытия песня
              автоматически зазвучит обычно — с начала.
            </span>
            <span className="context-switcher__option-state">
              {reverseSongs ? "Включено" : "Выбрать"}
            </span>
          </button>
        </div>

        <p className="context-switcher__current" role="status" aria-live="polite">
          {reverseSongs
            ? "Сейчас фрагменты нераскрытых песен играют в обратном направлении — с конца к началу."
            : "Сейчас фрагменты нераскрытых песен играют в обычном направлении — с начала."}
        </p>

        <p className="context-switcher__hint">
          Отдельная настройка музыкального конкурса «Угадай МЕЕЕ-лодию» на этом устройстве.
          Она хранится в cookie <code>reverse-songs=1</code> и не меняет режим показа.
          Обычный Play и перемотка по-прежнему играют полный трек вперёд.
        </p>
      </section>
    </>
  );
}
