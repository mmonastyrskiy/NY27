import type { Metadata } from "next";
import Link from "next/link";

import { MusicContest } from "@/components/music-contest";
import {
  ApiError,
  fetchContestQuestions,
  isMusicContestQuestion,
  type ContestQuestion,
} from "@/lib/api";
import { songsCountLabel } from "@/lib/contest-text";
import { orderQuestionsForSlideshow } from "@/lib/random-order";
import { isRandomOrderEnabled } from "@/lib/random-order-server";
import { isRevealWithoutConfirmEnabled } from "@/lib/reveal-confirm-server";
import { isReverseSongsEnabled } from "@/lib/reverse-songs-server";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Угадай МЕЕЕ-лодию · NY27" },
};

const CONTEST_SLUG = "music";
const CONTEST_TITLE = "Угадай МЕЕЕ-лодию";
const CONTEST_SUBTITLE = "Угадать песню по мелодии";

export default async function MusicContestPage() {
  const slideshow = isSlideModeEnabled();
  const revealWithoutConfirm = isRevealWithoutConfirmEnabled();
  const reverseSongs = isReverseSongsEnabled();
  let questions: ContestQuestion[] | null = null;
  let notReady = false;
  let loadError: string | null = null;

  try {
    questions = await fetchContestQuestions(CONTEST_SLUG);
  } catch (error: unknown) {
    if (error instanceof ApiError && error.code === "contest_not_ready") {
      notReady = true;
    } else {
      loadError =
        error instanceof Error ? error.message : "Не удалось получить задания конкурса";
    }
  }

  const musicQuestions = questions ? questions.filter(isMusicContestQuestion) : null;
  const orderedMusicQuestions = musicQuestions
    ? orderQuestionsForSlideshow(musicQuestions, {
        slideshow,
        randomOrder: isRandomOrderEnabled(),
      })
    : null;
  const subtitle =
    musicQuestions && musicQuestions.length > 0
      ? `${CONTEST_SUBTITLE} · ${songsCountLabel(musicQuestions.length)}`
      : CONTEST_SUBTITLE;

  return (
    <div className="page contest-page">
      <header className="contest-header">
        <div className="contest-header__top">
          <Link className="contest-back" href="/contests">
            ← Все конкурсы
          </Link>
          <Link className="contest-header__mode-link" href="/context-switcher">
            Режим показа
          </Link>
        </div>
        <p className="eyebrow">Конкурс №3 · Год Козы 2027</p>
        <h1 className="page-title contest-title">{CONTEST_TITLE}</h1>
        <p className="contest-subtitle">{subtitle}</p>
        <p className="contest-rule">
          Послушайте трек и впишите название песни — ответ проверится сразу. Достаточно
          названия, исполнителя указывать не обязательно. После ответа покажем название
          и исполнителя.
        </p>
      </header>

      {loadError ? (
        <p className="notice notice-error" role="alert">
          Не удалось загрузить конкурс: {loadError}
        </p>
      ) : null}

      {notReady ? (
        <section className="contest-soon" aria-labelledby="contest-soon-title">
          <p className="eyebrow">Скоро</p>
          <h2 id="contest-soon-title" className="section-title">
            Конкурс скоро откроется
          </h2>
          <p className="contest-soon__text">
            Мы уже готовим плейлист и задания. Загляните чуть позже — как только все
            треки будут готовы, конкурс станет доступен.
          </p>
        </section>
      ) : null}

      {orderedMusicQuestions && orderedMusicQuestions.length > 0 ? (
        <MusicContest
          questions={orderedMusicQuestions}
          slideshow={slideshow}
          skipRevealConfirm={revealWithoutConfirm}
          reverseSongs={reverseSongs}
        />
      ) : null}
    </div>
  );
}
