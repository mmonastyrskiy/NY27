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

const PLAYBACK_ERROR_MESSAGE = "Не удалось воспроизвести файл";

export interface MusicPlayerProps {
  src: string;
  title: string;
  className?: string;
  onError?: (message: string) => void;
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
 */
export function MusicPlayer({ src, title, className, onError }: MusicPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const player: RegisteredPlayer = {
      audio,
      pause: () => {
        audio.pause();
        setIsPlaying(false);
      },
    };
    registeredPlayers.add(player);
    return () => {
      registeredPlayers.delete(player);
      audio.pause();
    };
  }, [src]);

  // При смене файла начинаем с чистого состояния: плеер не продолжает старый трек.
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setHasError(false);
  }, [src]);

  const reportError = useCallback(() => {
    setHasError(true);
    setIsPlaying(false);
    onError?.(PLAYBACK_ERROR_MESSAGE);
  }, [onError]);

  const startPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    setHasError(false);
    try {
      const attempt = audio.play();
      attempt?.catch(reportError);
    } catch {
      reportError();
    }
  }, [reportError]);

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (isPlaying) {
      audio.pause();
      return;
    }
    startPlayback();
  }, [isPlaying, startPlayback]);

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
    setCurrentTime(0);
    setIsPlaying(false);
  }

  function handleSeek(event: ChangeEvent<HTMLInputElement>) {
    const audio = audioRef.current;
    const nextTime = Number(event.currentTarget.value);
    if (!audio || !Number.isFinite(nextTime)) {
      return;
    }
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

  return (
    <div className={rootClassName}>
      <div className="music-player__controls">
        <button
          type="button"
          className="music-player__toggle"
          onClick={togglePlayback}
          aria-label={isPlaying ? `Пауза „${title}“` : `Воспроизвести „${title}“`}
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
