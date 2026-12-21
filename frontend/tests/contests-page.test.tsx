import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchContests: vi.fn() };
});

import ContestsPage from "@/app/contests/page";
import { fetchContests, type ContestSummary } from "@/lib/api";

import {
  CONTEST_SUMMARY,
  EMOJI_CONTEST_SUMMARY,
  MUSIC_CONTEST_SUMMARY,
} from "./contest-fixtures";

describe("Страница «Конкурсы»", () => {
  beforeEach(() => {
    vi.mocked(fetchContests).mockReset();
  });

  it("показывает три карточки сезона со ссылками, номерами и форматами", async () => {
    vi.mocked(fetchContests).mockResolvedValue([
      CONTEST_SUMMARY,
      EMOJI_CONTEST_SUMMARY,
      MUSIC_CONTEST_SUMMARY,
    ]);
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

    const imageCard = screen.getByRole("link", {
      name: /Открыть конкурс «Ти – козел\. Крылатые фразы»/,
    });
    expect(imageCard).toHaveAttribute("href", "/contests/ti-cozel");
    expect(imageCard).toHaveTextContent("Конкурс №1 · 11 картинок");
    expect(imageCard).toHaveTextContent("Ти – козел. Крылатые фразы");
    expect(imageCard).toHaveTextContent("Отгадать по картинке");
    expect(imageCard).toHaveTextContent("Скоро");
    expect(imageCard).toHaveTextContent("Открыть конкурс");
    expect(imageCard.querySelector(".season-contest-card__goat")).not.toBeNull();
    expect(imageCard.querySelector(".status-pill")).not.toBeNull();
    expect(imageCard.className).not.toContain("season-contest-card--emoji");
    expect(imageCard.className).not.toContain("season-contest-card--music");

    const emojiCard = screen.getByRole("link", {
      name: /Открыть конкурс «Новогоднее кино по смайликам»/,
    });
    expect(emojiCard).toHaveAttribute("href", "/contests/emoji");
    expect(emojiCard).toHaveTextContent("Конкурс №2 · 17 загадок с эмодзи");
    expect(emojiCard).toHaveTextContent("Новогоднее кино по смайликам");
    expect(emojiCard).toHaveTextContent(
      "Угадать по смайликам название новогоднего кино или мультфильмов",
    );
    expect(emojiCard).toHaveTextContent("Открыт");
    expect(emojiCard.className).toContain("season-contest-card--emoji");
    expect(emojiCard.querySelector(".season-contest-card__goat")).toBeNull();
    expect(emojiCard.querySelector(".season-contest-card__emoji")).not.toBeNull();
    expect(emojiCard.querySelector(".season-contest-card__art")).toHaveAttribute(
      "aria-hidden",
      "true",
    );

    const musicCard = screen.getByRole("link", {
      name: /Открыть конкурс «Угадай МЕЕЕ-лодию»/,
    });
    expect(musicCard).toHaveAttribute("href", "/contests/music");
    expect(musicCard).toHaveTextContent("Конкурс №3 · 16 песен");
    expect(musicCard).toHaveTextContent("Угадай МЕЕЕ-лодию");
    expect(musicCard).toHaveTextContent("Угадать песню по мелодии");
    expect(musicCard).toHaveTextContent("Скоро");
    expect(musicCard.className).toContain("season-contest-card--music");
    expect(musicCard.querySelector(".season-contest-card__goat")).toBeNull();
    expect(musicCard.querySelector(".season-contest-card__emoji")).toBeNull();
    expect(musicCard.querySelector(".season-contest-card__vinyl")).not.toBeNull();
    expect(musicCard.querySelector("img")).toBeNull();
    expect(musicCard.querySelector("audio")).toBeNull();
    expect(musicCard.querySelector(".season-contest-card__art")).toHaveAttribute(
      "aria-hidden",
      "true",
    );

    expect(container.querySelector(".hero-art__goat")).not.toBeNull();

    expect(screen.getByRole("link", { name: /Открыть третий конкурс/ })).toHaveAttribute(
      "href",
      "/contests/music",
    );
    expect(screen.queryByRole("link", { name: /Открыть второй конкурс/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Первый конкурс" })).toHaveAttribute(
      "href",
      "/contests/ti-cozel",
    );
    expect(screen.getByRole("link", { name: "Второй конкурс" })).toHaveAttribute(
      "href",
      "/contests/emoji",
    );
    expect(screen.getByRole("link", { name: "Медиатека" })).toHaveAttribute(
      "href",
      "/media",
    );
    expect(screen.getByRole("link", { name: "О конкурсах" })).toHaveAttribute(
      "href",
      "#contests-season",
    );
    expect(
      screen.getByText(
        "В сезоне три конкурса: крылатые фразы по картинкам, новогоднее кино по эмодзи и песни по мелодии. А в медиатеке по-прежнему можно сохранить любимые зимние фото и видео.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/В сезоне два конкурса/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Первый конкурс сезона уже на сайте"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/только первый/)).not.toBeInTheDocument();
    expect(screen.queryByText("Открыть первый конкурс")).not.toBeInTheDocument();

    expect(screen.getByText("3 конкурса")).toBeInTheDocument();
    expect(
      screen.getByText("11 картинок, 17 загадок с эмодзи и 16 песен"),
    ).toBeInTheDocument();

    expect(screen.queryByText("Скоро — Открытие приёма работ")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("не обещает третий конкурс, если API вернул только два", async () => {
    vi.mocked(fetchContests).mockResolvedValue([CONTEST_SUMMARY, EMOJI_CONTEST_SUMMARY]);

    render(await ContestsPage());

    expect(screen.getByRole("link", { name: /Открыть второй конкурс/ })).toHaveAttribute(
      "href",
      "/contests/emoji",
    );
    expect(
      screen.queryByRole("link", { name: /Открыть третий конкурс/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Второй конкурс" })).not.toBeInTheDocument();
    expect(screen.queryByText(/В сезоне три конкурса/)).not.toBeInTheDocument();
    expect(screen.getByText(/В сезоне два конкурса/)).toBeInTheDocument();
    expect(screen.getByText("2 конкурса")).toBeInTheDocument();
    expect(screen.getByText("11 картинок и 17 загадок с эмодзи")).toBeInTheDocument();
  });

  it("берёт slug музыкального конкурса для CTA из API", async () => {
    const renamedMusicContest: ContestSummary = {
      ...MUSIC_CONTEST_SUMMARY,
      slug: "songs",
    };
    vi.mocked(fetchContests).mockResolvedValue([
      CONTEST_SUMMARY,
      EMOJI_CONTEST_SUMMARY,
      renamedMusicContest,
    ]);

    render(await ContestsPage());

    expect(screen.getByRole("link", { name: /Открыть третий конкурс/ })).toHaveAttribute(
      "href",
      "/contests/songs",
    );
  });

  it("берёт номер карточки из contest.number, а не из индекса в списке", async () => {
    const emojiWithNumber: ContestSummary = { ...EMOJI_CONTEST_SUMMARY, number: 7 };
    const imageWithNumber: ContestSummary = { ...CONTEST_SUMMARY, number: 3 };
    vi.mocked(fetchContests).mockResolvedValue([emojiWithNumber, imageWithNumber]);

    render(await ContestsPage());

    expect(screen.getByText(/Конкурс №7 · 17 загадок с эмодзи/)).toBeInTheDocument();
    expect(screen.getByText(/Конкурс №3 · 11 картинок/)).toBeInTheDocument();
  });

  it("показывает статус «Открыт» для открытого конкурса", async () => {
    const openContest: ContestSummary = { ...CONTEST_SUMMARY, status: "open" };
    vi.mocked(fetchContests).mockResolvedValue([openContest]);

    render(await ContestsPage());

    const card = screen.getByRole("link", { name: /Открыть конкурс/ });
    expect(card).toHaveTextContent("Открыт");
    expect(card).not.toHaveTextContent("Скоро");
    expect(card.querySelector(".status-pill--open")).not.toBeNull();
    expect(within(card).getByText(/Конкурс №1/)).toBeInTheDocument();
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
    const facts = screen.getByRole("list", { name: "Зимний сезон 2027" });
    expect(within(facts).getByText("Первый конкурс")).toBeInTheDocument();
    expect(within(facts).getByText("Конкурсы сезона уже на сайте")).toBeInTheDocument();
  });

  it("показывает notice, когда конкурсов ещё нет", async () => {
    vi.mocked(fetchContests).mockResolvedValue([]);

    render(await ContestsPage());

    expect(screen.getByText("Первый конкурс появится здесь совсем скоро.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const facts = screen.getByRole("list", { name: "Зимний сезон 2027" });
    expect(within(facts).getByText("Первый конкурс")).toBeInTheDocument();
    expect(within(facts).getByText("Конкурсы сезона уже на сайте")).toBeInTheDocument();
  });
});
