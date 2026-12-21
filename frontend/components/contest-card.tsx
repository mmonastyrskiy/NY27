import Link from "next/link";

import { GoatEmblem } from "@/components/goat-emblem";
import { ArrowRightIcon, SnowflakeIcon } from "@/components/icons";
import type { ContestSummary } from "@/lib/api";
import {
  contestDisplaySubtitle,
  contestDisplayTitle,
  picturesCountLabel,
} from "@/lib/contest-text";

interface ContestCardProps {
  contest: ContestSummary;
  index: number;
}

/** Стилизованная карточка конкурса: вся панель — ссылка на страницу конкурса. */
export function ContestCard({ contest, index }: ContestCardProps) {
  const title = contestDisplayTitle(contest.title);
  const subtitle = contestDisplaySubtitle(contest.subtitle);
  const isOpen = contest.status === "open";

  return (
    <li className="season-contests__item">
      <Link
        href={`/contests/${contest.slug}`}
        className="season-contest-card"
        aria-label={`Открыть конкурс «${title}»`}
      >
        <span className="season-contest-card__glow" aria-hidden="true" />
        <span className="season-contest-card__art" aria-hidden="true">
          <GoatEmblem className="season-contest-card__goat" />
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
            Конкурс №{index + 1} · {picturesCountLabel(contest.question_count)}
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
