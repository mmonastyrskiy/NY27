"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";

import { SnowGlobeCanvas } from "@/components/snow-globe-canvas";
import { SnowGlobePrizeDialog } from "@/components/snow-globe-prize-dialog";
import {
  drawSnowGlobePrize,
  fetchSnowGlobeState,
  type SnowGlobeDrawResult,
  type SnowGlobePrizeSnapshot,
  type SnowGlobeState,
} from "@/lib/api";
import {
  disposeSnowGlobeSound,
  playReveal,
  playShake,
  stopSnowGlobeSound,
} from "@/lib/snow-globe-sound";

/** Минимальная длительность встряхивания от начала действия до показа подарка. */
export const SHAKE_TOTAL_MS = 1400;
/** Задержка от показа подарка в шаре до открытия модального окна. */
export const REVEAL_DIALOG_DELAY_MS = 650;
const CONFETTI_DURATION_MS = 1400;
const CONFETTI_COUNT = 26;
const SWIPE_THRESHOLD_PX = 24;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const CONFETTI_COLORS = ["#f3cd85", "#7be3d4", "#f6a5b8", "#8bb7ff", "#ffffff"];

type Phase = "idle" | "shaking" | "revealing" | "dialog";

interface ConfettiPiece {
  id: number;
  left: number;
  delay: number;
  duration: number;
  color: string;
  rotation: number;
}

interface ConfettiScene {
  key: number;
  pieces: ConfettiPiece[];
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.trim()
  ) {
    return (error as { message: string }).message;
  }
  return "Не удалось выполнить запрос. Попробуйте ещё раз.";
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return undefined;
}

function createConfettiPieces(): ConfettiPiece[] {
  return Array.from({ length: CONFETTI_COUNT }, (_, index) => ({
    id: index,
    left: Math.round(Math.random() * 96),
    delay: Number((Math.random() * 0.18).toFixed(2)),
    duration: Number((0.9 + Math.random() * 0.45).toFixed(2)),
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    rotation: Math.round(Math.random() * 360),
  }));
}

/** Обновить остатки/статус/источник по успешному ответу draw. */
function applyDrawResult(current: SnowGlobeState, result: SnowGlobeDrawResult): SnowGlobeState {
  return {
    ...current,
    requested_source: result.requested_source,
    source: result.source,
    fallback_to_mock: result.fallback_to_mock,
    status: result.status,
    prizes: current.prizes.map((prize) =>
      prize.id === result.prize.id
        ? { ...prize, quantity_remaining: Math.max(0, prize.quantity_remaining - 1) }
        : prize,
    ),
  };
}

/**
 * Лотерея «Новогодний снежный шар».
 *
 * Состояние загружается с сервера; ход отправляется ровно один раз, повторные
 * действия блокируются. При ошибке автоматического повтора draw нет: клиент
 * перезапрашивает GET и сравнивает `draws_count` с числом до запроса.
 */
