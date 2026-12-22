import type { Metadata } from "next";
import Link from "next/link";

import { TiCozelContest } from "@/components/ti-cozel-contest";
import {
  ApiError,
  fetchContestQuestions,
  isImageContestQuestion,
  type ContestQuestion,
} from "@/lib/api";
import { picturesCountLabel } from "@/lib/contest-text";
import { orderQuestionsForSlideshow } from "@/lib/random-order";
import { isRandomOrderEnabled } from "@/lib/random-order-server";
import { isRevealWithoutConfirmEnabled } from "@/lib/reveal-confirm-server";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Ти – козел. Крылатые фразы · NY27" },
};

const CONTEST_SLUG = "ti-cozel";

export default async function TiCozelContestPage() {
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

  const imageQuestions = questions ? questions.filter(isImageContestQuestion) : null;
  const orderedImageQuestions = imageQuestions
    ? orderQuestionsForSlideshow(imageQuestions, {
        slideshow,
        randomOrder: isRandomOrderEnabled(),
      })
    : null;
  const subtitle =
    imageQuestions && imageQuestions.length > 0
      ? `Отгадать по картинке · ${picturesCountLabel(imageQuestions.length)}`
      : "Отгадать по картинке";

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
        <p className="eyebrow">Конкурс №1 · Год Козы 2027</p>
        <h1 className="page-title contest-title">Ти – козел. Крылатые фразы</h1>
        <p className="contest-subtitle">{subtitle}</p>
        <p className="contest-rule">
          Впишите крылатую фразу к каждой картинке — ответ проверится сразу.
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
            Мы уже готовим задания и картинки. Загляните чуть позже — как только всё
            будет на месте, конкурс станет доступен.
          </p>
        </section>
      ) : null}

      {orderedImageQuestions ? (
        <TiCozelContest
          questions={orderedImageQuestions}
          slideshow={slideshow}
          skipRevealConfirm={revealWithoutConfirm}
        />
      ) : null}
    </div>
  );
}
