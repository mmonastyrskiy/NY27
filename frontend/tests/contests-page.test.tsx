import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchContests: vi.fn() };
});

import ContestsPage from "@/app/contests/page";
import { fetchContests, type ContestSummary } from "@/lib/api";

import { CONTEST_SUMMARY } from "./contest-fixtures";

describe("Страница «Конкурсы»", () => {
  beforeEach(() => {
    vi.mocked(fetchContests).mockReset();
  });

  it("показывает стилизованную карточку конкурса со ссылкой на него", async () => {
    vi.mocked(fetchContests).mockResolvedValue([CONTEST_SUMMARY]);
    const { container } = render(await ContestsPage());

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Год Козы");
    expect(heading).toHaveTextContent("время зимних чудес");
    expect(screen.getByText("2027 · Год Козы")).toBeInTheDocument();
    expect(screen.getByText("Год Козы по восточному календарю")).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 2, name: "Конкурсы сезона" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Первый сезон уже готовится/)).not.toBeInTheDocument();
    expect(screen.queryByText("В подготовке")).not.toBeInTheDocument();

    const card = screen.getByRole("link", {
      name: /Открыть конкурс «Ти – козел\. Крылатые фразы»/,
    });
    expect(card).toHaveAttribute("href", "/contests/ti-cozel");
    expect(card).toHaveTextContent("Конкурс №1 · 11 картинок");
    expect(card).toHaveTextContent("Ти – козел. Крылатые фразы");
    expect(card).toHaveTextContent("Отгадать по картинке");
    expect(card).toHaveTextContent("Скоро");
    expect(card).toHaveTextContent("Открыть конкурс");
    expect(card.querySelector(".season-contest-card__goat")).not.toBeNull();
    expect(card.querySelector(".status-pill")).not.toBeNull();
    expect(container.querySelector(".hero-art__goat")).not.toBeNull();

    expect(screen.getByRole("link", { name: /Открыть первый конкурс/ })).toHaveAttribute(
      "href",
      "/contests/ti-cozel",
    );
    expect(screen.getByRole("link", { name: "Открыть медиатеку" })).toHaveAttribute(
      "href",
      "/media",
    );
    expect(screen.getByRole("link", { name: "О конкурсах" })).toHaveAttribute(
      "href",
      "#contests-season",
    );
    expect(screen.getByText(/Первый конкурс сезона уже на сайте/)).toBeInTheDocument();
    expect(screen.queryByText("Скоро — Открытие приёма работ")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("показывает статус «Открыт» для открытого конкурса", async () => {
    const openContest: ContestSummary = { ...CONTEST_SUMMARY, status: "open" };
    vi.mocked(fetchContests).mockResolvedValue([openContest]);

    render(await ContestsPage());

    const card = screen.getByRole("link", { name: /Открыть конкурс/ });
    expect(card).toHaveTextContent("Открыт");
    expect(card).not.toHaveTextContent("Скоро");
    expect(card.querySelector(".status-pill--open")).not.toBeNull();
  });

  it("показывает notice при ошибке API и не оставляет пустой экран", async () => {
    vi.mocked(fetchContests).mockRejectedValue(new Error("API недоступен"));

    render(await ContestsPage());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Не удалось загрузить конкурсы: API недоступен",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Конкурсы сезона" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Год Козы");
  });

  it("показывает notice, когда конкурсов ещё нет", async () => {
    vi.mocked(fetchContests).mockResolvedValue([]);

    render(await ContestsPage());

    expect(screen.getByText("Первый конкурс появится здесь совсем скоро.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
