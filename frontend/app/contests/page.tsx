import type { Metadata } from "next";
import Link from "next/link";

import { ContestCard } from "@/components/contest-card";
import { GoatEmblem } from "@/components/goat-emblem";
import { ArrowRightIcon, SnowflakeIcon } from "@/components/icons";
import { fetchContests, type ContestSummary } from "@/lib/api";
import {
  contestsWord,
  picturesCountLabel,
  riddlesCountLabel,
  songsCountLabel,
} from "@/lib/contest-text";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Конкурсы",
};

export default async function ContestsPage() {
  let contests: ContestSummary[] = [];
  let loadError: string | null = null;

  try {
    contests = await fetchContests();
  } catch (error: unknown) {
    loadError = error instanceof Error ? error.message : "Не удалось получить список конкурсов";
  }

  const hasContests = contests.length > 0;
  const pictureTotal = contests.reduce(
    (total, contest) =>
      contest.format === "image" ? total + contest.question_count : total,
    0,
  );
  const riddlesTotal = contests.reduce(
    (total, contest) =>
      contest.format === "emoji" ? total + contest.question_count : total,
    0,
  );
  const songsTotal = contests.reduce(
    (total, contest) =>
      contest.format === "music" ? total + contest.question_count : total,
    0,
  );
  const summaryParts = [
    pictureTotal > 0 ? picturesCountLabel(pictureTotal) : null,
    riddlesTotal > 0 ? riddlesCountLabel(riddlesTotal) : null,
    songsTotal > 0 ? songsCountLabel(songsTotal) : null,
  ].filter((value): value is string => value !== null);
  const questionSummary =
    summaryParts.length > 1
      ? `${summaryParts.slice(0, -1).join(", ")} и ${summaryParts[summaryParts.length - 1]}`
      : (summaryParts[0] ?? "");
  const musicContest = contests.find((contest) => contest.format === "music");
  const heroLead = musicContest
    ? "В сезоне три конкурса: крылатые фразы по картинкам, новогоднее кино по эмодзи и песни по мелодии. А в медиатеке по-прежнему можно сохранить любимые зимние фото и видео."
    : "В сезоне два конкурса: крылатые фразы по картинкам и новогоднее кино по эмодзи. А в медиатеке по-прежнему можно сохранить любимые зимние фото и видео.";
  const seasonFactTitle = hasContests
    ? `${contests.length} ${contestsWord(contests.length)}`
    : "Первый конкурс";
  const seasonFactText = hasContests
    ? questionSummary || "Задания конкурсов сезона"
    : "Конкурсы сезона уже на сайте";

  return (
    <div className="page contests-page">
      <section className="contests-hero" aria-labelledby="contests-hero-title">
        <div className="contests-hero__copy">
          <p className="eyebrow">
            <SnowflakeIcon width={15} height={15} />
            Зимний сезон · 2026 / 2027
          </p>

          <h1 id="contests-hero-title" className="contests-hero__title">
            <span className="grad-gold">Год Козы</span>
            <span>— время зимних чудес</span>
          </h1>

          <p className="lead">{heroLead}</p>

          <div className="contests-hero__actions">
            {musicContest ? (
              <Link
                className="button button--gold"
                href={`/contests/${musicContest.slug}`}
              >
                Открыть третий конкурс
                <ArrowRightIcon width={18} height={18} />
              </Link>
            ) : (
              <Link className="button button--gold" href="/contests/emoji">
                Открыть второй конкурс
                <ArrowRightIcon width={18} height={18} />
              </Link>
            )}
            <Link className="button button--ghost" href="/contests/ti-cozel">
              Первый конкурс
            </Link>
            {musicContest ? (
              <Link className="button button--ghost" href="/contests/emoji">
                Второй конкурс
              </Link>
            ) : null}
            <Link className="button button--ghost" href="/media">
              Медиатека
            </Link>
            <a className="button button--ghost" href="#contests-season">
              О конкурсах
            </a>
          </div>

          <ul className="season-facts" aria-label="Зимний сезон 2027">
            <li>
              <strong>2027</strong>
              <span>Год Козы по восточному календарю</span>
            </li>
            <li>
              <strong>{seasonFactTitle}</strong>
              <span>{seasonFactText}</span>
            </li>
          </ul>
        </div>

        <div className="hero-art" aria-hidden="true">
          <span className="hero-art__flake hero-art__flake--one">
            <SnowflakeIcon width={30} height={30} />
          </span>
          <span className="hero-art__flake hero-art__flake--two">
            <SnowflakeIcon width={18} height={18} />
          </span>
          <span className="hero-art__flake hero-art__flake--three">
            <SnowflakeIcon width={22} height={22} />
          </span>
          <div className="hero-art__ring">
            <GoatEmblem className="hero-art__goat" />
          </div>
          <p className="hero-art__caption">2027 · Год Козы</p>
        </div>

        <svg
          className="hero-hills"
          viewBox="0 0 1200 190"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 120C170 70 310 150 520 112 720 76 840 148 1200 88V190H0Z"
            fill="rgba(255,255,255,0.035)"
          />
          <path
            d="M0 158C240 106 420 178 640 142 860 108 1010 164 1200 128V190H0Z"
            fill="rgba(255,255,255,0.055)"
          />
        </svg>
      </section>

      <section
        id="contests-season"
        className="contests-season"
        aria-labelledby="contests-season-title"
      >
        <div className="contests-season__header">
          <div>
            <p className="eyebrow">Конкурсы</p>
            <h2 id="contests-season-title" className="section-title">
              Конкурсы сезона
            </h2>
          </div>
        </div>

        {loadError ? (
          <p className="notice notice-error" role="alert">
            Не удалось загрузить конкурсы: {loadError}
          </p>
        ) : null}

        {!loadError && contests.length === 0 ? (
          <p className="notice">Первый конкурс появится здесь совсем скоро.</p>
        ) : null}

        {contests.length > 0 ? (
          <ul className="season-contests">
            {contests.map((contest) => (
              <ContestCard key={contest.slug} contest={contest} />
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
