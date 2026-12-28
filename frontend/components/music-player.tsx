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
import { createReversedFragmentBuffer } from "@/lib/reverse-audio";
import { useSpaceHotkey } from "@/lib/use-space-hotkey";

const PLAYBACK_ERROR_MESSAGE = "Не удалось воспроизвести файл";

type FragmentKind = "forward" | "reverse";

interface ReversePlayback {
  attempt: number;
  source: AudioBufferSourceNode;
  frameId: number;
  duration: number;
  startedAt: number;
}

interface DecodedAudio {
  src: string;
  buffer: AudioBuffer;
}

function isAutoplayBlockedError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "NotAllowedError"
  );
}

function createAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const audioWindow = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  const Constructor = window.AudioContext ?? audioWindow.webkitAudioContext;
  if (typeof Constructor !== "function") {
    return null;
  }
  try {
    return new Constructor();
  } catch {
    return null;
  }
}

export interface MusicFragmentOption {
  seconds: number;
  reverse?: boolean;
}

export type MusicFragmentDuration = number | MusicFragmentOption;

export interface MusicPlayerProps {
  src: string;
  title: string;
  className?: string;
  onError?: (message: string) => void;
  /**
   * Фрагменты трека: число — первые N секунд вперёд, объект — с явным
   * направлением (`reverse: true` — с конца к началу). Если не передан или
   * пуст, кнопок фрагментов нет — поведение плеера остаётся прежним.
   */
  fragmentDurations?: readonly MusicFragmentDuration[];
  /**
   * Направление для числовых элементов `fragmentDurations`: true — играть
   * первые N секунд наоборот. Объекты с `reverse` задают направление сами.
   */
  reverseFragments?: boolean;
  /**
   * Счётчик события «песня раскрыта». Его изменение (после монтирования)
   * автоматически запускает полный трек в обычном направлении с начала.
   */
  normalPlaybackToken?: number;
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
 *
 * Если передан `reverseFragments`, фрагментные кнопки играют первые N секунд
 * наоборот через Web Audio API. Изменение `normalPlaybackToken` после
 * монтирования запускает обычный полный трек с начала.
 */
export function MusicPlayer({
  src,
  title,
  className,
  onError,
  fragmentDurations,
  reverseFragments = false,
  normalPlaybackToken = 0,
  spaceShortcut = false,
}: MusicPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [activeFragment, setActiveFragment] = useState<number | null>(null);
  const [fragmentKind, setFragmentKind] = useState<FragmentKind | null>(null);
  const [preparingFragment, setPreparingFragment] = useState<number | null>(null);
  const fragmentLimitRef = useRef<number | null>(null);
  const reversePlaybackRef = useRef<ReversePlayback | null>(null);
  const reverseActiveRef = useRef(false);
  const reverseAttemptRef = useRef(0);
  const reverseContextRef = useRef<AudioContext | null>(null);
  const decodedAudioRef = useRef<DecodedAudio | null>(null);
  const normalPlaybackTokenRef = useRef(normalPlaybackToken);
  // Метка попытки запуска: устаревший отказ play() после паузы/смены src не
  // должен показывать ошибку уже новому запуску или другому треку.
  const playbackAttemptRef = useRef(0);

  const stopReversePlayback = useCallback(() => {
    reverseAttemptRef.current += 1;
    reverseActiveRef.current = false;
    const playback = reversePlaybackRef.current;
    if (!playback) {
      setPreparingFragment(null);
      return;
    }
    reversePlaybackRef.current = null;
    window.cancelAnimationFrame(playback.frameId);
    playback.source.onended = null;
    try {
      playback.source.stop();
    } catch {
      // Источник уже завершился или ещё не был запущен.
    }
    try {
      playback.source.disconnect();
    } catch {
      // Узел уже отключён.
    }
    setPreparingFragment(null);
  }, []);

  const clearFragmentPlayback = useCallback(() => {
    stopReversePlayback();
    fragmentLimitRef.current = null;
    setActiveFragment(null);
    setFragmentKind(null);
  }, [stopReversePlayback]);

  const finishReversePlayback = useCallback((attempt: number) => {
    const playback = reversePlaybackRef.current;
    if (!playback || playback.attempt !== attempt) {
      return;
    }
    reversePlaybackRef.current = null;
    reverseActiveRef.current = false;
    window.cancelAnimationFrame(playback.frameId);
    playback.source.onended = null;
    try {
      playback.source.disconnect();
    } catch {
      // Узел уже отключён.
    }
    setPreparingFragment(null);
    setActiveFragment(null);
    setFragmentKind(null);
    setCurrentTime(0);
    setIsPlaying(false);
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
    setFragmentKind(null);
    audio.pause();
    setIsPlaying(false);
  }, []);

  const reportError = useCallback(() => {
    playbackAttemptRef.current += 1;
    stopReversePlayback();
    fragmentLimitRef.current = null;
    setActiveFragment(null);
    setFragmentKind(null);
    setPreparingFragment(null);
    setHasError(true);
    setIsPlaying(false);
    onError?.(PLAYBACK_ERROR_MESSAGE);
  }, [onError, stopReversePlayback]);

  const getAudioContext = useCallback((): AudioContext | null => {
    if (reverseContextRef.current) {
      return reverseContextRef.current;
    }
    const context = createAudioContext();
    if (context) {
      reverseContextRef.current = context;
    }
    return context;
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const player: RegisteredPlayer = {
      audio,
      pause: () => {
        // Другой плеер забрал звук: снимаем и фрагментный лимит этого трека,
        // и обратное воспроизведение.
        playbackAttemptRef.current += 1;
        stopReversePlayback();
        fragmentLimitRef.current = null;
        setActiveFragment(null);
        setFragmentKind(null);
        setPreparingFragment(null);
        audio.pause();
        setIsPlaying(false);
      },
    };
    registeredPlayers.add(player);
    return () => {
      registeredPlayers.delete(player);
      playbackAttemptRef.current += 1;
      audio.pause();
      stopReversePlayback();
    };
  }, [src, stopReversePlayback]);

  // При смене файла начинаем с чистого состояния: плеер не продолжает старый трек.
  useEffect(() => {
    playbackAttemptRef.current += 1;
    stopReversePlayback();
    fragmentLimitRef.current = null;
    setActiveFragment(null);
    setFragmentKind(null);
    setPreparingFragment(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setHasError(false);
    decodedAudioRef.current = null;
  }, [src, stopReversePlayback]);

  // Закрываем AudioContext при размонтировании и освобождаем декодированный буфер.
  useEffect(() => {
    return () => {
      stopReversePlayback();
      decodedAudioRef.current = null;
      const context = reverseContextRef.current;
      reverseContextRef.current = null;
      if (context) {
        try {
          void context.close().catch(() => undefined);
        } catch {
          // Контекст уже закрыт.
        }
      }
    };
  }, [stopReversePlayback]);

  // Пока звучит прямой фрагмент, следим за фактической позицией на каждом кадре —
  // буферизация или ручная пауза не должны сдвигать момент остановки.
  useEffect(() => {
    if (
      fragmentKind !== "forward" ||
      activeFragment === null ||
      !isPlaying
    ) {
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
  }, [activeFragment, fragmentKind, isPlaying, stopFragmentAtBoundary]);

  const requestPlayback = useCallback(
    (options?: { ignoreAutoplayBlock?: boolean }) => {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      const attemptId = playbackAttemptRef.current + 1;
      playbackAttemptRef.current = attemptId;
      setHasError(false);
      const handleRejection = (error: unknown) => {
        if (playbackAttemptRef.current !== attemptId) {
          return;
        }
        if (options?.ignoreAutoplayBlock && isAutoplayBlockedError(error)) {
          setIsPlaying(false);
          return;
        }
        reportError();
      };
      try {
        const attempt = audio.play();
        attempt?.catch(handleRejection);
      } catch (error) {
        if (playbackAttemptRef.current === attemptId) {
          handleRejection(error);
        }
      }
    },
    [reportError],
  );

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (isPlaying) {
      const wasReverse = reverseActiveRef.current;
      playbackAttemptRef.current += 1;
      clearFragmentPlayback();
      audio.pause();
      if (wasReverse) {
        try {
          audio.currentTime = 0;
        } catch {
          // Некоторые браузеры запрещают запись currentTime до загрузки метаданных.
        }
        setCurrentTime(0);
      }
      setIsPlaying(false);
      return;
    }
    // Обычный Play — всегда полнотрек: фрагментный лимит и реверс снимаются.
    clearFragmentPlayback();
    requestPlayback();
  }, [isPlaying, clearFragmentPlayback, requestPlayback]);

  const playFragment = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      stopReversePlayback();
      try {
        audio.currentTime = 0;
      } catch {
        // Некоторые браузеры запрещают запись currentTime до загрузки метаданных.
      }
      setCurrentTime(0);
      // Новый клик отменяет старый лимит и всегда начинает фрагмент с нуля.
      fragmentLimitRef.current = seconds;
      setActiveFragment(seconds);
      setFragmentKind("forward");
      setPreparingFragment(null);
      requestPlayback();
    },
    [requestPlayback, stopReversePlayback],
  );

  const playReverseFragment = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      stopReversePlayback();
      const attempt = reverseAttemptRef.current;
      playbackAttemptRef.current += 1;
      pauseOtherPlayers(audio);

      // Останавливаем прямой звук, не давая его событию pause сбросить
      // только что выбранный обратный фрагмент.
      reverseActiveRef.current = true;
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Некоторые браузеры запрещают запись currentTime до загрузки метаданных.
      }
      fragmentLimitRef.current = null;
      setIsPlaying(false);
      setCurrentTime(0);
      setHasError(false);
      setActiveFragment(seconds);
      setFragmentKind("reverse");
      setPreparingFragment(seconds);

      const context = getAudioContext();
      if (!context) {
        reportError();
        return;
      }
      try {
        void context.resume().catch(() => undefined);
      } catch {
        // Возобновление может быть недоступно до первого жеста/загрузки.
      }

      const srcForDecode = src;
      const run = async () => {
        let decoded = decodedAudioRef.current;
        if (!decoded || decoded.src !== srcForDecode) {
          const response = await fetch(srcForDecode);
          if (!response.ok) {
            throw new Error(`Не удалось загрузить аудио: HTTP ${response.status}`);
          }
          const data = await response.arrayBuffer();
          const buffer = await context.decodeAudioData(data);
          if (reverseAttemptRef.current !== attempt) {
            return;
          }
          decoded = { src: srcForDecode, buffer };
          decodedAudioRef.current = decoded;
        }
        if (reverseAttemptRef.current !== attempt) {
          return;
        }
        const reversed = createReversedFragmentBuffer(context, decoded.buffer, seconds);
        if (reverseAttemptRef.current !== attempt) {
          return;
        }
        if (context.state === "suspended") {
          await context.resume();
          if (reverseAttemptRef.current !== attempt) {
            return;
          }
        }

        const source = context.createBufferSource();
        source.buffer = reversed;
        source.connect(context.destination);
        const startedAt = performance.now();
        const playback: ReversePlayback = {
          attempt,
          source,
          frameId: 0,
          duration: reversed.duration,
          startedAt,
        };
        source.onended = () => finishReversePlayback(attempt);
        reversePlaybackRef.current = playback;

        setDuration(
          Number.isFinite(decoded.buffer.duration) && decoded.buffer.duration > 0
            ? decoded.buffer.duration
            : 0,
        );
        setCurrentTime(reversed.duration);
        setPreparingFragment(null);
        setHasError(false);
        setIsPlaying(true);

        const tick = (timestamp: number) => {
          const active = reversePlaybackRef.current;
          if (!active || active.attempt !== attempt) {
            return;
          }
          const elapsed = Math.max(0, (timestamp - startedAt) / 1000);
          const remaining = Math.max(0, active.duration - elapsed);
          setCurrentTime(remaining);
          if (remaining <= 0) {
            finishReversePlayback(attempt);
            return;
          }
          active.frameId = window.requestAnimationFrame(tick);
        };

        source.start();
        playback.frameId = window.requestAnimationFrame(tick);
      };

      void run().catch(() => {
        if (reverseAttemptRef.current === attempt) {
          reportError();
        }
      });
    },
    [finishReversePlayback, getAudioContext, reportError, src, stopReversePlayback],
  );

  // «Песня раскрыта»: один раз после успешного ответа/раскрытия запускаем
  // обычный полный трек с начала. Начальное значение токена не срабатывает —
  // это защищает от автозапуска при монтировании/перезагрузке страницы.
  useEffect(() => {
    if (normalPlaybackTokenRef.current === normalPlaybackToken) {
      return;
    }
    normalPlaybackTokenRef.current = normalPlaybackToken;
    if (normalPlaybackToken <= 0) {
      return;
    }
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    clearFragmentPlayback();
    setIsPlaying(false);
    try {
      audio.currentTime = 0;
    } catch {
      // Некоторые браузеры запрещают запись currentTime до загрузки метаданных.
    }
    setCurrentTime(0);
    setHasError(false);
    requestPlayback({ ignoreAutoplayBlock: true });
  }, [clearFragmentPlayback, normalPlaybackToken, requestPlayback]);

  useSpaceHotkey(spaceShortcut, togglePlayback);

  function handleLoadedMetadata() {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const nextDuration = audio.duration;
    setDuration(Number.isFinite(nextDuration) && nextDuration > 0 ? nextDuration : 0);
    if (reverseActiveRef.current) {
      return;
    }
    const nextTime = audio.currentTime;
    setCurrentTime(Number.isFinite(nextTime) && nextTime > 0 ? nextTime : 0);
  }

  function handleTimeUpdate() {
    const audio = audioRef.current;
    if (!audio || reverseActiveRef.current) {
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
    // Событие pause от HTMLAudio при переключении на обратный фрагмент не
    // должно сбрасывать только что выбранный обратный звук.
    if (reverseActiveRef.current) {
      return;
    }
    clearFragmentPlayback();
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
    clearFragmentPlayback();
    setCurrentTime(0);
    setIsPlaying(false);
  }

  function handleSeek(event: ChangeEvent<HTMLInputElement>) {
    const audio = audioRef.current;
    const nextTime = Number(event.currentTarget.value);
    if (!audio || !Number.isFinite(nextTime)) {
      return;
    }
    const wasReversePlaying = reversePlaybackRef.current !== null;
    // Ручная перемотка — управление полным треком: снимаем фрагментный лимит
    // и обратный фрагмент.
    clearFragmentPlayback();
    try {
      audio.currentTime = nextTime;
    } catch {
      // Перемотка может быть недоступна до загрузки метаданных — время всё равно покажем.
    }
    setCurrentTime(nextTime);
    if (wasReversePlaying) {
      // Обратный звук был активен — продолжаем обычное воспроизведение с
      // выбранной позиции, как и при ручной перемотке прямого фрагмента.
      requestPlayback();
    }
  }

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrentTime =
    safeDuration > 0 ? Math.min(Math.max(currentTime, 0), safeDuration) : 0;
  const progress = safeDuration > 0 ? (safeCurrentTime / safeDuration) * 100 : 0;
  const seekStyle = { "--seek-progress": `${progress}%` } as CSSProperties;
  const rootClassName = className ? `music-player ${className}` : "music-player";
  const fragments = (fragmentDurations ?? []).map((fragment) =>
    typeof fragment === "number"
      ? { seconds: fragment, reverse: reverseFragments }
      : { seconds: fragment.seconds, reverse: fragment.reverse ?? false },
  );
  const isReverseFragmentActive = fragmentKind === "reverse";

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
            {fragments.map(({ seconds, reverse }) => {
              const isActive =
                activeFragment === seconds &&
                (fragmentKind === "reverse") === reverse;
              const label = reverse
                ? `Воспроизвести фрагмент ${seconds}с наоборот из „${title}“`
                : `Воспроизвести фрагмент ${seconds}с из „${title}“`;
              return (
                <button
                  key={`${seconds}-${reverse ? "reverse" : "forward"}`}
                  type="button"
                  className="music-player__fragment"
                  aria-pressed={isActive}
                  aria-label={label}
                  onClick={() =>
                    reverse
                      ? playReverseFragment(seconds)
                      : playFragment(seconds)
                  }
                >
                  {seconds}с{reverse ? " наоборот" : ""}
                </button>
              );
            })}
          </div>
          <span
            className="music-player__fragment-status"
            aria-live="polite"
            aria-atomic="true"
          >
            {preparingFragment !== null
              ? `Готовим фрагмент ${preparingFragment}с наоборот…`
              : activeFragment !== null
                ? isReverseFragmentActive
                  ? `Играет фрагмент ${activeFragment}с наоборот`
                  : `Играет фрагмент ${activeFragment}с`
                : ""}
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
