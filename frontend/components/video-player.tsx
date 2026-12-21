"use client";

import {
  type ChangeEvent,
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  MaximizeIcon,
  MinimizeIcon,
  PauseIcon,
  PlayIcon,
  VolumeMuteIcon,
  VolumeOnIcon,
} from "@/components/icons";
import { formatDuration } from "@/lib/format";

interface VideoPlayerProps {
  src: string;
  title: string;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onAspectRatioChange?: (ratio: number) => void;
}

/**
 * Кастомный видеоплеер для модального окна: запуск по открытию, пауза,
 * перемотка, громкость и полноэкранный режим. Управление доступно с клавиатуры.
 */
export function VideoPlayer({
  src,
  title,
  isFullscreen,
  onToggleFullscreen,
  onAspectRatioChange,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [hasPlaybackError, setHasPlaybackError] = useState(false);

  // Пытаемся запустить видео сразу после открытия модального окна. Если браузер
  // запретит автозапуск, останется большая кнопка Play и обычные элементы управления.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    try {
      const attempt = video.play();
      attempt?.catch(() => undefined);
    } catch {
      // Видео всё равно можно запустить вручную.
    }
  }, [src]);

  const togglePlayback = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    if (isPlaying) {
      video.pause();
      return;
    }

    try {
      const attempt = video.play();
      attempt?.catch(() => undefined);
    } catch {
      setHasPlaybackError(true);
    }
  }, [isPlaying]);

  function handleLoadedMetadata() {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const nextDuration = video.duration;
    setDuration(Number.isFinite(nextDuration) ? nextDuration : 0);

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      const nextRatio = video.videoWidth / video.videoHeight;
      if (Number.isFinite(nextRatio)) {
        onAspectRatioChange?.(Math.min(3, Math.max(0.4, nextRatio)));
      }
    }
  }

  function handleTimeUpdate() {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    setCurrentTime(video.currentTime);
  }

  function handleSeek(event: ChangeEvent<HTMLInputElement>) {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const nextTime = Number(event.currentTarget.value);
    if (!Number.isFinite(nextTime)) {
      return;
    }
    try {
      video.currentTime = nextTime;
    } catch {
      // Некоторые браузеры запрещают перемотку до загрузки метаданных —
      // отображение времени всё равно обновим.
    }
    setCurrentTime(nextTime);
  }

  function handleToggleMute() {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }

  function handleVolumeChange() {
    const video = videoRef.current;
    if (video) {
      setIsMuted(video.muted);
    }
  }

  const progress =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const seekStyle = { "--seek-progress": `${progress}%` } as CSSProperties;

  return (
    <div className="video-player">
      <div className="video-player__stage">
        <video
          ref={videoRef}
          className="video-player__video"
          src={src}
          playsInline
          preload="metadata"
          aria-label={`Видео «${title}»`}
          onClick={togglePlayback}
          onDoubleClick={onToggleFullscreen}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onDurationChange={handleLoadedMetadata}
          onVolumeChange={handleVolumeChange}
          onError={() => setHasPlaybackError(true)}
        />

        {!isPlaying && !hasPlaybackError ? (
          <span className="video-player__center" aria-hidden="true">
            <PlayIcon width={30} height={30} />
          </span>
        ) : null}

        {hasPlaybackError ? (
          <div className="video-player__error" role="alert">
            <p>Не удалось воспроизвести видео.</p>
            <a href={src} target="_blank" rel="noreferrer">
              Открыть файл
            </a>
          </div>
        ) : null}

        <div className="video-player__controls">
          <button
            type="button"
            className="video-player__control video-player__control--main"
            onClick={togglePlayback}
            aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
          >
            {isPlaying ? (
              <PauseIcon width={19} height={19} />
            ) : (
              <PlayIcon width={19} height={19} />
            )}
          </button>

          <input
            className="video-player__seek"
            type="range"
            min={0}
            max={duration || 0}
            step="any"
            value={duration > 0 ? Math.min(currentTime, duration) : 0}
            onChange={handleSeek}
            disabled={duration <= 0}
            style={seekStyle}
            aria-label="Позиция воспроизведения"
            aria-valuetext={`${formatDuration(currentTime)} из ${formatDuration(duration)}`}
          />

          <span className="video-player__time">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>

          <button
            type="button"
            className="video-player__control"
            onClick={handleToggleMute}
            aria-label={isMuted ? "Включить звук" : "Выключить звук"}
          >
            {isMuted ? (
              <VolumeMuteIcon width={19} height={19} />
            ) : (
              <VolumeOnIcon width={19} height={19} />
            )}
          </button>

          <button
            type="button"
            className="video-player__control"
            onClick={onToggleFullscreen}
            aria-label={
              isFullscreen ? "Выйти из полноэкранного режима" : "Открыть на весь экран"
            }
            aria-pressed={isFullscreen}
            title={isFullscreen ? "Выйти из полноэкранного режима" : "На весь экран"}
          >
            {isFullscreen ? (
              <MinimizeIcon width={19} height={19} />
            ) : (
              <MaximizeIcon width={19} height={19} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
