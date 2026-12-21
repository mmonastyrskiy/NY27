import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));
vi.mock("@/lib/slide-mode-server", () => ({ isSlideModeEnabled: vi.fn() }));

import ContextSwitcherPage, { metadata } from "@/app/context-switcher/page";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

function resetSlideCookie() {
  document.cookie = "show-slide=; Path=/; Max-Age=0; SameSite=Lax";
}

function hasEnabledCookie(): boolean {
  return /(?:^|;\s*)show-slide=1(?:;|$)/.test(document.cookie);
}

describe("Страница /context-switcher", () => {
  beforeEach(() => {
    resetSlideCookie();
    refreshMock.mockReset();
    vi.mocked(isSlideModeEnabled).mockReturnValue(false);
  });

  afterEach(() => {
    resetSlideCookie();
  });

  it("задаёт заголовок и показывает выбор режима", () => {
    expect(metadata.title).toBe("Режим показа");

    render(<ContextSwitcherPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Режим показа конкурсов" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Все конкурсы" })).toHaveAttribute(
      "href",
      "/contests",
    );

    const slideshow = screen.getByRole("button", {
      name: "Слайд-шоу — показывать задания по одному",
    });
    const grid = screen.getByRole("button", {
      name: "Все задания — показывать сразу",
    });
    expect(slideshow).toHaveAttribute("aria-pressed", "false");
    expect(grid).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText("Сейчас на странице конкурса показываются все задания сразу."),
    ).toBeInTheDocument();
    expect(screen.getByText("show-slide=1")).toBeInTheDocument();
  });

  it("включает слайд-шоу: ставит cookie show-slide=1 и обновляет страницу", async () => {
    const user = userEvent.setup();
    render(<ContextSwitcherPage />);

    const slideshow = screen.getByRole("button", {
      name: "Слайд-шоу — показывать задания по одному",
    });
    await user.click(slideshow);

    expect(hasEnabledCookie()).toBe(true);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(slideshow).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Все задания — показывать сразу" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText(
        "Сейчас включён режим слайд-шоу: на странице конкурса показывается одно задание.",
      ),
    ).toBeInTheDocument();
  });

  it("выключает слайд-шоу и возвращает cookie в выключенное состояние", async () => {
    document.cookie = "show-slide=1; Path=/";
    vi.mocked(isSlideModeEnabled).mockReturnValue(true);
    const user = userEvent.setup();
    render(<ContextSwitcherPage />);

    const slideshow = screen.getByRole("button", {
      name: "Слайд-шоу — показывать задания по одному",
    });
    const grid = screen.getByRole("button", {
      name: "Все задания — показывать сразу",
    });
    expect(slideshow).toHaveAttribute("aria-pressed", "true");
    expect(grid).toHaveAttribute("aria-pressed", "false");

    await user.click(grid);

    expect(hasEnabledCookie()).toBe(false);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(slideshow).toHaveAttribute("aria-pressed", "false");
    expect(grid).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText("Сейчас на странице конкурса показываются все задания сразу."),
    ).toBeInTheDocument();
  });
});
