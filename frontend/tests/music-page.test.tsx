import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchContestQuestions: vi.fn() };
});

import MusicContestPage, { metadata } from "@/app/contests/music/page";
import {
  ApiError,
  fetchContestQuestions,
  mediaUrl,
  type ContestQuestion,
} from "@/lib/api";

import { makeContestQuestions, makeEmojiQuestions, makeMusicQuestions } from "./contest-fixtures";

describe("Страница музыкального конкурса", () => {
  beforeEach(() => {
    vi.mocked(fetchContestQuestions).mockReset();
  });

  it("задаёт заголовок страницы", () => {
    expect(metadata.title).toEqual({ absolute: "Угадай МЕЕЕ-лодию · NY27" });
  });

  it("показывает шапку, правило, прогресс и 16 нейтральных карточек", async () => {
    const questions = makeMusicQuestions();
    vi.mocked(fetchContestQuestions).mockResolvedValue(questions);

    const { container } = render(await MusicContestPage());

    expect(fetchContestQuestions).toHaveBeenCalledWith("music");
    expect(
      screen.getByRole("heading", { level: 1, name: "Угадай МЕЕЕ-лодию" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Конкурс №3 · Год Козы 2027")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Все конкурсы" })).toHaveAttribute(
      "href",
      "/contests",
    );
    expect(screen.getByText("Угадать песню по мелодии · 16 песен")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Послушайте трек и впишите название песни — ответ проверится сразу. Достаточно названия, исполнителя указывать не обязательно.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
    expect(screen.getByText("16 песен")).toBeInTheDocument();

    const progressbar = screen.getByRole("progressbar", { name: "Прогресс конкурса" });
    expect(progressbar).toHaveAttribute("aria-valuemin", "0");
    expect(progressbar).toHaveAttribute("aria-valuemax", "16");
    expect(progressbar).toHaveAttribute("aria-valuenow", "0");
    expect(progressbar).toHaveAttribute("aria-valuetext", "Отгадано 0 из 16");

    expect(screen.getAllByRole("heading", { name: /^Мелодия №\d+$/ })).toHaveLength(16);
    expect(screen.getByRole("heading", { name: "Мелодия №1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Мелодия №16" })).toBeInTheDocument();

    expect(screen.getAllByRole("textbox")).toHaveLength(16);
    expect(screen.getAllByRole("button", { name: "Проверить" })).toHaveLength(16);
    expect(screen.getByLabelText("Название песни · мелодия №1")).toBeInTheDocument();
    expect(screen.getByLabelText("Название песни · мелодия №16")).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText("Ваш вариант")).toHaveLength(16);

    expect(document.querySelectorAll(".music-card")).toHaveLength(16);
    expect(document.querySelectorAll("audio")).toHaveLength(16);
    const firstAudio = container.querySelector("audio");
    expect(firstAudio).not.toBeNull();
    expect(firstAudio?.getAttribute("src")).toBe(mediaUrl(questions[0].audio));
    expect(firstAudio?.autoplay).toBe(false);
    expect(firstAudio?.hasAttribute("autoplay")).toBe(false);

    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.queryByText("1.mp3")).not.toBeInTheDocument();
    expect(screen.queryByText("meee-lodiya")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Конкурс скоро откроется" }),
    ).not.toBeInTheDocument();
  });

  it("показывает «Конкурс скоро откроется» при 409 contest_not_ready", async () => {
    vi.mocked(fetchContestQuestions).mockRejectedValue(
      new ApiError("Конкурс ещё не готов", 409, "contest_not_ready"),
    );

    render(await MusicContestPage());

    expect(
      screen.getByRole("heading", { level: 2, name: "Конкурс скоро откроется" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Угадай МЕЕЕ-лодию" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/готовим плейлист и задания/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("показывает понятную ошибку API вместо пустого экрана", async () => {
    vi.mocked(fetchContestQuestions).mockRejectedValue(new Error("API недоступен"));

    render(await MusicContestPage());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Не удалось загрузить конкурс: API недоступен",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Угадай МЕЕЕ-лодию" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("не рендерит клиентскую часть, пока нет данных", async () => {
    vi.mocked(fetchContestQuestions).mockResolvedValue([]);

    render(await MusicContestPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Угадай МЕЕЕ-лодию" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Угадать песню по мелодии")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("не активируется на данных image- и emoji-форматов", async () => {
    const mixed = [
      ...makeContestQuestions(2),
      ...makeEmojiQuestions(2),
    ] as unknown as ContestQuestion[];
    vi.mocked(fetchContestQuestions).mockResolvedValue(mixed);

    render(await MusicContestPage());

    expect(screen.getByText("Угадать песню по мелодии")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(document.querySelectorAll(".music-card")).toHaveLength(0);
  });
});
