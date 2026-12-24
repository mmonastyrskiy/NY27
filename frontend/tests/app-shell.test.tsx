import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ pathname: "/contests" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ refresh: vi.fn() }),
}));

import { AppShell } from "@/components/app-shell";
import { SIDEBAR_STORAGE_KEY } from "@/lib/sidebar";

function renderShell() {
  return render(
    <AppShell>
      <div data-testid="page-content">Содержимое страницы</div>
    </AppShell>,
  );
}

describe("Боковое меню и оболочка приложения", () => {
  beforeEach(() => {
    navigation.pathname = "/contests";
  });

  it("показывает четыре пункта меню с корректными маршрутами", () => {
    renderShell();

    const nav = screen.getByRole("navigation", { name: "Разделы сайта" });
    const links = within(nav).getAllByRole("link");

    expect(links).toHaveLength(4);
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Медиатека",
      "Конкурсы",
      "Караоке",
      "Снежный шар",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/media",
      "/contests",
      "/karaoke",
      "/snow-globe",
    ]);
    expect(screen.getByTestId("page-content")).toBeInTheDocument();
  });

  it("делает пункт «Караоке» активным и закрывает мобильный drawer", async () => {
    const user = userEvent.setup();
    navigation.pathname = "/karaoke";
    renderShell();

    expect(screen.getByRole("link", { name: "Караоке" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Конкурсы" })).not.toHaveAttribute("aria-current");

    await user.click(screen.getByRole("button", { name: "Открыть меню" }));
    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-mobile-open", "true");
    await user.click(screen.getByRole("link", { name: "Караоке" }));
    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-mobile-open", "false");
  });

  it("делает пункт «Снежный шар» активным и закрывает мобильный drawer", async () => {
    const user = userEvent.setup();
    navigation.pathname = "/snow-globe";
    renderShell();

    expect(screen.getByRole("link", { name: "Снежный шар" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Конкурсы" })).not.toHaveAttribute("aria-current");

    await user.click(screen.getByRole("button", { name: "Открыть меню" }));
    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-mobile-open", "true");
    await user.click(screen.getByRole("link", { name: "Снежный шар" }));
    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-mobile-open", "false");
  });

  it("выделяет активный пункт в соответствии с текущим маршрутом", () => {
    navigation.pathname = "/media";
    renderShell();

    expect(screen.getByRole("link", { name: "Медиатека" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Конкурсы" })).not.toHaveAttribute("aria-current");
  });

  it("считает вложенный маршрут активным", () => {
    navigation.pathname = "/media/photo/42";
    renderShell();

    expect(screen.getByRole("link", { name: "Медиатека" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Конкурсы" })).not.toHaveAttribute("aria-current");
  });

  it("оставляет активным пункт «Конкурсы» на странице конкурса", () => {
    navigation.pathname = "/contests/ti-cozel";
    renderShell();

    expect(screen.getByRole("link", { name: "Конкурсы" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Медиатека" })).not.toHaveAttribute("aria-current");
  });

  it("сворачивается, показывает тултипы и сохраняет состояние в localStorage", async () => {
    const user = userEvent.setup();
    renderShell();

    const sidebar = document.getElementById("app-sidebar");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");

    const collapseButton = screen.getByRole("button", { name: "Свернуть меню" });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");
    await user.click(collapseButton);

    expect(sidebar).toHaveAttribute("data-collapsed", "true");
    expect(document.documentElement).toHaveAttribute("data-sidebar", "collapsed");
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("collapsed");

    const media = screen.getByRole("link", { name: "Медиатека" });
    expect(media).toHaveAttribute("data-tooltip", "Медиатека");
    expect(media).toHaveAttribute("title", "Медиатека");
    expect(screen.getByText("Медиатека", { selector: ".sidebar__label" })).toHaveAttribute(
      "aria-hidden",
      "true",
    );

    const expandButton = screen.getByRole("button", { name: "Развернуть меню" });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    await user.click(expandButton);

    expect(sidebar).toHaveAttribute("data-collapsed", "false");
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("expanded");
    expect(document.documentElement).toHaveAttribute("data-sidebar", "expanded");
  });

  it("восстанавливает свёрнутое состояние из localStorage", async () => {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed");
    renderShell();

    const sidebar = document.getElementById("app-sidebar");
    await waitFor(() => expect(sidebar).toHaveAttribute("data-collapsed", "true"));
    expect(document.documentElement).toHaveAttribute("data-sidebar", "collapsed");
    expect(screen.getByRole("button", { name: "Развернуть меню" })).toBeInTheDocument();
    // Название пункта остаётся доступным для скринридера в свёрнутом состоянии.
    expect(screen.getByRole("link", { name: "Медиатека" })).toBeInTheDocument();
  });

  it("по умолчанию меню развёрнуто", () => {
    renderShell();

    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByRole("button", { name: "Свернуть меню" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("на мобильных открывает drawer с оверлеем и закрывает его по оверлею", async () => {
    const user = userEvent.setup();
    renderShell();

    const sidebar = document.getElementById("app-sidebar");
    expect(sidebar).toHaveAttribute("data-mobile-open", "false");

    const openButton = screen.getByRole("button", { name: "Открыть меню" });
    expect(openButton).toHaveAttribute("aria-expanded", "false");
    await user.click(openButton);

    expect(sidebar).toHaveAttribute("data-mobile-open", "true");
    expect(openButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Закрыть меню" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Закрыть боковое меню" }),
    );

    await user.click(screen.getByRole("button", { name: "Закрыть меню" }));

    expect(sidebar).toHaveAttribute("data-mobile-open", "false");
    expect(screen.queryByRole("button", { name: "Закрыть меню" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(openButton);
  });

  it("закрывает drawer по Escape и по клику на пункт меню", async () => {
    const user = userEvent.setup();
    renderShell();

    const openButton = screen.getByRole("button", { name: "Открыть меню" });

    await user.click(openButton);
    await user.keyboard("{Escape}");
    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-mobile-open", "false");

    await user.click(openButton);
    await user.click(screen.getByRole("link", { name: "Медиатека" }));
    expect(document.getElementById("app-sidebar")).toHaveAttribute("data-mobile-open", "false");
    expect(screen.queryByRole("button", { name: "Закрыть меню" })).not.toBeInTheDocument();
  });
});
