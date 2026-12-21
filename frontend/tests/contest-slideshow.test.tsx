import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn() };
});

import { EmojiContest } from "@/components/emoji-contest";
import { TiCozelContest } from "@/components/ti-cozel-contest";
import { submitContestAnswer } from "@/lib/api";

import { makeContestQuestions, makeEmojiQuestions } from "./contest-fixtures";

describe("Слайд-шоу конкурса", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
  });

  it("сохраняет решённое задание и общий прогресс при переключении заданий", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockResolvedValue({
      question_id: "q01",
      correct: true,
      answer: "Карнавальная ночь",
    });

    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);

    const firstInput = screen.getByLabelText(
      "Название фильма или мультфильма · загадка №1",
    );
    await user.type(firstInput, "карнавальная ночь");
    await user.click(screen.getByRole("button", { name: "Проверить" }));

    expect(await screen.findByText("Отгадано")).toBeInTheDocument();
    expect(screen.getByText("Отгадано 1 из 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Далее →" }));
    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    expect(screen.getByText("Отгадано 1 из 3")).toBeInTheDocument();
    expect(screen.queryByText("Карнавальная ночь")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "← Назад" }));
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(screen.getByText("Отгадано")).toBeInTheDocument();
    expect(screen.getByLabelText("Название фильма или мультфильма · загадка №1")).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 3")).toBeInTheDocument();
  });

  it("при переходе на следующее задание закрывает открытый лайтбокс картинки", async () => {
    const user = userEvent.setup();

    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    await user.click(
      screen.getByRole("button", { name: "Увеличить картинку задания №1" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
  });
});
