"use client";

import {
  type ChangeEvent,
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { PauseIcon, PlayIcon } from "@/components/icons";
import { formatDuration } from "@/lib/format";
import { useSpaceHotkey } from "@/lib/use-space-hotkey";

const PLAYBACK_ERROR_MESSAGE = "Не удалось воспроизвести файл";

export interface MusicPlayerProps {
  src: string;
  title: string;
  className?: string;
  onError?: (message: string) => void;
  /**
   * Длительности первых фрагментов трека в секундах. Если не передан или
   * пуст, кнопок фрагментов нет — поведение плеера остаётся прежним.
   */
  fragmentDurations?: readonly number[];
  /**
   * Включить глобальную горячую клавишу Пробел (то же, что основная кнопка
   * Play/Pause). По умолчанию false — обычные вызовы плеера не меняются.
   */
  spaceShortcut?: boolean;
}

interface RegisteredPlayer {
  audio: HTMLAudioElement;
  pause: () => void;
}

// Небольшой общий координатор: на странице одновременно играет только один трек.
const registeredPlayers = new Set<RegisteredPlayer>();

function pauseOtherPlayers(audio: HTMLAudioElement) {
  for (const player of registeredPlayers) {
    if (player.audio !== audio) {
      player.pause();
    }
  }
}

/**
 * Минимальный доступный аудиоплеер: без автозапуска, полноэкранного режима и
 * привязки к медиатеке. Данные (`src`, `title`) передаёт вызывающая сторона.
 *
 * С необязательным `fragmentDurations` появляются кнопки фрагментов: клик
 * запускает трек с начала через тот же `<audio>` и останавливает его, когда
 * фактическая позиция `currentTime` достигает выбранной границы.
 */
export function MusicPlayer({
  src,
  title,
  className,
  onError,
  fragmentDurations,
  spaceShortcut = false,
}: MusicPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [activeFragment, setActiveFragment] = useState<number | null>(null);
  const fragmentLimitRef = useRef<number | null>(null);
  // Метка попытки запуска: устаревший отказ play() после паузы/смены src не
  // должен показывать ошибку уже новому запуску или другому треку.
  const playbackAttemptRef = useRef(0);

  const clearFragmentLimit = useCallback(() => {
    fragmentLimitRef.current = null;
    setActiveFragment(null);
  }, []);

  const stopFragmentAtBoundary = useCallback(() => {
    const audio = audioRef.current;
    const limit = fragmentLimitRef.current;
    if (!audio || limit === null) {
      return;
    }
    const position = audio.currentTime;
    if (!Number.isFinite(position) || position < limit) {
      return;
    }
    if (position > 0) {
      setCurrentTime(position);
    }
    fragmentLimitRef.current = null;
    setActiveFragment(null);
    audio.pause();
    setIsPlaying(false);
  }, []);

  const reportError = useCallback(() => {
    playbackAttemptRef.current += 1;
    fragmentLimitRef.current = null;
    setActiveFragment(null);
    setHasError(true);
    setIsPlaying(false);
    onError?.(PLAYBACK_ERROR_MESSAGE);
  }, [onError]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const player: RegisteredPlayer = {
      audio,
      pause: () => {
        // Другой плеер забрал звук: снимаем и фрагментный лимит этого трека.
        playbackAttemptRef.current += 1;
        fragmentLimitRef.current = null;
        setActiveFragment(null);
        audio.pause();
        setIsPlaying(false);
      },
    };
    registeredPlayers.add(player);
    return () => {
      registeredPlayers.delete(player);
      playbackAttemptRef.current += 1;
      audio.pause();
    };
  }, [src]);

  // При смене файла начинаем с чистого состояния: плеер не продолжает старый трек.
  useEffect(() => {
    playbackAttemptRef.current += 1;
    fragmentLimitRef.current = null;
    setActiveFragment(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setHasError(false);
  }, [src]);

  // Пока звучит фрагмент, следим за фактической позицией на каждом кадре —
  // буферизация или ручная пауза не должны сдвигать момент остановки.
  useEffect(() => {
    if (activeFragment === null || !isPlaying) {
      return;
    }
    let frameId = window.requestAnimationFrame(function checkFragment() {
      const audio = audioRef.current;
      const limit = fragmentLimitRef.current;
      if (!audio || limit === null) {
        return;
      }
      if (audio.currentTime >= limit) {
        stopFragmentAtBoundary();
        return;
      }
      frameId = window.requestAnimationFrame(checkFragment);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [activeFragment, isPlaying, stopFragmentAtBoundary]);

  const requestPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const attemptId = playbackAttemptRef.current + 1;
    playbackAttemptRef.current = attemptId;
    setHasError(false);
    try {
      const attempt = audio.play();
      attempt?.catch(() => {
        if (playbackAttemptRef.current === attemptId) {
          reportError();
        }
      });
    } catch {
      if (playbackAttemptRef.current === attemptId) {
        reportError();
      }
    }
  }, [reportError]);

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (isPlaying) {
      playbackAttemptRef.current += 1;
      clearFragmentLimit();
      audio.pause();
      setIsPlaying(false);
      return;
    }
    // Обычный Play — всегда полнотрек: фрагментный лимит снимается.
    clearFragmentLimit();
    requestPlayback();
  }, [isPlaying, clearFragmentLimit, requestPlayback]);

  const playFragment = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      try {
        audio.currentTime = 0;
      } catch {
        // Некоторые браузеры запрещают запись currentTime до загрузки метаданных.
      }
      setCurrentTime(0);
      // Новый клик отменяет старый лимит и всегда начинает фрагмент с нуля.
      fragmentLimitRef.current = seconds;
      setActiveFragment(seconds);
      requestPlayback();
    },
    [requestPlayback],
  );

  useSpaceHotkey(spaceShortcut, togglePlayback);

  function handleLoadedMetadata() {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const nextDuration = audio.duration;
    setDuration(Number.isFinite(nextDuration) && nextDuration > 0 ? nextDuration : 0);
    const nextTime = audio.currentTime;
    setCurrentTime(Number.isFinite(nextTime) && nextTime > 0 ? nextTime : 0);
  }

  function handleTimeUpdate() {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const nextTime = audio.currentTime;
    setCurrentTime(Number.isFinite(nextTime) && nextTime > 0 ? nextTime : 0);
    const limit = fragmentLimitRef.current;
    if (limit !== null && Number.isFinite(nextTime) && nextTime >= limit) {
      stopFragmentAtBoundary();
    }
  }

  function handlePlay() {
    const audio = audioRef.current;
    if (audio) {
      pauseOtherPlayers(audio);
    }
    setIsPlaying(true);
    setHasError(false);
  }

  function handlePause() {
    clearFragmentLimit();
    setIsPlaying(false);
  }

  function handleEnded() {
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.currentTime = 0;
      } catch {
        // Некоторые браузеры запрещают запись currentTime до загрузки метаданных.
      }
    }
    clearFragmentLimit();
    setCurrentTime(0);
    setIsPlaying(false);
  }

  function handleSeek(event: ChangeEvent<HTMLInputElement>) {
    const audio = audioRef.current;
    const nextTime = Number(event.currentTarget.value);
    if (!audio || !Number.isFinite(nextTime)) {
      return;
    }
    // Ручная перемотка — управление полным треком, фрагментный лимит ей не указ.
    clearFragmentLimit();
    try {
      audio.currentTime = nextTime;
    } catch {
      // Перемотка может быть недоступна до загрузки метаданных — время всё равно покажем.
    }
    setCurrentTime(nextTime);
  }

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrentTime =
    safeDuration > 0 ? Math.min(Math.max(currentTime, 0), safeDuration) : 0;
  const progress = safeDuration > 0 ? (safeCurrentTime / safeDuration) * 100 : 0;
  const seekStyle = { "--seek-progress": `${progress}%` } as CSSProperties;
  const rootClassName = className ? `music-player ${className}` : "music-player";
  const fragments = fragmentDurations ?? [];

  return (
    <div className={rootClassName}>
      <div className="music-player__controls">
        <button
          type="button"
          className="music-player__toggle"
          onClick={togglePlayback}
          aria-label={isPlaying ? `Пауза „${title}“` : `Воспроизвести „${title}“`}
          aria-keyshortcuts={spaceShortcut ? "Space" : undefined}
        >
          {isPlaying ? (
            <PauseIcon width={18} height={18} />
          ) : (
            <PlayIcon width={18} height={18} />
          )}
        </button>

        <input
          className="music-player__seek"
          type="range"
          min={0}
          max={safeDuration}
          step={0.1}
          value={safeCurrentTime}
          onChange={handleSeek}
          disabled={safeDuration <= 0}
          aria-label="Позиция воспроизведения"
          aria-valuetext={`${formatDuration(currentTime)} из ${formatDuration(safeDuration)}`}
          style={seekStyle}
        />

        <span className="music-player__time">
          {formatDuration(currentTime)} / {formatDuration(safeDuration)}
        </span>

        <span
          className="music-player__activity"
          data-playing={isPlaying ? "true" : "false"}
          aria-hidden="true"
        >
          <span className="music-player__bar" />
          <span className="music-player__bar" />
          <span className="music-player__bar" />
        </span>
      </div>

      {fragments.length > 0 ? (
        <div className="music-player__fragments">
          <span className="music-player__fragments-label">Фрагмент</span>
          <div
            className="music-player__fragment-buttons"
            role="group"
            aria-label="Прослушать фрагмент"
          >
            {fragments.map((seconds) => {
              const isActive = activeFragment === seconds;
              return (
                <button
                  key={seconds}
                  type="button"
                  className="music-player__fragment"
                  aria-pressed={isActive}
                  aria-label={`Воспроизвести фрагмент ${seconds}с из „${title}“`}
                  onClick={() => playFragment(seconds)}
                >
                  {seconds}с
                </button>
              );
            })}
          </div>
          <span
            className="music-player__fragment-status"
            aria-live="polite"
            aria-atomic="true"
          >
            {activeFragment !== null ? `Играет фрагмент ${activeFragment}с` : ""}
          </span>
        </div>
      ) : null}

      {hasError ? (
        <p className="music-player__error" role="alert">
          {PLAYBACK_ERROR_MESSAGE}
        </p>
      ) : null}

      <audio
        ref={audioRef}
        className="music-player__audio"
        src={src}
        preload="metadata"
        hidden
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onPlay={handlePlay}
        onPause={handlePause}
        onEnded={handleEnded}
        onError={reportError}
      />
    </div>
  );
}
