import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));
vi.mock("@/lib/slide-mode-server", () => ({ isSlideModeEnabled: vi.fn() }));
vi.mock("@/lib/reverse-songs-server", () => ({ isReverseSongsEnabled: vi.fn() }));

import ContextSwitcherPage, { metadata } from "@/app/context-switcher/page";
import { isReverseSongsEnabled } from "@/lib/reverse-songs-server";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

function resetSlideCookie() {
  document.cookie = "show-slide=; Path=/; Max-Age=0; SameSite=Lax";
  document.cookie = "reverse-songs=; Path=/; Max-Age=0; SameSite=Lax";
}

function hasEnabledCookie(): boolean {
  return /(?:^|;\s*)show-slide=1(?:;|$)/.test(document.cookie);
}

function hasReverseSongsCookie(): boolean {
  return /(?:^|;\s*)reverse-songs=1(?:;|$)/.test(document.cookie);
}

describe("Страница /context-switcher", () => {
  beforeEach(() => {
    resetSlideCookie();
    refreshMock.mockReset();
    vi.mocked(isSlideModeEnabled).mockReturnValue(false);
    vi.mocked(isReverseSongsEnabled).mockReturnValue(false);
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

  it("показывает отдельный переключатель направления фрагментов", () => {
    render(<ContextSwitcherPage />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Направление фрагментов" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Направление фрагментов" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Обычное направление — фрагменты играют с начала",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", {
        name: "Обратное направление — фрагменты играют с конца",
      }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText(
        "Сейчас фрагменты нераскрытых песен играют в обычном направлении — с начала.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("reverse-songs=1")).toBeInTheDocument();
  });

  it("включает обратное направление отдельно от режима показа и выключает его", async () => {
    const user = userEvent.setup();
    render(<ContextSwitcherPage />);

    const ordinary = screen.getByRole("button", {
      name: "Обычное направление — фрагменты играют с начала",
    });
    const reverse = screen.getByRole("button", {
      name: "Обратное направление — фрагменты играют с конца",
    });

    await user.click(reverse);

    expect(hasReverseSongsCookie()).toBe(true);
    expect(hasEnabledCookie()).toBe(false);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(reverse).toHaveAttribute("aria-pressed", "true");
    expect(ordinary).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText(
        "Сейчас фрагменты нераскрытых песен играют в обратном направлении — с конца к началу.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Все задания — показывать сразу",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", {
        name: "Слайд-шоу — показывать задания по одному",
      }),
    ).toHaveAttribute("aria-pressed", "false");

    await user.click(ordinary);

    expect(hasReverseSongsCookie()).toBe(false);
    expect(refreshMock).toHaveBeenCalledTimes(2);
    expect(ordinary).toHaveAttribute("aria-pressed", "true");
    expect(reverse).toHaveAttribute("aria-pressed", "false");
  });

  it("восстанавливает обратное направление из cookie, не меняя режим показа", () => {
    document.cookie = "reverse-songs=1; Path=/";
    vi.mocked(isReverseSongsEnabled).mockReturnValue(true);
    vi.mocked(isSlideModeEnabled).mockReturnValue(true);

    render(<ContextSwitcherPage />);

    expect(
      screen.getByRole("button", {
        name: "Обратное направление — фрагменты играют с конца",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", {
        name: "Слайд-шоу — показывать задания по одному",
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
