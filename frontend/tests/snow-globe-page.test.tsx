import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  fetchSnowGlobeState: vi.fn(),
  drawSnowGlobePrize: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, ...apiMocks };
});

import SnowGlobePage, { metadata } from "@/app/snow-globe/page";

describe("Маршрут /snow-globe", () => {
  beforeEach(() => {
    apiMocks.fetchSnowGlobeState.mockReset();
    apiMocks.fetchSnowGlobeState.mockResolvedValue({
      requested_source: "mock",
      source: "mock",
      fallback_to_mock: false,
      status: "open",
      draws_count: 0,
      last_draw: null,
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
      await screen.findByRole("heading", { level: 1, name: "Встряхни шар — забери подарок" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Настольная игра")).toBeInTheDocument();
    expect(screen.queryByText(/слайд-шоу/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /конкурс/i })).not.toBeInTheDocument();
  });
});
