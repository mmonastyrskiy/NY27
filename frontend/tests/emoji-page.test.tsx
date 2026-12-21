import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchContestQuestions: vi.fn() };
});
vi.mock("@/lib/slide-mode-server", () => ({ isSlideModeEnabled: vi.fn() }));

import EmojiContestPage, { metadata } from "@/app/contests/emoji/page";
import { ApiError, fetchContestQuestions } from "@/lib/api";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

import { makeContestQuestions, makeEmojiQuestions } from "./contest-fixtures";

describe("Страница конкурса «Новогоднее кино по смайликам»", () => {
  beforeEach(() => {
    vi.mocked(fetchContestQuestions).mockReset();
    vi.mocked(isSlideModeEnabled).mockReturnValue(false);
    vi.stubEnv("RANDOM_ORDER", "0");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("задаёт заголовок страницы", () => {
    expect(metadata.title).toEqual({
      absolute: "Новогоднее кино по смайликам · NY27",
    });
  });

  it("показывает шапку, правило, прогресс и 17 карточек заданий", async () => {
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeEmojiQuestions());

    render(await EmojiContestPage());

    expect(fetchContestQuestions).toHaveBeenCalledWith("emoji");
    expect(
      screen.getByRole("heading", { level: 1, name: "Новогоднее кино по смайликам" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Конкурс №2 · Год Козы 2027")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Все конкурсы" })).toHaveAttribute(
      "href",
      "/contests",
    );
    expect(screen.getByRole("link", { name: "Режим показа" })).toHaveAttribute(
      "href",
      "/context-switcher",
    );
    expect(
      screen.getByText(
        "Угадать по смайликам название новогоднего кино или мультфильмов · 17 загадок",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Посмотрите на эмодзи и впишите название фильма или мультфильма — ответ проверится сразу.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(screen.getByText("17 загадок с эмодзи")).toBeInTheDocument();

    const progressbar = screen.getByRole("progressbar", { name: "Прогресс конкурса" });
    expect(progressbar).toHaveAttribute("aria-valuemin", "0");
    expect(progressbar).toHaveAttribute("aria-valuemax", "17");
    expect(progressbar).toHaveAttribute("aria-valuenow", "0");

    expect(screen.getAllByRole("textbox")).toHaveLength(17);
    expect(screen.getAllByRole("button", { name: "Проверить" })).toHaveLength(17);
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Задание №17" })).toBeInTheDocument();
    expect(screen.getByText("🎭 🌙")).toBeInTheDocument();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Конкурс скоро откроется" })).not.toBeInTheDocument();
  });

  it("по cookie show-slide=1 показывает одну загадку и переключает задания", async () => {
    vi.mocked(isSlideModeEnabled).mockReturnValue(true);
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeEmojiQuestions(3));
    const user = userEvent.setup();

    render(await EmojiContestPage());

    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByText("🎭 🌙")).toBeInTheDocument();
    expect(screen.queryByText("❄️ 👴")).not.toBeInTheDocument();
    expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "← Назад" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(screen.getByText("❄️ 👴")).toBeInTheDocument();
    expect(screen.queryByText("🎭 🌙")).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByText("Задание 2 из 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "← Назад" }));
    expect(screen.getByText("🎭 🌙")).toBeInTheDocument();
    expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();
  });

  it("RANDOM_ORDER=1 в слайд-шоу меняет порядок загадок", async () => {
    vi.mocked(isSlideModeEnabled).mockReturnValue(true);
    vi.stubEnv("RANDOM_ORDER", "1");
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeEmojiQuestions(3));

    render(await EmojiContestPage());

    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    expect(screen.getByText("❄️ 👴")).toBeInTheDocument();
    expect(screen.queryByText("🎭 🌙")).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("показывает «Конкурс скоро откроется» при 409 contest_not_ready", async () => {
    vi.mocked(fetchContestQuestions).mockRejectedValue(
      new ApiError("Конкурс ещё не готов", 409, "contest_not_ready"),
    );

    render(await EmojiContestPage());

    expect(
      screen.getByRole("heading", { level: 2, name: "Конкурс скоро откроется" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Новогоднее кино по смайликам" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Мы уже готовим эмодзи-подсказки/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("показывает понятную ошибку API вместо пустого экрана", async () => {
    vi.mocked(fetchContestQuestions).mockRejectedValue(new Error("API недоступен"));

    render(await EmojiContestPage());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Не удалось загрузить конкурс: API недоступен",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Новогоднее кино по смайликам" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("не рендерит клиентскую часть, пока нет данных", async () => {
    vi.mocked(fetchContestQuestions).mockResolvedValue([]);

    render(await EmojiContestPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Новогоднее кино по смайликам" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Угадать по смайликам название новогоднего кино или мультфильмов")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("не активируется на данных image-формата", async () => {
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeContestQuestions());

    render(await EmojiContestPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Новогоднее кино по смайликам" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    // У страницы нет картинок и кнопок увеличения — только шапка и текст.
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(within(document.body).queryByText(/картинка/)).not.toBeInTheDocument();
  });
});
