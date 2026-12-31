import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONFETTI_DURATION_MS,
  REVEAL_DIALOG_DELAY_MS,
  REVEAL_POP_MS,
  SHAKE_TOTAL_MS,
  SnowGlobeLottery,
} from "@/components/snow-globe-lottery";
import {
  ApiError,
  type SnowGlobeHistoryEntry,
  type SnowGlobePrizeSnapshot,
  type SnowGlobeRevealResult,
  type SnowGlobeState,
  type SnowGlobeTurnResult,
} from "@/lib/api";
import { SHAKE_DURATION_MS } from "@/lib/snow-globe-sound";

const apiMocks = vi.hoisted(() => ({
  fetchSnowGlobeState: vi.fn(),
  startSnowGlobeTurn: vi.fn(),
  revealSnowGlobePrize: vi.fn(),
}));

const soundMocks = vi.hoisted(() => ({
  playShake: vi.fn(),
  playReveal: vi.fn(),
  stopSnowGlobeSound: vi.fn(),
  disposeSnowGlobeSound: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, ...apiMocks };
});

vi.mock("@/lib/snow-globe-sound", () => ({
  ...soundMocks,
  SHAKE_DURATION_MS: 2800,
  SHAKE_KEYFRAMES: [0.12, 0.27, 0.42, 0.58, 0.74],
}));

vi.mock("@/components/snow-globe-music", () => ({
  SnowGlobeMusicControl: ({ ducked }: { ducked: boolean }) => (
    <div data-testid="snow-globe-music-mock" data-ducked={ducked ? "true" : "false"} />
  ),
}));

vi.mock("@/components/snow-globe-canvas", () => ({
  SnowGlobeCanvas: ({ shaking = false }: { shaking?: boolean }) => (
    <canvas
      data-testid="snow-globe-canvas-mock"
      data-shaking={shaking ? "true" : "false"}
      aria-hidden="true"
    />
  ),
}));

const GAME: SnowGlobePrizeSnapshot = {
  id: "game",
  emoji: "🎲",
  title: "Настольная игра",
  description:
    "Коробка с игрой для долгих зимних вечеров. Правила объясняют один раз, но переспрашивать всё равно будут.",
};

const PLAID: SnowGlobePrizeSnapshot = {
  id: "plaid",
  emoji: "🧶",
  title: "Плед",
  description: "Большой и тёплый. Помогает притвориться, что не слышишь, как тебя зовут ужинать.",
};

const TURN: SnowGlobeTurnResult = {
  turn_id: "turn-1",
  number: 7,
  opened_at: "2026-12-24T18:10:02Z",
  source: "mock",
};

const HISTORY_ENTRY: SnowGlobeHistoryEntry = {
  turn_id: "turn-1",
  number: 7,
  prize: GAME,
  drawn_at: "2026-12-24T18:10:07Z",
};

const REVEAL: SnowGlobeRevealResult = {
  turn_id: "turn-1",
  number: 7,
  prize: GAME,
  drawn_at: HISTORY_ENTRY.drawn_at,
  source: "mock",
};

function makeState(overrides: Partial<SnowGlobeState> = {}): SnowGlobeState {
  return {
    requested_source: "mock",
    source: "mock",
    fallback_to_mock: false,
    status: "open",
    stage: 1,
    pending_turn: null,
    numbers: { n: 15, issued: 0, available: 15 },
    history: [],
    prizes: [
      { ...GAME, quantity_total: 1, quantity_remaining: 1 },
      { ...PLAID, quantity_total: 2, quantity_remaining: 2 },
    ],
    ...overrides,
  };
}

function makePendingState(number = TURN.number): SnowGlobeState {
  return makeState({
    stage: 2,
    pending_turn: {
      id: TURN.turn_id,
      number,
      opened_at: TURN.opened_at,
    },
    numbers: { n: 15, issued: 1, available: 14 },
  });
}

