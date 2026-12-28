"use client";

import { type ReactNode, useId } from "react";

import { MusicNoteIcon, SnowflakeIcon } from "@/components/icons";
import { MediaDate } from "@/components/media-date";
import { MusicPlayer, type MusicFragmentDuration } from "@/components/music-player";
import { mediaUrl, type MediaItem } from "@/lib/api";
import { formatFileSize } from "@/lib/format";

export interface MusicCardProps {
  item: MediaItem;
  title?: string;
  eyebrow?: string;
  caption?: ReactNode;
  showMeta?: boolean;
  className?: string;
  fragmentDurations?: readonly MusicFragmentDuration[];
  /** Обратные фрагменты этой (ещё не раскрытой) песни. */
  reverseFragments?: boolean;
  /** Счётчик события «песня раскрыта»: смена запускает обычный трек с начала. */
  normalPlaybackToken?: number;
  /** Пробел управляет основной кнопкой Play/Pause этого плеера (только слайд-шоу конкурса). */
  spaceShortcut?: boolean;
}

/**
 * Переиспользуемая карточка трека. Не делает запросов и не зависит от
 * медиатеки/роутера: вызывающая сторона передаёт готовый `MediaItem` и при
 * желании свой заголовок, бейдж и подпись.
 */
export function MusicCard({
  item,
  title,
  eyebrow = "Музыка",
  caption,
  showMeta = true,
  className,
  fragmentDurations,
  reverseFragments = false,
  normalPlaybackToken = 0,
  spaceShortcut = false,
}: MusicCardProps) {
  const headingId = useId();
  const resolvedTitle = title ?? item.original_name;
  const rootClassName = className ? `music-card ${className}` : "music-card";

  return (
    <article className={rootClassName} aria-labelledby={headingId}>
      <div className="music-card__cover">
        <span className="music-card__snowflake music-card__snowflake--one" aria-hidden="true">
          <SnowflakeIcon width={26} height={26} />
        </span>
        <span className="music-card__snowflake music-card__snowflake--two" aria-hidden="true">
          <SnowflakeIcon width={16} height={16} />
        </span>
        <span className="music-card__vinyl" aria-hidden="true">
          <span className="music-card__vinyl-label">
            <MusicNoteIcon width={30} height={30} />
          </span>
        </span>
        <span className="music-card__note" aria-hidden="true">
          <MusicNoteIcon width={22} height={22} />
        </span>
        <span className="music-card__eyebrow">{eyebrow}</span>
      </div>

      <div className="music-card__body">
        <h3 id={headingId} className="music-card__title" title={resolvedTitle}>
          {resolvedTitle}
        </h3>
        {caption ? <p className="music-card__caption">{caption}</p> : null}
        {showMeta ? (
          <p className="music-card__meta">
            <span>{formatFileSize(item.size)}</span>
            <span aria-hidden="true">·</span>
            <MediaDate iso={item.created_at} />
          </p>
        ) : null}
        <MusicPlayer
          src={mediaUrl(item)}
          title={resolvedTitle}
          className="music-card__player"
          fragmentDurations={fragmentDurations}
          reverseFragments={reverseFragments}
          normalPlaybackToken={normalPlaybackToken}
          spaceShortcut={spaceShortcut}
        />
      </div>
    </article>
  );
}
