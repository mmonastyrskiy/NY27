"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchSnowGlobeMusic, mediaUrl, type MediaItem } from "@/lib/api";

/** Обычная тихая громкость фонового трека. */
export const MUSIC_VOLUME = 0.08;
/** Громкость, до которой музыка затухает на время событийных анимаций. */
export const MUSIC_DUCKED_VOLUME = 0.012;
export const MUSIC_FADE_DOWN_MS = 400;
export const MUSIC_FADE_UP_MS = 800;
export const MUSIC_STOP_FADE_MS = 250;

export type SnowGlobeMusicStatus =
  | "loading"
  | "empty"
  | "starting"
  | "playing"
  | "blocked"
  | "paused"
  | "stopped"
  | "error";

export interface SnowGlobeMusicControlProps {
  /** Идёт ли сейчас событийная анимация хода (shake/reveal-pop/конфетти). */
  ducked: boolean;
}

function errorName(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    typeof (error as { name?: unknown }).name === "string"
  ) {
    return (error as { name: string }).name;
  }
  return undefined;
}

function isDocumentHidden(): boolean {
  return document.visibilityState === "hidden";
}

/**
 * Фоновая музыка снежного шара.
 *
 * Компонент живёт только внутри страницы `/snow-globe`. Один `<audio>` на
 * страницу; треки из `backend/music/snow-globe` играют по очереди и
 * зацикливаются. При скрытии вкладки звук ставится на паузу. Явная остановка
 * не запоминается: новый вход на страницу снова пробует автозапуск.
 */
