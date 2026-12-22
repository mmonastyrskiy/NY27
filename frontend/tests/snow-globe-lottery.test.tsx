import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SnowGlobeLottery, REVEAL_DIALOG_DELAY_MS, SHAKE_TOTAL_MS } from "@/components/snow-globe-lottery";
import { ApiError, type SnowGlobeDrawResult, type SnowGlobePrizeSnapshot, type SnowGlobeState } from "@/lib/api";

const apiMocks = vi.hoisted(() => ({
  fetchSnowGlobeState: vi.fn(),
  drawSnowGlobePrize: vi.fn(),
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
  SHAKE_DURATION_MS: 720,
  SHAKE_KEYFRAMES: [0.12, 0.27, 0.42, 0.58, 0.74],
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
  description:
    "Большой и тёплый. Помогает притвориться, что не слышишь, как тебя зовут ужинать.",
};

function makeState(overrides: Partial<SnowGlobeState> = {}): SnowGlobeState {
  return {
    requested_source: "mock",
    source: "mock",
    fallback_to_mock: false,
    status: "open",
    draws_count: 0,
    last_draw: null,
    prizes: [
      {
        ...GAME,
        quantity_total: 1,
        quantity_remaining: 1,
      },
      {
        ...PLAID,
        quantity_total: 2,
        quantity_remaining: 2,
      },
    ],
    ...overrides,
  };
}

function drawResult(overrides: Partial<SnowGlobeDrawResult> = {}): SnowGlobeDrawResult {
  return {
    number: 1,
    prize: GAME,
    drawn_at: "2026-12-22T08:32:21Z",
    requested_source: "mock",
    source: "mock",
    fallback_to_mock: false,
    status: "open",
    ...overrides,
  };
}

async function flushPromises(): Promise<void> {
  for (let index = 0; index < 6; index += 1) {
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

describe("Компонент «Снежный шар»", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.fetchSnowGlobeState.mockReset();
    apiMocks.drawSnowGlobePrize.mockReset();
    soundMocks.playShake.mockReset();
    soundMocks.playReveal.mockReset();
    soundMocks.stopSnowGlobeSound.mockReset();
    soundMocks.disposeSnowGlobeSound.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("показывает aria-busy при загрузке, затем призы с остатками и демо-подпись", async () => {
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
    expect(screen.queryByRole("button", { name: "Встряхнуть шар" })).not.toBeInTheDocument();
    expect(soundMocks.playShake).not.toHaveBeenCalled();

    await act(async () => {
      resolveFetch(makeState());
    });
    await flushPromises();

    expect(root).toHaveAttribute("aria-busy", "false");
    expect(
      screen.getByRole("heading", { level: 1, name: "Встряхни шар — забери подарок" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Внутри шара — подарки для всей семьи. Один ход — один приз, пока хватает тиража.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Что можно найти в шаре" })).toBeInTheDocument();
    expect(screen.getByText("Осталось: 1")).toBeInTheDocument();
    expect(screen.getByText("Осталось: 2")).toBeInTheDocument();
    expect(
      screen.getByText("Демо-режим: подарки и описания — моковые данные."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/В продовом каталоге нет активных призов/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Сбросить демо/)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть шар" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар" })).toBeEnabled();
    expect(
      screen.getByText("Тапните по шару, проведите по нему или нажмите кнопку"),
    ).toBeInTheDocument();
    expect(soundMocks.playShake).not.toHaveBeenCalled();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
  });

  it("показывает sticky-плашку только при fallback_to_mock", async () => {
    const fallback = makeState({ requested_source: "prod", source: "mock", fallback_to_mock: true });
    const { unmount } = await renderLoaded(fallback);
    expect(
      screen.getByText(
        "В продовом каталоге нет активных призов — временно включены моковые данные. Заполните каталог и обновите страницу.",
      ),
    ).toHaveAttribute("role", "status");
    expect(
      screen.getByText("Демо-режим: подарки и описания — моковые данные."),
    ).toBeInTheDocument();
    unmount();

    apiMocks.fetchSnowGlobeState.mockResolvedValue(
      makeState({ requested_source: "prod", source: "prod", fallback_to_mock: false }),
    );
    const prod = render(<SnowGlobeLottery />);
    await flushPromises();
    expect(screen.queryByText(/В продовом каталоге нет активных призов/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Демо-режим/)).not.toBeInTheDocument();
    prod.unmount();

    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    render(<SnowGlobeLottery />);
    await flushPromises();
    expect(screen.queryByText(/В продовом каталоге нет активных призов/)).not.toBeInTheDocument();
    expect(screen.getByText(/Демо-режим/)).toBeInTheDocument();
  });

  it("сохраняет last_draw после загрузки и не открывает окно само", async () => {
    const state = makeState({
      draws_count: 1,
      last_draw: { number: 1, prize: GAME, drawn_at: "2026-12-22T08:32:21Z" },
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 2 },
      ],
    });
    await renderLoaded(state);

    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.getByRole("heading", { name: "Последний ход" })).toBeInTheDocument();
    expect(screen.getByText("Ход № 1")).toBeInTheDocument();
    expect(screen.getByText(GAME.description)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть ещё раз" })).toBeEnabled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Подарок уже внутри шара!")).toBeInTheDocument();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });

  it("при sold_out оставляет список, блокирует шар и кнопку без возврата к мокам", async () => {
    const state = makeState({
      status: "sold_out",
      draws_count: 3,
      last_draw: { number: 3, prize: GAME, drawn_at: "2026-12-22T08:32:21Z" },
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 0 },
      ],
    });
    const { container } = await renderLoaded(state);

    expect(screen.getByText("Все призы разыграны")).toBeInTheDocument();
    expect(screen.getAllByText(GAME.title).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(PLAID.title).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Закончился")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар" })).toBeDisabled();
    const main = container.querySelector(".sg-lottery__shake-button");
    expect(main).toBeDisabled();
    expect(screen.queryByText(/В продовом каталоге нет активных призов/)).not.toBeInTheDocument();
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(1);
    expect(apiMocks.drawSnowGlobePrize).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("not_ready показывает недоступность и позволяет перезагрузить каталог", async () => {
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState({ status: "not_ready", prizes: [] }))
      .mockResolvedValueOnce(makeState());
    render(<SnowGlobeLottery />);
    await flushPromises();

    expect(screen.getByText("Лотерея временно недоступна")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар" })).toBeDisabled();
    const retry = screen.getByRole("button", { name: "Повторить" });
    fireEvent.click(retry);
    await flushPromises();
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Встряхнуть шар" })).toBeEnabled();
    expect(screen.queryByText("Лотерея временно недоступна")).not.toBeInTheDocument();
  });

  it("ошибка загрузки показывает сообщение и повторную попытку, а не пустой каталог", async () => {
    apiMocks.fetchSnowGlobeState
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce(makeState());
    render(<SnowGlobeLottery />);
    await flushPromises();

    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось загрузить лотерею");
    expect(screen.getByRole("alert")).toHaveTextContent("Сеть недоступна");
    expect(screen.queryByRole("heading", { name: "Что можно найти в шаре" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    await flushPromises();
    expect(screen.getByText("Осталось: 1")).toBeInTheDocument();
  });

  it("успешный ход: один draw, тайминги 1.4 с + 0.65 с, звук и модальное окно", async () => {
    vi.useFakeTimers();
    const { container } = await renderLoaded();
    apiMocks.drawSnowGlobePrize.mockResolvedValue(drawResult());

    const button = screen.getByRole("button", { name: "Встряхнуть шар" });
    button.focus();
    fireEvent.click(button);

    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(1);
    const sphere = screen.getByRole("button", { name: "Встряхнуть снежный шар" });
    expect(sphere).toHaveClass("shaking");
    expect(sphere).toBeDisabled();
    expect(button).toBeDisabled();
    expect(screen.getByText("Шар крутится…")).toBeInTheDocument();
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();

    fireEvent.click(button);
    fireEvent.click(sphere);
    fireEvent.keyDown(sphere, { key: "Enter" });
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(1);

    await advance(0);
    await advance(1399);
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    expect(screen.getByText("Закончился")).toBeInTheDocument();
    expect(screen.getByText("Осталось: 2")).toBeInTheDocument();

    await advance(1);
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(soundMocks.playReveal).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snow-globe-confetti")).toBeInTheDocument();
    expect(screen.getByText("Подарок уже внутри шара!")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await advance(REVEAL_DIALOG_DELAY_MS - 1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await advance(1);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Ваш подарок")).toBeInTheDocument();
    expect(within(dialog).getByText(GAME.title)).toBeInTheDocument();
    expect(within(dialog).getByText(GAME.description)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Отлично!" })).toBeInTheDocument();
    expect(within(dialog).queryByText(/промокод/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /копир/i })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(container.querySelector(".sg-lottery__content")).toHaveAttribute("inert");
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(soundMocks.playReveal).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Отлично!" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(container.querySelector(".sg-lottery__content")).not.toHaveAttribute("inert");
    const again = screen.getByRole("button", { name: "Встряхнуть ещё раз" });
    expect(again).toBeEnabled();
    expect(document.activeElement).toBe(again);
    expect(window.localStorage.length).toBe(0);

    await advance(1400);
    expect(screen.queryByTestId("snow-globe-confetti")).not.toBeInTheDocument();
  });

  it("после закрытия окна повторный ход запускает новую сцену и новый случайный приз", async () => {
    vi.useFakeTimers();
    await renderLoaded();
    apiMocks.drawSnowGlobePrize
      .mockResolvedValueOnce(drawResult())
      .mockResolvedValueOnce(
        drawResult({
          number: 2,
          prize: PLAID,
          drawn_at: "2026-12-22T09:00:00Z",
          status: "sold_out",
        }),
      );

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    await advance(SHAKE_TOTAL_MS);
    await advance(REVEAL_DIALOG_DELAY_MS);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Отлично!" }));

    const again = screen.getByRole("button", { name: "Встряхнуть ещё раз" });
    fireEvent.click(again);
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(2);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(2);
    await advance(0);
    await advance(SHAKE_TOTAL_MS);
    // Второй результат сообщает sold_out: новый подарок показан, но дальнейший ход невозможен.
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🧶");
    expect(screen.getByText("Все призы разыграны")).toBeInTheDocument();
    await advance(REVEAL_DIALOG_DELAY_MS);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Отлично!" }));
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар" })).toBeDisabled();
    expect(screen.getByText("Все призы разыграны")).toBeInTheDocument();
  });

  it("при ошибке draw перезапрашивает состояние и показывает уже записанный ход без второго draw", async () => {
    vi.useFakeTimers();
    const initial = makeState();
    const reconciled = makeState({
      draws_count: 1,
      prizes: [
        { ...GAME, quantity_total: 1, quantity_remaining: 0 },
        { ...PLAID, quantity_total: 2, quantity_remaining: 2 },
      ],
      last_draw: { number: 1, prize: GAME, drawn_at: "2026-12-22T08:32:21Z" },
    });
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(reconciled);
    apiMocks.drawSnowGlobePrize.mockRejectedValue(new Error("Сеть оборвалась"));

    render(<SnowGlobeLottery />);
    await advance(0);
    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    await advance(0);

    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    expect(soundMocks.stopSnowGlobeSound).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.getByText(GAME.description)).toBeInTheDocument();
    expect(screen.getByText("Ход № 1")).toBeInTheDocument();
    expect(screen.getByText("Закончился")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);

    await advance(REVEAL_DIALOG_DELAY_MS);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
  });

  it("ошибка без нового хода: сообщение, ручной повтор и никакого playReveal", async () => {
    vi.useFakeTimers();
    const initial = makeState();
    apiMocks.fetchSnowGlobeState.mockResolvedValue(initial);
    apiMocks.drawSnowGlobePrize
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockReturnValue(new Promise<SnowGlobeDrawResult>(() => undefined));
    render(<SnowGlobeLottery />);
    await advance(0);

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    await advance(0);

    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    expect(soundMocks.stopSnowGlobeSound).toHaveBeenCalled();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Сеть недоступна");
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть шар" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(2);
  });

  it("ошибка повторного GET после сбоя draw тоже даёт сообщение и ручной повтор", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState
      .mockResolvedValueOnce(makeState())
      .mockRejectedValueOnce(new Error("API недоступен"));
    apiMocks.drawSnowGlobePrize.mockRejectedValue(new Error("Сеть недоступна"));
    render(<SnowGlobeLottery />);
    await advance(0);

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    await advance(0);

    expect(screen.getByRole("alert")).toHaveTextContent("Сеть недоступна");
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть шар" })).toBeEnabled();
  });

  it("409 sold_out отображается состоянием «Все призы разыграны», а не выдачей", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    apiMocks.drawSnowGlobePrize.mockRejectedValue(
      new ApiError("Все призы разыграны", 409, "snow_globe_sold_out"),
    );
    render(<SnowGlobeLottery />);
    await advance(0);

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    await advance(0);

    expect(screen.getByText("Все призы разыграны")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар" })).toBeDisabled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("snow-globe-gift")).not.toBeInTheDocument();
    expect(soundMocks.playReveal).not.toHaveBeenCalled();
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
  });

  it("403 показывает ошибку, не тратит ход и разрешает ручной повтор", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    apiMocks.drawSnowGlobePrize
      .mockRejectedValueOnce(new ApiError("Запрещено", 403, "snow_globe_draw_forbidden"))
      .mockReturnValue(new Promise<SnowGlobeDrawResult>(() => undefined));
    render(<SnowGlobeLottery />);
    await advance(0);

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    await advance(0);

    expect(screen.getByRole("alert")).toHaveTextContent("Запрещено");
    expect(screen.getByText("Осталось: 1")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiMocks.fetchSnowGlobeState).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(2);
  });

  it("при prefers-reduced-motion нет встряхивания/шороха/конфетти и задержек", async () => {
    vi.useFakeTimers();
    mockReducedMotion(true);
    await advance(0);
    await renderLoaded();
    apiMocks.drawSnowGlobePrize.mockResolvedValue(drawResult());

    fireEvent.click(screen.getByRole("button", { name: "Встряхнуть шар" }));
    expect(soundMocks.playShake).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Встряхнуть снежный шар" })).not.toHaveClass(
      "shaking",
    );

    await advance(0);
    expect(soundMocks.playReveal).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snow-globe-gift")).toHaveTextContent("🎲");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByTestId("snow-globe-confetti")).not.toBeInTheDocument();
    await advance(SHAKE_TOTAL_MS + REVEAL_DIALOG_DELAY_MS);
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
  });

  it("шар управляется клавиатурой, тапом и свайпом, но отправляет ровно один draw", async () => {
    vi.useFakeTimers();
    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    apiMocks.drawSnowGlobePrize.mockReturnValue(new Promise<SnowGlobeDrawResult>(() => undefined));
    const { unmount } = render(<SnowGlobeLottery />);
    await advance(0);

    let sphere = screen.getByRole("button", { name: "Встряхнуть снежный шар" });
    fireEvent.keyDown(sphere, { key: "Enter" });
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(1);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(1);
    unmount();

    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    const second = render(<SnowGlobeLottery />);
    await advance(0);
    sphere = screen.getByRole("button", { name: "Встряхнуть снежный шар" });
    fireEvent.keyDown(sphere, { key: " " });
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(2);
    second.unmount();

    apiMocks.fetchSnowGlobeState.mockResolvedValue(makeState());
    render(<SnowGlobeLottery />);
    await advance(0);
    sphere = screen.getByRole("button", { name: "Встряхнуть снежный шар" });
    fireEvent.mouseDown(sphere, { clientX: 10, clientY: 10, button: 0 });
    fireEvent.mouseUp(sphere, { clientX: 80, clientY: 10 });
    expect(apiMocks.drawSnowGlobePrize).toHaveBeenCalledTimes(3);
    expect(soundMocks.playShake).toHaveBeenCalledTimes(3);
  });

  it("размонтирование очищает звук и узлы диалога", async () => {
    const { unmount } = await renderLoaded();
    expect(soundMocks.disposeSnowGlobeSound).not.toHaveBeenCalled();
    unmount();
    expect(soundMocks.disposeSnowGlobeSound).toHaveBeenCalledTimes(1);
  });
});
