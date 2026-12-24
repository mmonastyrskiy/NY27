"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { HotkeyHint } from "@/components/hotkey-hint";
import { KaraokeIcon, MusicNoteIcon, PlayIcon } from "@/components/icons";
import { VideoPlayer } from "@/components/video-player";
import { mediaUrl, type MediaItem } from "@/lib/api";
import { karaokeDisplayTitle } from "@/lib/karaoke";

interface KaraokeGalleryProps {
  items: MediaItem[];
}

/**
 * Список караоке-роликов и один встроенный плеер. Выбор ролика не запускает
 * его автоматически: воспроизведение начинается только по нажатию Play.
 */
export function KaraokeGallery({ items }: KaraokeGalleryProps) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const playerShellRef = useRef<HTMLDivElement>(null);
  const selectedTrackButtonRef = useRef<HTMLButtonElement>(null);
  const previousSelectedId = useRef<number | null>(null);
  const selected =
    selectedId === null ? null : (items.find((item) => item.id === selectedId) ?? null);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === playerShellRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    handleFullscreenChange();
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!selected || previousSelectedId.current === selected.id) {
      return;
    }
    previousSelectedId.current = selected.id;

    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 899px)").matches
    ) {
      const stage = playerShellRef.current;
      if (stage && typeof stage.scrollIntoView === "function") {
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        stage.scrollIntoView({
          behavior: reducedMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    }
  }, [selected]);

  const toggleFullscreen = useCallback(async () => {
    const stage = playerShellRef.current;
    if (!stage) {
      return;
    }
    try {
      if (document.fullscreenElement === stage) {
        if (typeof document.exitFullscreen === "function") {
          await document.exitFullscreen();
        }
      } else if (typeof stage.requestFullscreen === "function") {
        await stage.requestFullscreen();
      }
    } catch {
      // Браузер может запретить полноэкранный режим — плеер останется на странице.
    }
  }, []);

  function selectVideo(item: MediaItem) {
    setSelectedId((current) => (current === item.id ? current : item.id));
  }

  return (
    <section className="karaoke-layout" aria-label="Караоке">
      <div className="karaoke-panel">
        <div className="karaoke-panel__heading">
          <h2 id="karaoke-list-title" className="karaoke-panel__title">
            Выберите песню
          </h2>
          <span className="section-count">Видео: {items.length}</span>
        </div>

        <ul className="karaoke-list" aria-labelledby="karaoke-list-title">
          {items.map((item) => {
            const title = karaokeDisplayTitle(item);
            const isSelected = selected?.id === item.id;

            return (
              <li key={item.id}>
                <button
                  ref={isSelected ? selectedTrackButtonRef : undefined}
                  type="button"
                  className={`karaoke-track${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  aria-label={`Выбрать видео «${title}»`}
                  onClick={() => selectVideo(item)}
                >
                  <span className="karaoke-track__mark" aria-hidden="true">
                    {isSelected ? (
                      <PlayIcon width={16} height={16} />
                    ) : (
                      <MusicNoteIcon width={17} height={17} />
                    )}
                  </span>
                  <span className="karaoke-track__title">{title}</span>
                  {isSelected ? (
                    <span className="karaoke-track__state">Выбрано</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div ref={playerShellRef} className="karaoke-stage">
        {selected ? (
          <>
            <div className="karaoke-stage__heading" aria-live="polite">
              <p className="karaoke-stage__eyebrow">Сейчас выбрано</p>
              <h2 className="karaoke-stage__title">{karaokeDisplayTitle(selected)}</h2>
              <HotkeyHint className="karaoke-stage__hotkey">
                воспроизвести / пауза
              </HotkeyHint>
            </div>
            <VideoPlayer
              key={selected.id}
              src={mediaUrl(selected)}
              title={karaokeDisplayTitle(selected)}
              autoPlay={false}
              isFullscreen={isFullscreen}
              spaceShortcut
              autoFocusPlayButton
              isSpaceShortcutTarget={(target) => {
                const button = target.closest("button");
                return button !== null && button === selectedTrackButtonRef.current;
              }}
              onToggleFullscreen={() => {
                void toggleFullscreen();
              }}
            />
          </>
        ) : (
          <div className="karaoke-placeholder">
            <span className="karaoke-placeholder__icon" aria-hidden="true">
              <KaraokeIcon width={30} height={30} />
            </span>
            <h2>Выберите видео</h2>
            <p>Нажмите на песню в списке, а затем — на Play в появившемся плеере.</p>
          </div>
        )}
      </div>
    </section>
  );
}
