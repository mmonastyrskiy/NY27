import type { Metadata } from "next";
import Link from "next/link";

import { EmojiContest } from "@/components/emoji-contest";
import {
  ApiError,
  fetchContestQuestions,
  isEmojiContestQuestion,
  type ContestQuestion,
} from "@/lib/api";
import { riddlesWord } from "@/lib/contest-text";
import { orderQuestionsForSlideshow } from "@/lib/random-order";
import { isRandomOrderEnabled } from "@/lib/random-order-server";
import { isRevealWithoutConfirmEnabled } from "@/lib/reveal-confirm-server";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Новогоднее кино по смайликам · NY27" },
};

const CONTEST_SLUG = "emoji";
const CONTEST_TITLE = "Новогоднее кино по смайликам";
const CONTEST_SUBTITLE =
  "Угадать по смайликам название новогоднего кино или мультфильмов";

export default async function EmojiContestPage() {
  const slideshow = isSlideModeEnabled();
  const revealWithoutConfirm = isRevealWithoutConfirmEnabled();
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

  const emojiQuestions = questions ? questions.filter(isEmojiContestQuestion) : null;
  const orderedEmojiQuestions = emojiQuestions
    ? orderQuestionsForSlideshow(emojiQuestions, {
        slideshow,
        randomOrder: isRandomOrderEnabled(),
      })
    : null;
  const subtitle =
    emojiQuestions && emojiQuestions.length > 0
      ? `${CONTEST_SUBTITLE} · ${emojiQuestions.length} ${riddlesWord(emojiQuestions.length)}`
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
        <p className="eyebrow">Конкурс №2 · Год Козы 2027</p>
        <h1 className="page-title contest-title">{CONTEST_TITLE}</h1>
        <p className="contest-subtitle">{subtitle}</p>
        <p className="contest-rule">
          Посмотрите на эмодзи и впишите название фильма или мультфильма — ответ проверится
          сразу.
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
            Мы уже готовим эмодзи-подсказки и задания. Загляните чуть позже — как только всё
            будет готово, конкурс станет доступен.
          </p>
        </section>
      ) : null}

      {orderedEmojiQuestions && orderedEmojiQuestions.length > 0 ? (
        <EmojiContest
          questions={orderedEmojiQuestions}
          slideshow={slideshow}
          skipRevealConfirm={revealWithoutConfirm}
        />
      ) : null}
    </div>
  );
}
