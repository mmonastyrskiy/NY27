import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchContestQuestions: vi.fn() };
});
vi.mock("@/lib/slide-mode-server", () => ({ isSlideModeEnabled: vi.fn() }));

import TiCozelContestPage, { metadata } from "@/app/contests/ti-cozel/page";
import { ApiError, fetchContestQuestions } from "@/lib/api";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

import { makeContestQuestions } from "./contest-fixtures";

describe("Страница конкурса «Ти – козел. Крылатые фразы»", () => {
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
      absolute: "Ти – козел. Крылатые фразы · NY27",
    });
  });

  it("показывает шапку, прогресс и все 11 карточек заданий", async () => {
    const questions = makeContestQuestions();
    vi.mocked(fetchContestQuestions).mockResolvedValue(questions);

    render(await TiCozelContestPage());

    expect(fetchContestQuestions).toHaveBeenCalledWith("ti-cozel");
    expect(
      screen.getByRole("heading", { level: 1, name: "Ти – козел. Крылатые фразы" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Конкурс №1 · Год Козы 2027")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Все конкурсы" })).toHaveAttribute(
      "href",
      "/contests",
    );
    expect(screen.getByRole("link", { name: "Режим показа" })).toHaveAttribute(
      "href",
      "/context-switcher",
    );
    expect(screen.getByText("Отгадать по картинке · 11 картинок")).toBeInTheDocument();
    expect(screen.getByText(/Впишите крылатую фразу/)).toBeInTheDocument();
    expect(screen.getByText("Отгадано 0 из 11")).toBeInTheDocument();

    const progressbar = screen.getByRole("progressbar", { name: "Прогресс конкурса" });
    expect(progressbar).toHaveAttribute("aria-valuemin", "0");
    expect(progressbar).toHaveAttribute("aria-valuemax", "11");
    expect(progressbar).toHaveAttribute("aria-valuenow", "0");

    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(11);
    expect(images[0]).toHaveAttribute("alt", "Картинка задания №1");
    expect(images[0]).toHaveAttribute(
      "src",
      "http://localhost:8000/api/v1/media/photo/ti-cozel/1.jpg",
    );
    expect(images[10]).toHaveAttribute("alt", "Картинка задания №11");

    expect(screen.getAllByRole("textbox")).toHaveLength(11);
    expect(screen.getByLabelText("Ваш вариант · картинка №1")).toBeInTheDocument();
    expect(screen.getByLabelText("Ваш вариант · картинка №11")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Проверить" })).toHaveLength(11);
    expect(screen.getByRole("button", { name: "Сбросить прогресс" })).toBeInTheDocument();
    expect(screen.queryByText("Поздравляем!")).not.toBeInTheDocument();
  });

  it("по cookie show-slide=1 показывает одно задание и переключает его кнопками", async () => {
    vi.mocked(isSlideModeEnabled).mockReturnValue(true);
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeContestQuestions(3));
    const user = userEvent.setup();

    render(await TiCozelContestPage());

    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Задание №2" })).not.toBeInTheDocument();
    expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "← Назад" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Задание №1" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByText("Задание 2 из 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "← Назад" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Далее →" }));
    expect(screen.getByRole("heading", { name: "Задание №3" })).toBeInTheDocument();
    expect(screen.getByText("Задание 3 из 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Далее →" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "← Назад" }));
    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    expect(screen.getByText("Задание 2 из 3")).toBeInTheDocument();
  });

  it("RANDOM_ORDER=1 в слайд-шоу перемешивает задания, сохраняя их id и прогресс", async () => {
    vi.mocked(isSlideModeEnabled).mockReturnValue(true);
    vi.stubEnv("RANDOM_ORDER", "1");
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeContestQuestions(3));
    const user = userEvent.setup();

    render(await TiCozelContestPage());

    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Задание №1" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Ваш вариант · картинка №2")).toBeInTheDocument();
    expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Далее →" }));
    expect(screen.getByRole("heading", { name: "Задание №3" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Далее →" }));
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Далее →" })).toBeDisabled();
  });

  it("показывает «Конкурс скоро откроется» при 409 contest_not_ready", async () => {
    vi.mocked(fetchContestQuestions).mockRejectedValue(
      new ApiError("Конкурс ещё не готов", 409, "contest_not_ready"),
    );

    render(await TiCozelContestPage());

    expect(
      screen.getByRole("heading", { level: 2, name: "Конкурс скоро откроется" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Ти – козел. Крылатые фразы" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("показывает понятную ошибку API вместо пустого экрана", async () => {
    vi.mocked(fetchContestQuestions).mockRejectedValue(new Error("API недоступен"));

    render(await TiCozelContestPage());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Не удалось загрузить конкурс: API недоступен",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Ти – козел. Крылатые фразы" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