function makeWonState(): SnowGlobeState {
  return makeState({
    numbers: { n: 15, issued: 1, available: 14 },
    history: [HISTORY_ENTRY],
    prizes: [
      { ...GAME, quantity_total: 1, quantity_remaining: 0 },
      { ...PLAID, quantity_total: 2, quantity_remaining: 2 },
    ],
  });
}

async function flushPromises(): Promise<void> {
  for (let index = 0; index < 8; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function mockReducedMotion(reduced: boolean): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: reduced && query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );
}

async function renderLoaded(state: SnowGlobeState = makeState()) {
  apiMocks.fetchSnowGlobeState.mockResolvedValue(state);
  const view = render(<SnowGlobeLottery />);
  await flushPromises();
  return view;
}

function pressSpace(target: Document | Element = document): boolean {
  return fireEvent.keyDown(target, {
    key: " ",
    code: "Space",
    bubbles: true,
    cancelable: true,
  });
}

describe("Компонент «Снежный шар»", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.fetchSnowGlobeState.mockReset();
    apiMocks.startSnowGlobeTurn.mockReset();
    apiMocks.revealSnowGlobePrize.mockReset();
    soundMocks.playShake.mockReset();
    soundMocks.playReveal.mockReset();
    soundMocks.stopSnowGlobeSound.mockReset();
    soundMocks.disposeSnowGlobeSound.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("показывает загрузку, затем этап 1, пустую историю и подсказку Пробела — без списка призов", async () => {
    let resolveFetch: (value: SnowGlobeState) => void = () => undefined;
    apiMocks.fetchSnowGlobeState.mockReturnValue(
      new Promise<SnowGlobeState>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const { container } = render(<SnowGlobeLottery />);
    const root = container.querySelector(".sg-lottery");
    expect(root).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Загружаем снежный шар…")).toBeInTheDocument();

    await act(async () => {
      resolveFetch(makeState());
    });
    await flushPromises();

    expect(root).toHaveAttribute("aria-busy", "false");
    expect(
      screen.getByRole("heading", { level: 1, name: "Встряхни шар — пройди два этапа" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Что можно найти в шаре" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Осталось: 1")).not.toBeInTheDocument();
    expect(document.querySelector(".sg-lottery__prizes")).toBeNull();
    expect(
      screen.getByText("Демо-режим: подарки и описания — моковые данные."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "История" })).toBeInTheDocument();
    expect(screen.getByText("Выигрышей пока нет.")).toBeInTheDocument();
    expect(screen.getByText("Свободных номеров: 15 из 15")).toBeInTheDocument();
    expect(screen.getByText(/Горячая клавиша:/)).toHaveTextContent("Пробел");
    expect(screen.getByRole("button", { name: "Встряхнуть шар — узнать номер" })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" }),
    ).toBeEnabled();
    expect(screen.getByText("Тапните по шару", { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "false");
    expect(
      screen
        .getByRole("button", { name: "Встряхнуть снежный шар и получить номер" })
        .style.getPropertyValue("--sg-shake-duration"),
    ).toBe(`${SHAKE_DURATION_MS}ms`);
    expect(
      screen
        .getByRole("button", { name: "Встряхнуть снежный шар и получить номер" })
        .style.getPropertyValue("--sg-reveal-pop-duration"),
    ).toBe(`${REVEAL_POP_MS}ms`);
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });

  it("показывает sticky-плашку только при fallback_to_mock", async () => {
    const fallback = makeState({ requested_source: "prod", source: "mock", fallback_to_mock: true });
    const { unmount } = await renderLoaded(fallback);
    expect(
      screen.getByText(
        "В продовом каталоге нет активных призов — временно включены моковые данные. Заполните каталог и обновите страницу.",
      ),
    ).toHaveAttribute("role", "status");
    expect(screen.getByText("Демо-режим: подарки и описания — моковые данные.")).toBeInTheDocument();
    unmount();

    apiMocks.fetchSnowGlobeState.mockResolvedValue(
      makeState({ requested_source: "prod", source: "prod", fallback_to_mock: false }),
    );
    const prod = render(<SnowGlobeLottery />);
    await flushPromises();
    expect(screen.queryByText(/В продовом каталоге нет активных призов/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Демо-режим/)).not.toBeInTheDocument();
    prod.unmount();
  });

  it("после загрузки показывает историю и последний приз, но не открывает окно само", async () => {
    await renderLoaded(makeWonState());

    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.getByRole("heading", { name: "История" })).toBeInTheDocument();
    const entries = screen.getAllByTestId("snow-globe-history-entry");
    expect(entries).toHaveLength(1);
    expect(within(entries[0]).getByText("7")).toBeInTheDocument();
    expect(within(entries[0]).getByText(GAME.title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть ещё раз — узнать номер" })).toBeEnabled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Подарок уже внутри шара!")).toBeInTheDocument();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });

  it("при sold_out блокирует шар и кнопку", async () => {
    const state = makeState({
      status: "sold_out",
      history: [HISTORY_ENTRY],
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 0 },
      ],
    });
    const { container } = await renderLoaded(state);

    expect(screen.getByText("Все призы разыграны")).toBeInTheDocument();
    expect(screen.queryByText("Закончился")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" })).toBeDisabled();
    expect(container.querySelector(".sg-lottery__shake-button")).toBeDisabled();
    expect(screen.queryByText(/Горячая клавиша/)).not.toBeInTheDocument();
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();
  });

  it("при numbers_exhausted различает конец номеров и конец призов", async () => {
    await renderLoaded(makeState({ numbers: { n: 15, issued: 15, available: 0 } }));

    expect(screen.getByText("Все номера разыграны")).toBeInTheDocument();
    expect(screen.queryByText("Все призы разыграны")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть шар — узнать номер" })).toBeDisabled();
    pressSpace();
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();
  });

  it("not_ready показывает недоступность и позволяет перезагрузить каталог", async () => {
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState({ status: "not_ready", prizes: [] }))
      .mockResolvedValueOnce(makeState());
    render(<SnowGlobeLottery />);
    await flushPromises();

    expect(screen.getByText("Лотерея временно недоступна")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    await flushPromises();
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Встряхнуть шар — узнать номер" })).toBeEnabled();
  });

  it("ошибка загрузки показывает сообщение и повторную попытку", async () => {
    apiMocks.fetchSnowGlobeState
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce(makeState());
    render(<SnowGlobeLottery />);
    await flushPromises();

    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось загрузить лотерею");
    expect(screen.getByRole("alert")).toHaveTextContent("Сеть недоступна");
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    await flushPromises();
    expect(screen.getByText("Свободных номеров: 15 из 15")).toBeInTheDocument();
  });

  it("после первого нажатия включает компактный режим — шар занимает освободившееся место", async () => {
    vi.useFakeTimers();
    await renderLoaded();
    apiMocks.startSnowGlobeTurn.mockResolvedValue(TURN);

    expect(document.querySelector(".sg-lottery")).not.toHaveClass("sg-lottery--compact");

    pressSpace();
    await flushPromises();

    expect(document.querySelector(".sg-lottery")).toHaveClass("sg-lottery--compact");
  });

  it("уже начатая лотерея сразу открывается в компактном режиме", async () => {
    await renderLoaded(makePendingState());

    expect(document.querySelector(".sg-lottery")).toHaveClass("sg-lottery--compact");
  });

  it("этап 1: одно встряхивание расходует один номер, но не приз и не историю", async () => {
    vi.useFakeTimers();
    await renderLoaded();
    apiMocks.startSnowGlobeTurn.mockResolvedValue(TURN);

    pressSpace();
    await flushPromises();

    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(apiMocks.revealSnowGlobePrize).not.toHaveBeenCalled();
    expect(soundMocks.playShake).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" }),
    ).toHaveClass("shaking");
    expect(screen.getByText("Шар крутится… ищем номер")).toBeInTheDocument();
    expect(screen.queryByTestId("snow-globe-number")).not.toBeInTheDocument();
    expect(screen.getByText("Свободных номеров: 15 из 15")).toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар — узнать номер" }));
    pressSpace();
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(apiMocks.revealSnowGlobePrize).not.toHaveBeenCalled();

    await advance(SHAKE_TOTAL_MS - 1);
    expect(screen.queryByTestId("snow-globe-number")).not.toBeInTheDocument();
    await advance(1);
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(screen.getByText("Ваш номер: 7. Нажмите Пробел, чтобы узнать приз.")).toBeInTheDocument();
    expect(screen.getByText("Свободных номеров: 14 из 15")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть ещё раз — узнать приз" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Встряхнуть ещё раз — узнать приз" })).toBe(
      document.activeElement,
    );
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Выигрышей пока нет.")).toBeInTheDocument();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    // После появления номера ещё идёт sg-reveal-pop; только после него музыка возвращается.
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");
    await advance(REVEAL_POP_MS - 1);
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");
    await advance(1);
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "false");
  });

  it("Пробел проходит оба этапа, но одно нажатие не запускает второй", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(makeWonState());
    apiMocks.startSnowGlobeTurn.mockResolvedValue(TURN);
    apiMocks.revealSnowGlobePrize.mockResolvedValue(REVEAL);
    render(<SnowGlobeLottery />);
    await flushPromises();

    const firstEvent = pressSpace();
    expect(firstEvent).toBe(false); // preventDefault: страница не прокручивается
    await flushPromises();
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(apiMocks.revealSnowGlobePrize).not.toHaveBeenCalled();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");
    await advance(SHAKE_TOTAL_MS);
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");

    pressSpace();
    await flushPromises();
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledWith("turn-1");
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");
    expect(screen.getByTestId("snow-globe-canvas-mock")).toHaveAttribute("data-shaking", "true");
    await advance(SHAKE_DURATION_MS);
    expect(screen.getByTestId("snow-globe-canvas-mock")).toHaveAttribute("data-shaking", "false");
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();

    await advance(SHAKE_TOTAL_MS - SHAKE_DURATION_MS);
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.getByText("Подарок уже внутри шара!")).toBeInTheDocument();
    expect(soundMocks.playReveal).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snow-globe-confetti")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Сервер уже записал приз, но до закрытия окна он в истории не показывается.
    expect(screen.queryAllByTestId("snow-globe-history-entry")).toHaveLength(0);
    expect(screen.getByText("Выигрышей пока нет.")).toBeInTheDocument();

    await advance(REVEAL_DIALOG_DELAY_MS - 1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await advance(1);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Ваш подарок")).toBeInTheDocument();
    expect(within(dialog).getByText("Ваш номер:")).toBeInTheDocument();
    expect(within(dialog).getByText("7")).toBeInTheDocument();
    expect(within(dialog).getByText(GAME.title)).toBeInTheDocument();
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByTestId("snow-globe-history-entry")).toHaveLength(0);
    expect(screen.getByTestId("snow-globe-confetti")).toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");

    // Пока окно открыто, Пробел не запускает следующий ход.
    const eventFromDialog = new KeyboardEvent("keydown", {
      key: " ",
      code: "Space",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(eventFromDialog);
    expect(eventFromDialog.defaultPrevented).toBe(false);
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Отлично!" }));
    const historyEntry = screen.getByTestId("snow-globe-history-entry");
    expect(within(historyEntry).getByText("7")).toBeInTheDocument();
    expect(within(historyEntry).getByText(GAME.title)).toBeInTheDocument();
    const again = screen.getByRole("button", { name: "Встряхнуть ещё раз — узнать номер" });
    expect(again).toBeEnabled();
    expect(document.activeElement).toBe(again);
    expect(window.localStorage.length).toBe(0);
    await advance(CONFETTI_DURATION_MS - REVEAL_DIALOG_DELAY_MS - 1);
    expect(screen.getByTestId("snow-globe-confetti")).toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "true");
    await advance(1);
    expect(screen.queryByTestId("snow-globe-confetti")).not.toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "false");
  });

  it("усиливает вихрь снежинок только пока крутится анимация покачивания", async () => {
    vi.useFakeTimers();
    await renderLoaded();
    apiMocks.startSnowGlobeTurn.mockResolvedValue(TURN);
    const canvas = () => screen.getByTestId("snow-globe-canvas-mock");
    expect(canvas()).toHaveAttribute("data-shaking", "false");

    pressSpace();
    await flushPromises();
    expect(canvas()).toHaveAttribute("data-shaking", "true");

    await advance(SHAKE_DURATION_MS - 1);
    expect(canvas()).toHaveAttribute("data-shaking", "true");
    await advance(1);
    expect(canvas()).toHaveAttribute("data-shaking", "false");
    expect(screen.queryByTestId("snow-globe-number")).not.toBeInTheDocument();

    await advance(SHAKE_TOTAL_MS - SHAKE_DURATION_MS);
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(canvas()).toHaveAttribute("data-shaking", "false");
  });

  it("закрепляет замедленные длительности обоих этапов", () => {
    expect(SHAKE_DURATION_MS).toBe(2800);
    expect(SHAKE_TOTAL_MS).toBe(3200);
    expect(REVEAL_DIALOG_DELAY_MS).toBe(1200);
    expect(CONFETTI_DURATION_MS).toBe(2200);
    expect(SHAKE_TOTAL_MS).toBeGreaterThan(SHAKE_DURATION_MS);
    expect(CONFETTI_DURATION_MS).toBeGreaterThan(REVEAL_DIALOG_DELAY_MS);
  });

  it("фокус на основной кнопке не приводит к двойному запросу по Пробелу", async () => {
    vi.useFakeTimers();
    await renderLoaded();
    apiMocks.startSnowGlobeTurn.mockResolvedValue(TURN);

    const button = screen.getByRole("button", { name: "Встряхнуть шар — узнать номер" });
    button.focus();
    pressSpace(button);
    await flushPromises();

    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(1);
  });

  it("после закрытия окна показывает следующий ожидающий номер, если другой клиент уже начал ход", async () => {
    vi.useFakeTimers();
    const nextPending = makeState({
      stage: 2,
      pending_turn: {
        id: "turn-2",
        number: 9,
        opened_at: "2026-12-24T18:11:00Z",
      },
      numbers: { n: 15, issued: 2, available: 13 },
      history: [HISTORY_ENTRY],
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 2 },
      ],
    });
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makePendingState())
      .mockResolvedValueOnce(nextPending);
    apiMocks.revealSnowGlobePrize.mockResolvedValue(REVEAL);
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();
    await advance(SHAKE_TOTAL_MS);
    await advance(REVEAL_DIALOG_DELAY_MS);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Отлично!" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("9");
    expect(screen.getByRole("button", { name: "Встряхнуть ещё раз — узнать приз" })).toBeEnabled();
    expect(screen.getByTestId("snow-globe-history-entry")).toHaveTextContent("7");
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();
  });

  it("новая запись истории скрыта до закрытия окна, а прежние записи остаются видны", async () => {
    vi.useFakeTimers();
    const secondWin: SnowGlobeHistoryEntry = {
      turn_id: "turn-2",
      number: 9,
      prize: PLAID,
      drawn_at: "2026-12-24T18:12:00Z",
    };
    const secondReveal: SnowGlobeRevealResult = {
      turn_id: secondWin.turn_id,
      number: secondWin.number,
      prize: secondWin.prize,
      drawn_at: secondWin.drawn_at,
      source: "mock",
    };
    const initial = makeState({
      stage: 2,
      pending_turn: {
        id: secondWin.turn_id,
        number: secondWin.number,
        opened_at: "2026-12-24T18:11:55Z",
      },
      numbers: { n: 15, issued: 2, available: 13 },
      history: [HISTORY_ENTRY],
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 2 },
      ],
    });
    const final = makeState({
      numbers: { n: 15, issued: 2, available: 13 },
      history: [secondWin, HISTORY_ENTRY],
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 1 },
      ],
    });
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(final);
    apiMocks.revealSnowGlobePrize.mockResolvedValue(secondReveal);
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();
    await advance(SHAKE_TOTAL_MS);

    // До открытия окна сервер уже вернул обе записи, но новая скрыта.
    expect(screen.getAllByTestId("snow-globe-history-entry")).toHaveLength(1);
    expect(screen.getByTestId("snow-globe-history-entry")).toHaveTextContent("7");
    expect(screen.queryByText(PLAID.title, { selector: ".sg-lottery__history-prize" })).not.toBeInTheDocument();
    await advance(REVEAL_DIALOG_DELAY_MS);
    expect(screen.getAllByTestId("snow-globe-history-entry")).toHaveLength(1);

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Отлично!" }));
    expect(screen.getAllByTestId("snow-globe-history-entry")).toHaveLength(2);
    expect(screen.getAllByTestId("snow-globe-history-entry")[0]).toHaveTextContent("9");
  });

  it("Пробел не перехватывается в поле и на чужой кнопке, модификаторы и repeat игнорируются", async () => {
    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    apiMocks.startSnowGlobeTurn.mockReturnValue(new Promise<SnowGlobeTurnResult>(() => undefined));
    render(
      <>
        <SnowGlobeLottery />
        <button type="button">Чужая кнопка</button>
        <input aria-label="Чужое поле" />
      </>,
    );
    await flushPromises();

    const foreign = screen.getByRole("button", { name: "Чужая кнопка" });
    expect(pressSpace(foreign)).toBe(true);
    const input = screen.getByRole("textbox", { name: "Чужое поле" });
    expect(pressSpace(input)).toBe(true);
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();

    expect(
      fireEvent.keyDown(document, { key: " ", code: "Space", shiftKey: true, bubbles: true }),
    ).toBe(true);
    expect(
      fireEvent.keyDown(document, { key: " ", code: "Space", repeat: true, bubbles: true }),
    ).toBe(true);
    expect(
      fireEvent.keyDown(document, { key: " ", code: "Space", ctrlKey: true, bubbles: true }),
    ).toBe(true);
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();

    input.blur();
    expect(screen.getByRole("button", { name: "Встряхнуть шар — узнать номер" })).toBeEnabled();
    expect(pressSpace(document)).toBe(false);
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
  });

  it("после обновления этап 2 продолжается с тем же номером и сразу готов к Пробелу", async () => {
    await renderLoaded(makePendingState());

    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(screen.getByText("Свободных номеров: 14 из 15")).toBeInTheDocument();
    expect(screen.getByText(/Ваш номер: 7/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть ещё раз — узнать приз" })).toBe(
      document.activeElement,
    );
    expect(apiMocks.startSnowGlobeTurn).not.toHaveBeenCalled();
    expect(apiMocks.revealSnowGlobePrize).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ошибка первого этапа восстанавливает уже созданный ожидающий номер из GET", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(makePendingState());
    apiMocks.startSnowGlobeTurn.mockRejectedValue(new Error("Ответ потерян"));
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();

    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(screen.getByText("Ваш номер: 7. Нажмите Пробел, чтобы узнать приз.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(soundMocks.stopSnowGlobeSound).toHaveBeenCalled();
    expect(screen.getByTestId("snow-globe-canvas-mock")).toHaveAttribute("data-shaking", "false");
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
  });

  it("ошибка второго этапа после фактической выдачи показывает приз из истории без повтора POST", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makePendingState())
      .mockResolvedValueOnce(makeWonState());
    apiMocks.revealSnowGlobePrize.mockRejectedValue(new Error("Ответ потерян"));
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();

    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("snow-globe-history-entry")).toHaveLength(0);
    await advance(REVEAL_DIALOG_DELAY_MS);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("7")).toBeInTheDocument();
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByTestId("snow-globe-history-entry")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Отлично!" }));
    expect(screen.getAllByTestId("snow-globe-history-entry")).toHaveLength(1);
  });

  it("ошибка без выдачи оставляет номер и даёт повторить второй этап вручную", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makePendingState())
      .mockResolvedValueOnce(makePendingState());
    apiMocks.revealSnowGlobePrize
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockReturnValue(new Promise<SnowGlobeRevealResult>(() => undefined));
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();

    expect(screen.getByRole("alert")).toHaveTextContent("Сеть недоступна");
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    const retry = screen.getByRole("button", { name: "Повторить" });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(2);
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenLastCalledWith("turn-1");
  });

  it("409 sold_out отображается состоянием, а не выдачей", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(
        makeState({
          status: "sold_out",
          prizes: [
            { ...GAME, quantity_total: 1, quantity_remaining: 0 },
            { ...PLAID, quantity_total: 2, quantity_remaining: 0 },
          ],
        }),
      );
    apiMocks.startSnowGlobeTurn.mockRejectedValue(
      new ApiError("Все призы разыграны", 409, "snow_globe_sold_out"),
    );
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();

    expect(screen.getByText("Все призы разыграны")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" })).toBeDisabled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
  });

  it("403 показывает ошибку, не тратит ход и разрешает ручной повтор", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    apiMocks.startSnowGlobeTurn
      .mockRejectedValueOnce(new ApiError("Запрещено", 403, "snow_globe_draw_forbidden"))
      .mockReturnValue(new Promise<SnowGlobeTurnResult>(() => undefined));
    render(<SnowGlobeLottery />);
    await flushPromises();

    pressSpace();
    await flushPromises();

    expect(screen.getByRole("alert")).toHaveTextContent("Запрещено");
    expect(screen.getByText("Свободных номеров: 15 из 15")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(2);
  });

  it("при prefers-reduced-motion оба этапа проходят без задержек, шороха и конфетти", async () => {
    vi.useFakeTimers();
    mockReducedMotion(true);
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState())
      .mockResolvedValueOnce(makeWonState());
    apiMocks.startSnowGlobeTurn.mockResolvedValue(TURN);
    apiMocks.revealSnowGlobePrize.mockResolvedValue(REVEAL);
    render(<SnowGlobeLottery />);
    await flushPromises();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "false");
    expect(screen.getByTestId("snow-globe-canvas-mock")).toHaveAttribute("data-shaking", "false");

    pressSpace();
    await flushPromises();
    expect(soundMocks.playShake).not.toHaveBeenCalled();
    expect(screen.getByTestId("snow-globe-number")).toHaveTextContent("7");
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "false");
    expect(screen.getByTestId("snow-globe-canvas-mock")).toHaveAttribute("data-shaking", "false");

    pressSpace();
    await flushPromises();
    expect(soundMocks.playReveal).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByTestId("snow-globe-confetti")).not.toBeInTheDocument();
    expect(screen.getByTestId("snow-globe-music-mock")).toHaveAttribute("data-ducked", "false");
    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(apiMocks.revealSnowGlobePrize).toHaveBeenCalledTimes(1);
  });

  it("шар по-прежнему реагирует на свайп и клик, но не делает два запроса", async () => {
    vi.useFakeTimers();
    await renderLoaded();
    apiMocks.startSnowGlobeTurn.mockReturnValue(new Promise<SnowGlobeTurnResult>(() => undefined));

    const sphere = screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" });
    fireEvent.mouseDown(sphere, { clientX: 10, clientY: 10, button: 0 });
    fireEvent.mouseUp(sphere, { clientX: 80, clientY: 10 });
    fireEvent.click(sphere);
    pressSpace(sphere);

    expect(apiMocks.startSnowGlobeTurn).toHaveBeenCalledTimes(1);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(1);
  });

  it("размонтирование очищает звук и узлы диалога", async () => {
    const { unmount } = await renderLoaded();
    expect(soundMocks.disposeSnowGlobeSound).not.toHaveBeenCalled();
    unmount();
    expect(soundMocks.disposeSnowGlobeSound).toHaveBeenCalledTimes(1);
  });
});
