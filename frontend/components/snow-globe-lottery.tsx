"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";

import { SnowGlobeCanvas } from "@/components/snow-globe-canvas";
import { SnowGlobeMusicControl } from "@/components/snow-globe-music";
import { SnowGlobePrizeDialog } from "@/components/snow-globe-prize-dialog";
import {
  fetchSnowGlobeState,
  revealSnowGlobePrize,
  startSnowGlobeTurn,
  type SnowGlobeHistoryEntry,
  type SnowGlobePrizeSnapshot,
  type SnowGlobeRevealResult,
  type SnowGlobeState,
  type SnowGlobeTurnResult,
} from "@/lib/api";
import {
  SHAKE_DURATION_MS,
  disposeSnowGlobeSound,
  playReveal,
  playShake,
  stopSnowGlobeSound,
} from "@/lib/snow-globe-sound";

/** Минимальная длительность встряхивания от начала действия до показа результата. */
export const SHAKE_TOTAL_MS = 3200;
/** Задержка от показа подарка в шаре до открытия модального окна. */
export const REVEAL_DIALOG_DELAY_MS = 1200;
export const CONFETTI_DURATION_MS = 2200;
/** Длительность CSS-появления номера/приза (`sg-reveal-pop`). */
export const REVEAL_POP_MS = 700;
const CONFETTI_COUNT = 26;
const SWIPE_THRESHOLD_PX = 24;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const CONFETTI_COLORS = ["#f3cd85", "#7be3d4", "#f6a5b8", "#8bb7ff", "#ffffff"];
const SPACE_KEYS = new Set([" ", "Spacebar"]);
const GLOBE_STYLE = {
  "--sg-shake-duration": `${SHAKE_DURATION_MS}ms`,
  "--sg-reveal-pop-duration": `${REVEAL_POP_MS}ms`,
} as CSSProperties;

type Phase = "idle" | "shaking" | "revealing" | "dialog";
type Action = "number" | "prize";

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

interface DialogResult {
  number: number;
  prize: SnowGlobePrizeSnapshot;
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

function createConfettiPieces(): ConfettiPiece[] {
  return Array.from({ length: CONFETTI_COUNT }, (_, index) => ({
    id: index,
    left: Math.round(Math.random() * 96),
    delay: Number((Math.random() * 0.18).toFixed(2)),
    duration: Number((1.5 + Math.random() * 0.55).toFixed(2)),
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    rotation: Math.round(Math.random() * 360),
  }));
}

function applyTurnStarted(current: SnowGlobeState, turn: SnowGlobeTurnResult): SnowGlobeState {
  const alreadyIssued = current.stage === 2;
  const issued = alreadyIssued
    ? current.numbers.issued
    : Math.min(current.numbers.n, current.numbers.issued + 1);
  return {
    ...current,
    stage: 2,
    pending_turn: {
      id: turn.turn_id,
      number: turn.number,
      opened_at: turn.opened_at,
    },
    numbers: {
      ...current.numbers,
      issued,
      available: current.numbers.n - issued,
    },
  };
}

function applyRevealResult(
  current: SnowGlobeState,
  result: SnowGlobeRevealResult,
): SnowGlobeState {
  const alreadyInHistory = current.history.some((entry) => entry.turn_id === result.turn_id);
  const prizes = current.prizes.map((prize) =>
    !alreadyInHistory && prize.id === result.prize.id
      ? { ...prize, quantity_remaining: Math.max(0, prize.quantity_remaining - 1) }
      : prize,
  );
  const status = prizes.length === 0
    ? "not_ready"
    : prizes.some((prize) => prize.quantity_remaining > 0)
      ? "open"
      : "sold_out";
  return {
    ...current,
    stage: 1,
    pending_turn: null,
    status,
    prizes,
    history: alreadyInHistory
      ? current.history
      : [
          {
            turn_id: result.turn_id,
            number: result.number,
            prize: result.prize,
            drawn_at: result.drawn_at,
          },
          ...current.history,
        ],
  };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable], [role="textbox"], [role="searchbox"], [role="combobox"]',
    ),
  );
}

function isForeignInteractiveTarget(
  target: EventTarget | null,
  mainButton: HTMLButtonElement | null,
  sphereButton: HTMLButtonElement | null,
): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  const control = target.closest(
    'a[href], button, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"]',
  );
  if (!control) {
    return false;
  }
  return control !== mainButton && control !== sphereButton;
}

