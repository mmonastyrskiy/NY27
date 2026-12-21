import Link from "next/link";

import { GoatEmblem } from "@/components/goat-emblem";
import { ArrowRightIcon, MusicNoteIcon, SnowflakeIcon } from "@/components/icons";
import type { ContestSummary } from "@/lib/api";
import {
  contestDisplaySubtitle,
  contestDisplayTitle,
  tasksCountLabel,
} from "@/lib/contest-text";

interface ContestCardProps {
  contest: ContestSummary;
}

/** Стилизованная карточка конкурса: вся панель — ссылка на страницу конкурса. */
export function ContestCard({ contest }: ContestCardProps) {
  const title = contestDisplayTitle(contest.title);
  const subtitle = contestDisplaySubtitle(contest.subtitle);
  const isOpen = contest.status === "open";
  const isEmoji = contest.format === "emoji";
  const isMusic = contest.format === "music";
  const itemModifier = isEmoji
    ? " season-contests__item--emoji"
    : isMusic
      ? " season-contests__item--music"
      : "";
  const cardModifier = isEmoji
    ? " season-contest-card--emoji"
    : isMusic
      ? " season-contest-card--music"
      : "";

  return (
    <li className={`season-contests__item${itemModifier}`}>
      <Link
        href={`/contests/${contest.slug}`}
        className={`season-contest-card${cardModifier}`}
        aria-label={`Открыть конкурс «${title}»`}
      >
        <span className="season-contest-card__glow" aria-hidden="true" />
        <span className="season-contest-card__art" aria-hidden="true">
          {isMusic ? (
            <span className="season-contest-card__vinyl">
              <span className="season-contest-card__vinyl-label">
                <MusicNoteIcon width={34} height={34} />
              </span>
            </span>
          ) : contest.format === "emoji" ? (
            <span className="season-contest-card__emoji">🎬</span>
          ) : (
            <GoatEmblem className="season-contest-card__goat" />
          )}
          <SnowflakeIcon
            className="season-contest-card__flake season-contest-card__flake--one"
            width={26}
            height={26}
          />
          <SnowflakeIcon
            className="season-contest-card__flake season-contest-card__flake--two"
            width={16}
            height={16}
          />
        </span>
        <span className="season-contest-card__body">
          <span className="eyebrow season-contest-card__eyebrow">
            Конкурс №{contest.number} ·{" "}
            {tasksCountLabel(contest.question_count, contest.format)}
          </span>
          <span className="season-contest-card__title">{title}</span>
          <span className="season-contest-card__subtitle">{subtitle}</span>
          <span className="season-contest-card__footer">
            <span className={`status-pill${isOpen ? " status-pill--open" : ""}`}>
              <span className="status-pill__dot" aria-hidden="true" />
              {isOpen ? "Открыт" : "Скоро"}
            </span>
            <span className="season-contest-card__cta">
              Открыть конкурс
              <ArrowRightIcon width={18} height={18} />
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
