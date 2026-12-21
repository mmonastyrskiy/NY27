import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, fetchContestQuestions: vi.fn() };
});

import TiCozelContestPage, { metadata } from "@/app/contests/ti-cozel/page";
import { ApiError, fetchContestQuestions } from "@/lib/api";

import { makeContestQuestions } from "./contest-fixtures";

describe("Страница конкурса «Ти – козел. Крылатые фразы»", () => {
  beforeEach(() => {
    vi.mocked(fetchContestQuestions).mockReset();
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