/**
 * Лотерея «Новогодний снежный шар».
 *
 * Первый этап выдаёт уникальный номер, второй — выбирает приз и завершает ход.
 * Номерной пул, ожидающий ход и история находятся на сервере. Клиент хранит
 * только анимацию текущего перехода и перечитывает GET после успеха/ошибки.
 */
export function SnowGlobeLottery() {
  const [globeState, setGlobeState] = useState<SnowGlobeState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [drawError, setDrawError] = useState<string | null>(null);
  const [visibleNumber, setVisibleNumber] = useState<number | null>(null);
  const [shownPrize, setShownPrize] = useState<SnowGlobePrizeSnapshot | null>(null);
  const [dialogResult, setDialogResult] = useState<DialogResult | null>(null);
  const [hiddenHistoryTurnId, setHiddenHistoryTurnId] = useState<string | null>(null);
  const [confetti, setConfetti] = useState<ConfettiScene | null>(null);
  const [revealAnimating, setRevealAnimating] = useState(false);
  const [snowWhirlActive, setSnowWhirlActive] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const timersRef = useRef<Set<number>>(new Set());
  const mainButtonRef = useRef<HTMLButtonElement>(null);
  const sphereButtonRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const confettiKeyRef = useRef(0);
  const snowWhirlTokenRef = useRef(0);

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

  // Вихрь снежинок усиливаем ровно на длительность CSS-анимации покачивания,
  // а не на всё время ожидания ответа сервера.
  const startSnowWhirl = useCallback((): void => {
    const token = (snowWhirlTokenRef.current += 1);
    setSnowWhirlActive(true);
    schedule(() => {
      if (snowWhirlTokenRef.current === token) {
        setSnowWhirlActive(false);
      }
    }, SHAKE_DURATION_MS);
  }, [schedule]);

  const stopSnowWhirl = useCallback((): void => {
    snowWhirlTokenRef.current += 1;
    setSnowWhirlActive(false);
  }, []);

  const applyLoadedState = useCallback((data: SnowGlobeState): void => {
    setGlobeState(data);
    if (data.stage === 2 && data.pending_turn) {
      setVisibleNumber(data.pending_turn.number);
      setShownPrize(null);
    } else {
      setVisibleNumber(null);
      setShownPrize(data.history[0]?.prize ?? null);
    }
    setDialogResult(null);
    setHiddenHistoryTurnId(null);
    setPhase("idle");
    setDrawError(null);
    inFlightRef.current = false;
  }, []);

  const loadState = useCallback(async (): Promise<void> => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSnowGlobeState();
      if (!mountedRef.current) {
        return;
      }
      applyLoadedState(data);
    } catch (error: unknown) {
      if (mountedRef.current) {
        setDrawError(null);
        setLoadError(errorMessage(error));
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [applyLoadedState]);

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
    if (dialogResult) {
      element.setAttribute("inert", "");
    } else {
      element.removeAttribute("inert");
    }
  }, [dialogResult]);

  // Возврат фокуса на элемент, который открыл окно (после снятия inert).
  useEffect(() => {
    if (!dialogResult && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      const target = openerRef.current ?? mainButtonRef.current;
      target?.focus();
    }
  }, [dialogResult]);

  // После появления номера Пробел должен работать сразу, без ручного поиска кнопки.
  useEffect(() => {
    if (
      phase === "idle" &&
      !dialogResult &&
      globeState?.stage === 2 &&
      visibleNumber !== null
    ) {
      mainButtonRef.current?.focus({ preventScroll: true });
    }
  }, [dialogResult, globeState?.stage, phase, visibleNumber]);

  // Если другой клиент успел начать следующий ход, пока был открыт приз,
  // после закрытия окна показываем уже назначенный новый номер.
  useEffect(() => {
    if (
      phase === "idle" &&
      dialogResult === null &&
      globeState?.stage === 2 &&
      globeState.pending_turn &&
      visibleNumber === null
    ) {
      setShownPrize(null);
      setVisibleNumber(globeState.pending_turn.number);
    }
  }, [dialogResult, globeState?.pending_turn, globeState?.stage, phase, visibleNumber]);

  const showConfetti = useCallback(() => {
    confettiKeyRef.current += 1;
    setConfetti({ key: confettiKeyRef.current, pieces: createConfettiPieces() });
    schedule(() => setConfetti(null), CONFETTI_DURATION_MS);
  }, [schedule]);

  const presentPrize = useCallback(
    (prize: SnowGlobePrizeSnapshot, number: number, waitMs: number): void => {
      const reducedMotion = prefersReducedMotion();
      const show = () => {
        if (!mountedRef.current) {
          return;
        }
        setShownPrize(prize);
        setVisibleNumber(null);
        setPhase("revealing");
        if (!reducedMotion) {
          setRevealAnimating(true);
          schedule(() => setRevealAnimating(false), REVEAL_POP_MS);
        }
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
          setDialogResult({ prize, number });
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
    // Новый приз появляется в истории только после закрытия модального окна.
    setHiddenHistoryTurnId(null);
    setDialogResult(null);
    setPhase("idle");
    inFlightRef.current = false;
  }, []);

  const recoverAfterFailure = useCallback(
    async (
      action: Action,
      error: unknown,
      turnId: string | null,
      previous: SnowGlobeState,
    ): Promise<void> => {
      try {
        stopSnowGlobeSound?.();
      } catch {
        // Звук не должен мешать обработке ошибки.
      }
      stopSnowWhirl();

      let reconciled: SnowGlobeState | null = null;
      try {
        reconciled = await fetchSnowGlobeState();
      } catch {
        reconciled = null;
      }
      if (!mountedRef.current) {
        return;
      }

      if (reconciled) {
        setGlobeState(reconciled);

        if (action === "number" && reconciled.stage === 2 && reconciled.pending_turn) {
          setDrawError(null);
          setShownPrize(null);
          setVisibleNumber(reconciled.pending_turn.number);
          setPhase("idle");
          inFlightRef.current = false;
          return;
        }

        const completedEntry = turnId
          ? reconciled.history.find((entry) => entry.turn_id === turnId)
          : undefined;
        if (action === "prize" && completedEntry) {
          setDrawError(null);
          setHiddenHistoryTurnId(completedEntry.turn_id);
          presentPrize(completedEntry.prize, completedEntry.number, 0);
          return;
        }

        if (reconciled.stage === 2 && reconciled.pending_turn) {
          setVisibleNumber(reconciled.pending_turn.number);
          setShownPrize(null);
        } else {
          setVisibleNumber(null);
          setShownPrize(reconciled.history[0]?.prize ?? null);
        }
      } else {
        setGlobeState(previous);
      }

      setPhase("idle");
      inFlightRef.current = false;
      setDrawError(errorMessage(error));
    },
    [presentPrize, stopSnowWhirl],
  );

  const canActivate = Boolean(
    globeState &&
      globeState.status === "open" &&
      !loading &&
      phase === "idle" &&
      dialogResult === null &&
      (globeState.stage === 2
        ? globeState.pending_turn !== null
        : globeState.numbers.available > 0),
  );

  const handleAction = useCallback(() => {
    if (
      inFlightRef.current ||
      !canActivate ||
      !globeState ||
      phase !== "idle" ||
      dialogResult !== null
    ) {
      return;
    }

    inFlightRef.current = true;
    const startedAt = Date.now();
    const reducedMotion = prefersReducedMotion();
    const startedFrom = globeState;
    const action: Action = startedFrom.stage === 2 ? "prize" : "number";
    const pendingTurnId = startedFrom.pending_turn?.id ?? null;
    openerRef.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : mainButtonRef.current;

    setDrawError(null);
    setPhase("shaking");
    if (!reducedMotion) {
      startSnowWhirl();
      try {
        playShake();
      } catch {
        // Звук опционален.
      }
    } else {
      stopSnowWhirl();
    }

    if (action === "number") {
      setShownPrize(null);
      setVisibleNumber(null);
      void (async () => {
        try {
          const turn = await startSnowGlobeTurn();
          if (!mountedRef.current) {
            return;
          }
          const waitMs = reducedMotion
            ? 0
            : Math.max(0, SHAKE_TOTAL_MS - (Date.now() - startedAt));
          const finish = () => {
            if (!mountedRef.current) {
              return;
            }
            setGlobeState((current) => (current ? applyTurnStarted(current, turn) : current));
            setVisibleNumber(turn.number);
            if (!reducedMotion) {
              setRevealAnimating(true);
              schedule(() => setRevealAnimating(false), REVEAL_POP_MS);
            }
            setPhase("idle");
            inFlightRef.current = false;
          };
          if (waitMs <= 0) {
            finish();
          } else {
            schedule(finish, waitMs);
          }
        } catch (error: unknown) {
          if (!mountedRef.current) {
            return;
          }
          await recoverAfterFailure(action, error, pendingTurnId, startedFrom);
        }
      })();
      return;
    }

    if (!pendingTurnId) {
      inFlightRef.current = false;
      setPhase("idle");
      return;
    }

    void (async () => {
      try {
        const result = await revealSnowGlobePrize(pendingTurnId);
        if (!mountedRef.current) {
          return;
        }
        setHiddenHistoryTurnId(result.turn_id);

        let refreshed: SnowGlobeState | null = null;
        try {
          refreshed = await fetchSnowGlobeState();
        } catch {
          refreshed = null;
        }
        if (!mountedRef.current) {
          return;
        }
        setGlobeState((current) =>
          refreshed ?? (current ? applyRevealResult(current, result) : current),
        );

        const waitMs = reducedMotion
          ? 0
          : Math.max(0, SHAKE_TOTAL_MS - (Date.now() - startedAt));
        presentPrize(result.prize, result.number, waitMs);
      } catch (error: unknown) {
        if (!mountedRef.current) {
          return;
        }
        await recoverAfterFailure(action, error, pendingTurnId, startedFrom);
      }
    })();
  }, [
    canActivate,
    dialogResult,
    globeState,
    phase,
    presentPrize,
    recoverAfterFailure,
    schedule,
    startSnowWhirl,
    stopSnowWhirl,
  ]);

  // Пробел — единая горячая клавиша текущего этапа. Слушатель живёт только
  // пока действие доступно; у чужих элементов и полей Пробел не перехватываем.
  useEffect(() => {
    if (!canActivate || dialogResult !== null || phase !== "idle") {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      ) {
        return;
      }
      if (event.code !== "Space" && !SPACE_KEYS.has(event.key)) {
        return;
      }
      if (
        isEditableTarget(event.target) ||
        isEditableTarget(document.activeElement)
      ) {
        return;
      }
      if (
        isForeignInteractiveTarget(
          event.target,
          mainButtonRef.current,
          sphereButtonRef.current,
        ) ||
        isForeignInteractiveTarget(
          document.activeElement,
          mainButtonRef.current,
          sphereButtonRef.current,
        )
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) {
        return;
      }

      event.preventDefault();
      handleAction();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [canActivate, dialogResult, handleAction, phase]);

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
        handleAction();
      }
    },
    [handleAction],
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
  const stage = globeState?.stage ?? 1;
  const hasHistory = (globeState?.history.length ?? 0) > 0;
  const numbersExhausted = Boolean(
    globeState && stage === 1 && status === "open" && globeState.numbers.available <= 0,
  );
  const buttonLabel =
    stage === 2
      ? "Встряхнуть ещё раз — узнать приз"
      : hasHistory
        ? "Встряхнуть ещё раз — узнать номер"
        : "Встряхнуть шар — узнать номер";
  const isShaking = phase === "shaking";
  const reducedMotionNow = prefersReducedMotion();
  const musicDucked =
    !reducedMotionNow &&
    (phase === "shaking" ||
      phase === "revealing" ||
      revealAnimating ||
      confetti !== null);
  const visibleHistory = globeState
    ? globeState.history.filter((entry) => entry.turn_id !== hiddenHistoryTurnId)
    : [];

  let hintText = "Нажмите Пробел, тапните по шару или нажмите кнопку — получите номер.";
  if (status !== "open" || numbersExhausted) {
    hintText = "Сейчас встряхнуть шар нельзя.";
  } else if (isShaking) {
    hintText = stage === 2 ? "Шар крутится… ищем приз" : "Шар крутится… ищем номер";
  } else if (stage === 2 && visibleNumber !== null) {
    hintText = `Ваш номер: ${visibleNumber}. Нажмите Пробел, чтобы узнать приз.`;
  } else if (shownPrize) {
    hintText = "Подарок уже внутри шара!";
  }

  return (
    <div className="sg-lottery" aria-busy={loading}>
      <div ref={contentRef} className="sg-lottery__content">
        <header className="sg-lottery__header">
          <p className="sg-lottery__eyebrow">Новогодний снежный шар · семейная лотерея</p>
          <h1 className="sg-lottery__title">Встряхни шар — пройди два этапа</h1>
          <p className="sg-lottery__lead">
            Сначала шар выдаёт ваш номер, затем следующим встряхиванием — приз. Каждый номер
            выпадает только один раз до перезапуска лотереи.
          </p>
        </header>

        <SnowGlobeMusicControl ducked={musicDucked} />

        {globeState?.fallback_to_mock ? (
          <p className="sg-lottery__fallback" role="status">
            В продовом каталоге нет активных призов — временно включены моковые данные.
            Заполните каталог и обновите страницу.
          </p>
        ) : null}

        {globeState?.source === "mock" ? (
          <p className="sg-lottery__demo">Демо-режим: подарки и описания — моковые данные.</p>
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

                {canActivate || isShaking ? (
                  <p className="sg-lottery__shortcut">
                    Горячая клавиша: <kbd>Пробел</kbd> —{" "}
                    {stage === 2 ? "узнать приз" : "получить номер"}.
                  </p>
                ) : null}

                <button
                  ref={sphereButtonRef}
                  type="button"
                  className={`sg-lottery__globe${
                    isShaking && !reducedMotionNow ? " shaking" : ""
                  }`}
                  style={GLOBE_STYLE}
                  onClick={handleAction}
                  onPointerDown={handlePointerDown}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  onMouseDown={handleMouseDown}
                  onMouseUp={handleMouseUp}
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  disabled={!canActivate}
                  aria-disabled={!canActivate}
                  aria-keyshortcuts="Space"
                  aria-label={
                    stage === 2
                      ? "Встряхнуть снежный шар и узнать приз"
                      : "Встряхнуть снежный шар и получить номер"
                  }
                >
                  <SnowGlobeCanvas shaking={snowWhirlActive} />
                  <span className="sg-lottery__glow" aria-hidden="true" />
                  {shownPrize ? (
                    <span
                      className="sg-lottery__gift"
                      data-testid="snow-globe-gift"
                      aria-hidden="true"
                    >
                      {shownPrize.emoji}
                    </span>
                  ) : visibleNumber !== null ? (
                    <span
                      className="sg-lottery__number"
                      data-testid="snow-globe-number"
                      aria-hidden="true"
                    >
                      {visibleNumber}
                    </span>
                  ) : null}
                </button>

                <button
                  ref={mainButtonRef}
                  type="button"
                  className="sg-button sg-button--gold sg-lottery__shake-button"
                  onClick={handleAction}
                  disabled={!canActivate}
                  aria-keyshortcuts="Space"
                >
                  {buttonLabel}
                </button>

                <p className="sg-lottery__numbers" role="status">
                  {numbersExhausted
                    ? "Все номера разыграны"
                    : `Свободных номеров: ${globeState.numbers.available} из ${globeState.numbers.n}`}
                </p>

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
                      onClick={handleAction}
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

            <section className="sg-lottery__history" aria-labelledby="sg-lottery-history-title">
              <h2 id="sg-lottery-history-title" className="sg-lottery__section-title">
                История
              </h2>
              {visibleHistory.length === 0 ? (
                <p className="sg-lottery__history-empty">Выигрышей пока нет.</p>
              ) : (
                <ol className="sg-lottery__history-list">
                  {visibleHistory.map((entry: SnowGlobeHistoryEntry) => (
                    <li
                      key={entry.turn_id}
                      className="sg-lottery__history-entry"
                      data-testid="snow-globe-history-entry"
                    >
                      <span className="sg-lottery__history-number">
                        Ваш номер: <strong>{entry.number}</strong>
                      </span>
                      <span className="sg-lottery__history-prize">
                        <span aria-hidden="true">{entry.prize.emoji}</span>{" "}
                        {entry.prize.title}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        ) : null}
      </div>

      {dialogResult ? (
        <SnowGlobePrizeDialog
          prize={dialogResult.prize}
          number={dialogResult.number}
          onClose={handleCloseDialog}
        />
      ) : null}
    </div>
  );
}