export function SnowGlobeMusicControl({ ducked }: SnowGlobeMusicControlProps) {
  const [tracks, setTracks] = useState<MediaItem[] | null>(null);
  const [trackIndex, setTrackIndex] = useState(0);
  const [status, setStatus] = useState<SnowGlobeMusicStatus>("loading");

  const rootRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const tracksRef = useRef<MediaItem[] | null>(null);
  const trackIndexRef = useRef(0);
  const statusRef = useRef<SnowGlobeMusicStatus>("loading");
  const desiredRef = useRef(true);
  const failedRef = useRef<Set<string>>(new Set());
  const attemptSeqRef = useRef(0);
  const loadSeqRef = useRef(0);
  const fadeFrameRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const volumeInitializedRef = useRef(false);
  const duckedRef = useRef(ducked);
  duckedRef.current = ducked;

  const updateStatus = useCallback((next: SnowGlobeMusicStatus): void => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const cancelFade = useCallback((): void => {
    if (fadeFrameRef.current !== null) {
      window.cancelAnimationFrame(fadeFrameRef.current);
      fadeFrameRef.current = null;
    }
  }, []);

  const fadeTo = useCallback(
    (target: number, durationMs: number, onDone?: () => void): void => {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      cancelFade();
      const nextVolume = Math.min(1, Math.max(0, target));
      const fromVolume = audio.volume;
      if (durationMs <= 0 || Math.abs(fromVolume - nextVolume) < 0.0001) {
        audio.volume = nextVolume;
        onDone?.();
        return;
      }

      let startedAt: number | null = null;
      const step = (now: number): void => {
        if (startedAt === null) {
          startedAt = now;
        }
        const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
        const eased = progress * progress * (3 - 2 * progress);
        audio.volume = fromVolume + (nextVolume - fromVolume) * eased;
        if (progress < 1) {
          fadeFrameRef.current = window.requestAnimationFrame(step);
        } else {
          fadeFrameRef.current = null;
          audio.volume = nextVolume;
          onDone?.();
        }
      };
      fadeFrameRef.current = window.requestAnimationFrame(step);
    },
    [cancelFade],
  );

  const loadTracks = useCallback(async (): Promise<void> => {
    if (!mountedRef.current) {
      return;
    }
    attemptSeqRef.current += 1;
    const loadRequest = (loadSeqRef.current += 1);
    desiredRef.current = true;
    updateStatus("loading");
    try {
      const loaded = await fetchSnowGlobeMusic();
      if (!mountedRef.current || loadRequest !== loadSeqRef.current) {
        return;
      }
      tracksRef.current = loaded;
      failedRef.current.clear();
      setTracks(loaded);
      if (loaded.length === 0) {
        updateStatus("empty");
        return;
      }
      trackIndexRef.current = 0;
      setTrackIndex(0);
      updateStatus("starting");
    } catch {
      if (mountedRef.current && loadRequest === loadSeqRef.current) {
        updateStatus("error");
      }
    }
  }, [updateStatus]);

  const failCurrentTrack = useCallback(
    (failedIndex: number): void => {
      if (!mountedRef.current) {
        return;
      }
      const list = tracksRef.current;
      if (!list || list.length === 0) {
        return;
      }
      const failed = list[failedIndex];
      if (!failed || failedRef.current.has(failed.filename)) {
        return;
      }
      failedRef.current.add(failed.filename);
      if (failedRef.current.size >= list.length) {
        audioRef.current?.pause();
        updateStatus("error");
        return;
      }

      let next = (failedIndex + 1) % list.length;
      while (failedRef.current.has(list[next].filename)) {
        next = (next + 1) % list.length;
      }
      trackIndexRef.current = next;
      setTrackIndex(next);
      updateStatus("starting");
    },
    [updateStatus],
  );

  const playCurrent = useCallback(async (): Promise<void> => {
    const audio = audioRef.current;
    const list = tracksRef.current;
    if (!audio || !list || list.length === 0 || !desiredRef.current) {
      return;
    }
    if (isDocumentHidden()) {
      updateStatus("paused");
      return;
    }

    const attempt = (attemptSeqRef.current += 1);
    const attemptedIndex = trackIndexRef.current;
    if (statusRef.current !== "playing") {
      updateStatus("starting");
    }

    try {
      await audio.play();
    } catch (error: unknown) {
      if (attempt !== attemptSeqRef.current || attemptedIndex !== trackIndexRef.current) {
        return;
      }
      if (errorName(error) === "NotAllowedError") {
        updateStatus("blocked");
        return;
      }
      if (errorName(error) === "AbortError") {
        return;
      }
      failCurrentTrack(attemptedIndex);
      return;
    }

    if (
      attempt !== attemptSeqRef.current ||
      attemptedIndex !== trackIndexRef.current ||
      !desiredRef.current
    ) {
      return;
    }
    if (isDocumentHidden()) {
      audio.pause();
      updateStatus("paused");
      return;
    }
    updateStatus("playing");
    fadeTo(
      duckedRef.current ? MUSIC_DUCKED_VOLUME : MUSIC_VOLUME,
      duckedRef.current ? MUSIC_FADE_DOWN_MS : MUSIC_FADE_UP_MS,
    );
  }, [failCurrentTrack, fadeTo, updateStatus]);

  useEffect(() => {
    const audio = audioRef.current;
    mountedRef.current = true;
    void loadTracks();
    return () => {
      mountedRef.current = false;
      attemptSeqRef.current += 1;
      loadSeqRef.current += 1;
      cancelFade();
      audio?.pause();
    };
  }, [cancelFade, loadTracks]);

  const currentTrack = tracks?.[trackIndex] ?? null;
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) {
      return;
    }
    audio.src = mediaUrl(currentTrack);
    if (!volumeInitializedRef.current) {
      audio.volume = duckedRef.current ? MUSIC_DUCKED_VOLUME : MUSIC_VOLUME;
      volumeInitializedRef.current = true;
    }
    if (desiredRef.current) {
      void playCurrent();
    }
  }, [currentTrack, playCurrent]);

  useEffect(() => {
    if (status !== "blocked" || !desiredRef.current) {
      return;
    }
    const unlockOnGesture = (event: Event): void => {
      if (statusRef.current !== "blocked" || !desiredRef.current) {
        return;
      }
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) {
        return;
      }
      void playCurrent();
    };
    document.addEventListener("pointerdown", unlockOnGesture);
    document.addEventListener("keydown", unlockOnGesture);
    return () => {
      document.removeEventListener("pointerdown", unlockOnGesture);
      document.removeEventListener("keydown", unlockOnGesture);
    };
  }, [playCurrent, status]);

  useEffect(() => {
    const syncWithVisibility = (): void => {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      if (document.visibilityState === "hidden") {
        if (statusRef.current === "playing" || statusRef.current === "starting") {
          audio.pause();
          updateStatus("paused");
        }
        return;
      }
      if (statusRef.current === "paused" && desiredRef.current) {
        void playCurrent();
      }
    };
    document.addEventListener("visibilitychange", syncWithVisibility);
    return () => document.removeEventListener("visibilitychange", syncWithVisibility);
  }, [playCurrent, updateStatus]);

  const handleEnded = useCallback((): void => {
    const list = tracksRef.current;
    const audio = audioRef.current;
    if (!audio || !list || list.length === 0 || !desiredRef.current) {
      return;
    }
    const next = (trackIndexRef.current + 1) % list.length;
    if (next === trackIndexRef.current) {
      audio.currentTime = 0;
      void playCurrent();
      return;
    }
    trackIndexRef.current = next;
    setTrackIndex(next);
  }, [playCurrent]);

  const handleError = useCallback((): void => {
    if (!mountedRef.current || !desiredRef.current) {
      return;
    }
    failCurrentTrack(trackIndexRef.current);
  }, [failCurrentTrack]);

  const handleToggle = useCallback((): void => {
    const current = statusRef.current;
    if (current === "playing" || current === "starting" || current === "paused") {
      desiredRef.current = false;
      attemptSeqRef.current += 1;
      updateStatus("stopped");
      fadeTo(0, MUSIC_STOP_FADE_MS, () => {
        if (!desiredRef.current) {
          audioRef.current?.pause();
        }
      });
      return;
    }
    if (current === "error") {
      void loadTracks();
      return;
    }
    if (current === "blocked" || current === "stopped") {
      desiredRef.current = true;
      void playCurrent();
    }
  }, [fadeTo, loadTracks, playCurrent, updateStatus]);

  useEffect(() => {
    if (statusRef.current !== "playing") {
      return;
    }
    fadeTo(
      ducked ? MUSIC_DUCKED_VOLUME : MUSIC_VOLUME,
      ducked ? MUSIC_FADE_DOWN_MS : MUSIC_FADE_UP_MS,
    );
  }, [ducked, fadeTo]);

  const isActive = status === "playing" || status === "starting" || status === "paused";
  const isDisabled = status === "loading" || status === "empty";
  let buttonLabel = "Включить фоновую музыку";
  let statusText = "Фоновая музыка остановлена.";

  if (status === "loading") {
    buttonLabel = "Загружаем фоновую музыку…";
    statusText = "Загружаем фоновую музыку…";
  } else if (status === "empty") {
    buttonLabel = "Фоновая музыка не подключена";
    statusText = "Фоновая музыка не подключена.";
  } else if (status === "starting") {
    buttonLabel = "Остановить фоновую музыку";
    statusText = "Фоновая музыка включается…";
  } else if (status === "playing") {
    buttonLabel = "Остановить фоновую музыку";
    statusText = "Фоновая музыка играет тихо.";
  } else if (status === "paused") {
    buttonLabel = "Остановить фоновую музыку";
    statusText = "Фоновая музыка на паузе.";
  } else if (status === "blocked") {
    buttonLabel = "Включить фоновую музыку";
    statusText =
      "Браузер не разрешил автозапуск — включите музыку кнопкой или первым действием на странице.";
  } else if (status === "error") {
    buttonLabel = "Повторить загрузку музыки";
    statusText = "Не удалось загрузить фоновую музыку.";
  }

  return (
    <div ref={rootRef} className="sg-music" data-testid="snow-globe-music">
      <button
        type="button"
        className="sg-music__toggle"
        onClick={handleToggle}
        disabled={isDisabled}
        aria-pressed={isActive}
      >
        <span className="sg-music__icon" aria-hidden="true">
          ♪
        </span>
        {buttonLabel}
      </button>
      <p className="sg-music__status" role="status" aria-live="polite">
        {statusText}
      </p>
      <audio
        ref={audioRef}
        data-testid="snow-globe-music-audio"
        preload="auto"
        aria-hidden="true"
        onEnded={handleEnded}
        onError={handleError}
      />
    </div>
  );
}