export function SnowGlobeLottery() {
  const [globeState, setGlobeState] = useState<SnowGlobeState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [drawError, setDrawError] = useState<string | null>(null);
  const [shownPrize, setShownPrize] = useState<SnowGlobePrizeSnapshot | null>(null);
  const [dialogPrize, setDialogPrize] = useState<SnowGlobePrizeSnapshot | null>(null);
  const [confetti, setConfetti] = useState<ConfettiScene | null>(null);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const timersRef = useRef<Set<number>>(new Set());
  const mainButtonRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const confettiKeyRef = useRef(0);

  const schedule = useCallback((callback: () => void, delay: number): void => {
    if (typeof window === "undefined") {
      return;
    }
    const timerId = window.setTimeout(
      () => {
        timersRef.current.delete(timerId);
        if (mountedRef.current) {
          callback();
        }
      },
      Math.max(0, delay),
    );
    timersRef.current.add(timerId);
  }, []);

  const loadState = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSnowGlobeState();
      if (!mountedRef.current) {
        return;
      }
      setGlobeState(data);
      setShownPrize(data.last_draw?.prize ?? null);
      setDialogPrize(null);
      setPhase("idle");
      setDrawError(null);
      inFlightRef.current = false;
    } catch (error: unknown) {
      if (!mountedRef.current) {
        return;
      }
      setLoadError(errorMessage(error));
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const activeTimers = timersRef.current;
    void loadState();
    return () => {
      mountedRef.current = false;
      for (const timerId of activeTimers) {
        window.clearTimeout(timerId);
      }
      activeTimers.clear();
      try {
        disposeSnowGlobeSound?.();
      } catch {
        // Звук не должен мешать размонтированию.
      }
    };
  }, [loadState]);

  // Фон модального окна делаем inert: фокус и клики по нему недоступны.
  useEffect(() => {
    const element = contentRef.current;
    if (!element) {
      return;
    }
    if (dialogPrize) {
      element.setAttribute("inert", "");
    } else {
      element.removeAttribute("inert");
    }
  }, [dialogPrize]);

  // Возврат фокуса на элемент, который открыл окно (после снятия inert).
  useEffect(() => {
    if (!dialogPrize && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      const target = openerRef.current ?? mainButtonRef.current;
      target?.focus();
    }
  }, [dialogPrize]);

  const showConfetti = useCallback(() => {
    confettiKeyRef.current += 1;
    setConfetti({ key: confettiKeyRef.current, pieces: createConfettiPieces() });
    schedule(() => setConfetti(null), CONFETTI_DURATION_MS);
  }, [schedule]);

  const revealPrize = useCallback(
    (
      prize: SnowGlobePrizeSnapshot,
      number: number,
      drawnAt: string,
      waitMs: number,
      reducedMotion: boolean,
    ) => {
      const show = () => {
        if (!mountedRef.current) {
          return;
        }
        setShownPrize(prize);
        setGlobeState((current) =>
          current
            ? {
                ...current,
                draws_count: number,
                last_draw: { number, prize, drawn_at: drawnAt },
              }
            : current,
        );
        setPhase("revealing");
        try {
          playReveal();
        } catch {
          // Отсутствие Web Audio не должно ломать показ приза.
        }
        if (!reducedMotion) {
          showConfetti();
        }
        const openDialog = () => {
          if (!mountedRef.current) {
            return;
          }
          setDialogPrize(prize);
          setPhase("dialog");
        };
        if (reducedMotion) {
          openDialog();
        } else {
          schedule(openDialog, REVEAL_DIALOG_DELAY_MS);
        }
      };

      if (waitMs <= 0) {
        show();
      } else {
        schedule(show, waitMs);
      }
    },
    [schedule, showConfetti],
  );

  const handleCloseDialog = useCallback(() => {
    restoreFocusRef.current = true;
    setDialogPrize(null);
    setPhase("idle");
    inFlightRef.current = false;
  }, []);

  const handleShake = useCallback(() => {
    if (inFlightRef.current) {
      return;
    }
    if (
      loading ||
      phase !== "idle" ||
      dialogPrize !== null ||
      !globeState ||
      globeState.status !== "open"
    ) {
      return;
    }

    inFlightRef.current = true;
    const startedAt = Date.now();
    const reducedMotion = prefersReducedMotion();
    const beforeCount = globeState.draws_count;
    openerRef.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : mainButtonRef.current;

    setDrawError(null);
    setShownPrize(null);
    setPhase("shaking");
    if (!reducedMotion) {
      try {
        playShake();
      } catch {
        // Звук опционален.
      }
    }

    void (async () => {
      try {
        const result = await drawSnowGlobePrize();
        if (!mountedRef.current) {
          return;
        }
        setGlobeState((current) => (current ? applyDrawResult(current, result) : current));
        const waitMs = reducedMotion
          ? 0
          : Math.max(0, SHAKE_TOTAL_MS - (Date.now() - startedAt));
        revealPrize(
          result.prize,
          result.number,
          result.drawn_at,
          waitMs,
          reducedMotion,
        );
      } catch (error: unknown) {
        if (!mountedRef.current) {
          return;
        }
        try {
          stopSnowGlobeSound?.();
        } catch {
          // Звук не должен мешать обработке ошибки.
        }

        let reconciled: SnowGlobeState | null = null;
        try {
          reconciled = await fetchSnowGlobeState();
        } catch {
          reconciled = null;
        }
        if (!mountedRef.current) {
          return;
        }

        const code = errorCode(error);

        if (reconciled) {
          let effective = reconciled;
          if (code === "snow_globe_sold_out" && effective.status === "open") {
            effective = {
              ...effective,
              status: "sold_out",
              prizes: effective.prizes.map((prize) => ({
                ...prize,
                quantity_remaining: 0,
              })),
            };
          }
          if (code === "snow_globe_not_ready" && effective.status !== "not_ready") {
            effective = { ...effective, status: "not_ready", prizes: [] };
          }
          setGlobeState(effective);

          if (effective.draws_count > beforeCount && effective.last_draw) {
            // Сервер уже записал ход: показываем его без повторного draw.
            setDrawError(null);
            revealPrize(
              effective.last_draw.prize,
              effective.last_draw.number,
              effective.last_draw.drawn_at,
              0,
              prefersReducedMotion(),
            );
            return;
          }

          setShownPrize(effective.last_draw?.prize ?? null);
          setPhase("idle");
          inFlightRef.current = false;
          setDrawError(
            effective.status === "open" ? errorMessage(error) : null,
          );
          return;
        }

        if (code === "snow_globe_sold_out") {
          setGlobeState((current) =>
            current
              ? {
                  ...current,
                  status: "sold_out",
                  prizes: current.prizes.map((prize) => ({
                    ...prize,
                    quantity_remaining: 0,
                  })),
                }
              : current,
          );
          setDrawError(null);
        } else if (code === "snow_globe_not_ready") {
          setGlobeState((current) =>
            current ? { ...current, status: "not_ready", prizes: [] } : current,
          );
          setDrawError(null);
        } else {
          setDrawError(errorMessage(error));
        }
        setPhase("idle");
        inFlightRef.current = false;
      }
    })();
  }, [dialogPrize, globeState, loading, phase, revealPrize]);

  const handleSphereKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.repeat) {
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        handleShake();
      }
    },
    [handleShake],
  );

  const startDrag = useCallback((x: number, y: number) => {
    pointerStartRef.current = { x, y };
  }, []);

  const finishDrag = useCallback(
    (x: number, y: number) => {
      const start = pointerStartRef.current;
      pointerStartRef.current = null;
      if (!start) {
        return;
      }
      const distance = Math.hypot(x - start.x, y - start.y);
      if (Number.isFinite(distance) && distance >= SWIPE_THRESHOLD_PX) {
        handleShake();
      }
    },
    [handleShake],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (typeof event.clientX !== "number" || typeof event.clientY !== "number") {
        return;
      }
      if (event.button !== undefined && event.button !== 0) {
        return;
      }
      startDrag(event.clientX, event.clientY);
    },
    [startDrag],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (typeof event.clientX !== "number" || typeof event.clientY !== "number") {
        return;
      }
      finishDrag(event.clientX, event.clientY);
    },
    [finishDrag],
  );

  const handleMouseDown = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (event.button !== 0) {
        return;
      }
      startDrag(event.clientX, event.clientY);
    },
    [startDrag],
  );

  const handleMouseUp = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      finishDrag(event.clientX, event.clientY);
    },
    [finishDrag],
  );

  const handleTouchStart = useCallback(
    (event: ReactTouchEvent<HTMLButtonElement>) => {
      const touch = event.touches[0];
      if (touch) {
        startDrag(touch.clientX, touch.clientY);
      }
    },
    [startDrag],
  );

  const handleTouchEnd = useCallback(
    (event: ReactTouchEvent<HTMLButtonElement>) => {
      const touch = event.changedTouches[0];
      if (touch) {
        finishDrag(touch.clientX, touch.clientY);
      }
    },
    [finishDrag],
  );

  const handlePointerCancel = useCallback(() => {
    pointerStartRef.current = null;
  }, []);

  const status = globeState?.status ?? null;
  const canActivate = Boolean(
    globeState &&
      globeState.status === "open" &&
      !loading &&
      phase === "idle" &&
      dialogPrize === null,
  );
  const hasDrawn = (globeState?.draws_count ?? 0) > 0;
  const buttonLabel = hasDrawn ? "Встряхнуть ещё раз" : "Встряхнуть шар";
  const isShaking = phase === "shaking";
  const reducedMotionNow = prefersReducedMotion();

  let hintText = "Тапните по шару, проведите по нему или нажмите кнопку";
  if (isShaking) {
    hintText = "Шар крутится…";
  } else if (globeState && (globeState.draws_count > 0 || shownPrize)) {
    hintText = "Подарок уже внутри шара!";
  }

  return (
    <div className="sg-lottery" aria-busy={loading}>
      <div ref={contentRef} className="sg-lottery__content">
        <header className="sg-lottery__header">
          <p className="sg-lottery__eyebrow">Новогодний снежный шар · семейная лотерея</p>
          <h1 className="sg-lottery__title">Встряхни шар — забери подарок</h1>
          <p className="sg-lottery__lead">
            Внутри шара — подарки для всей семьи. Один ход — один приз, пока хватает тиража.
          </p>
        </header>

        {globeState?.fallback_to_mock ? (
          <p className="sg-lottery__fallback" role="status">
            В продовом каталоге нет активных призов — временно включены моковые данные.
            Заполните каталог и обновите страницу.
          </p>
        ) : null}

        {globeState?.source === "mock" ? (
          <p className="sg-lottery__demo">
            Демо-режим: подарки и описания — моковые данные.
          </p>
        ) : null}

        {loadError ? (
          <div className="sg-lottery__load-error" role="alert">
            <p>Не удалось загрузить лотерею: {loadError}</p>
            <button
              type="button"
              className="sg-button sg-button--ghost"
              onClick={() => void loadState()}
            >
              Повторить
            </button>
          </div>
        ) : null}

        {loading && !globeState ? (
          <p className="sg-lottery__loading" role="status">
            Загружаем снежный шар…
          </p>
        ) : null}

        {globeState ? (
          <>
            <div className="sg-lottery__layout">
              <section className="sg-lottery__stage" aria-label="Снежный шар">
                <p className="sg-lottery__hint" aria-live="polite">
                  {hintText}
                </p>

                <button
                  type="button"
                  className={`sg-lottery__globe${
                    isShaking && !reducedMotionNow ? " shaking" : ""
                  }`}
                  onClick={handleShake}
                  onKeyDown={handleSphereKeyDown}
                  onPointerDown={handlePointerDown}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  onMouseDown={handleMouseDown}
                  onMouseUp={handleMouseUp}
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  disabled={!canActivate}
                  aria-disabled={!canActivate}
                  aria-label="Встряхнуть снежный шар"
                >
                  <SnowGlobeCanvas />
                  <span className="sg-lottery__glow" aria-hidden="true" />
                  {shownPrize ? (
                    <span
                      className="sg-lottery__gift"
                      data-testid="snow-globe-gift"
                      aria-hidden="true"
                    >
                      {shownPrize.emoji}
                    </span>
                  ) : null}
                </button>

                <button
                  ref={mainButtonRef}
                  type="button"
                  className="sg-button sg-button--gold sg-lottery__shake-button"
                  onClick={handleShake}
                  disabled={!canActivate}
                >
                  {buttonLabel}
                </button>

                {status === "sold_out" ? (
                  <p className="sg-lottery__sold-out" role="status">
                    Все призы разыграны
                  </p>
                ) : null}

                {status === "not_ready" ? (
                  <div className="sg-lottery__not-ready" role="status">
                    <p>Лотерея временно недоступна</p>
                    <p>Активных призов в каталоге пока нет. Попробуйте обновить позже.</p>
                    <button
                      type="button"
                      className="sg-button sg-button--ghost"
                      onClick={() => void loadState()}
                    >
                      Повторить
                    </button>
                  </div>
                ) : null}

                {drawError ? (
                  <div className="sg-lottery__draw-error" role="alert">
                    <p>Не удалось встряхнуть шар: {drawError}</p>
                    <button
                      type="button"
                      className="sg-button sg-button--ghost"
                      onClick={handleShake}
                      disabled={!canActivate}
                    >
                      Повторить
                    </button>
                  </div>
                ) : null}

                {!reducedMotionNow && confetti ? (
                  <div
                    className="sg-lottery__confetti"
                    data-testid="snow-globe-confetti"
                    aria-hidden="true"
                    key={confetti.key}
                  >
                    {confetti.pieces.map((piece) => (
                      <span
                        key={piece.id}
                        className="sg-lottery__confetti-piece"
                        style={
                          {
                            left: `${piece.left}%`,
                            backgroundColor: piece.color,
                            animationDelay: `${piece.delay}s`,
                            animationDuration: `${piece.duration}s`,
                            transform: `rotate(${piece.rotation}deg)`,
                          } satisfies CSSProperties
                        }
                      />
                    ))}
                  </div>
                ) : null}
              </section>

              <section
                className="sg-lottery__catalog"
                aria-labelledby="sg-lottery-catalog-title"
              >
                <h2 id="sg-lottery-catalog-title" className="sg-lottery__section-title">
                  Что можно найти в шаре
                </h2>

                {globeState.prizes.length > 0 ? (
                  <ul className="sg-lottery__prizes">
                    {globeState.prizes.map((prize) => (
                      <li key={prize.id} className="sg-lottery__prize">
                        <span className="sg-lottery__prize-emoji" aria-hidden="true">
                          {prize.emoji}
                        </span>
                        <span className="sg-lottery__prize-info">
                          <span className="sg-lottery__prize-title">{prize.title}</span>
                          <span
                            className={`sg-lottery__remaining${
                              prize.quantity_remaining === 0 ? " is-empty" : ""
                            }`}
                          >
                            {prize.quantity_remaining > 0
                              ? `Осталось: ${prize.quantity_remaining}`
                              : "Закончился"}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            </div>

            {globeState.last_draw ? (
              <section className="sg-lottery__last" aria-labelledby="sg-lottery-last-title">
                <h2 id="sg-lottery-last-title" className="sg-lottery__section-title">
                  Последний ход
                </h2>
                <p className="sg-lottery__last-number">
                  Ход № {globeState.last_draw.number}
                </p>
                <p className="sg-lottery__last-prize">
                  <span aria-hidden="true">{globeState.last_draw.prize.emoji}</span>{" "}
                  {globeState.last_draw.prize.title}
                </p>
                <p className="sg-lottery__last-description">
                  {globeState.last_draw.prize.description}
                </p>
              </section>
            ) : null}
          </>
        ) : null}
      </div>

      {dialogPrize ? (
        <SnowGlobePrizeDialog prize={dialogPrize} onClose={handleCloseDialog} />
      ) : null}
    </div>
  );
}
