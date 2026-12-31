import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  fetchSnowGlobeState: vi.fn(),
  fetchSnowGlobeMusic: vi.fn(),
  startSnowGlobeTurn: vi.fn(),
  revealSnowGlobePrize: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, ...apiMocks };
});

import SnowGlobePage, { metadata } from "@/app/snow-globe/page";

describe("Маршрут /snow-globe", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    apiMocks.fetchSnowGlobeState.mockReset();
    apiMocks.fetchSnowGlobeMusic.mockReset();
    apiMocks.fetchSnowGlobeMusic.mockResolvedValue([]);
    apiMocks.fetchSnowGlobeState.mockResolvedValue({
      requested_source: "mock",
      source: "mock",
      fallback_to_mock: false,
      status: "open",
      stage: 1,
      pending_turn: null,
      numbers: { n: 15, issued: 0, available: 15 },
      history: [],
      prizes: [
        {
          id: "game",
          emoji: "🎲",
          title: "Настольная игра",
          description: "Описание подарка.",
          quantity_total: 1,
          quantity_remaining: 1,
        },
      ],
    });
  });

  it("отдаёт заголовок страницы «Новогодний снежный шар — семейная лотерея»", () => {
    expect(metadata.title).toBe("Новогодний снежный шар — семейная лотерея");
  });

  it("рендерит самостоятельную страницу лотереи без слайд-шоу и конкурсов", async () => {
    render(<SnowGlobePage />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Встряхни шар — пройди два этапа" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Встряхнуть снежный шар и получить номер" }),
    ).toBeInTheDocument();
    // Список призов скрыт: каталог остался только в API, не на странице.
    expect(screen.queryByText("Настольная игра")).not.toBeInTheDocument();
    expect(screen.queryByText(/слайд-шоу/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /конкурс/i })).not.toBeInTheDocument();
  });
});
