import { describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ redirect }));

describe("Корневой маршрут", () => {
  it("перенаправляет на раздел «Конкурсы»", async () => {
    const { default: HomePage } = await import("@/app/page");

    HomePage();

    expect(redirect).toHaveBeenCalledWith("/contests");
  });
});
