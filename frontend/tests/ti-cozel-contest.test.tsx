import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn() };
});

import { TiCozelContest } from "@/components/ti-cozel-contest";
import { submitContestAnswer, type AnswerResult } from "@/lib/api";
import { CONTEST_PROGRESS_KEY } from "@/lib/contest-progress";

import { makeContestQuestions } from "./contest-fixtures";

const questions = makeContestQuestions();

function taskCard(position = 1): HTMLElement {
  return screen
    .getByRole("heading", { name: `Задание №${position}` })
    .closest("li") as HTMLElement;
}

describe("Клиентская часть конкурса «Ти – козел. Крылатые фразы»", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    window.localStorage.clear();
  });

  it("при неверном ответе показывает сообщение и даёт повторить, а верный фиксирует", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer)
      .mockResolvedValueOnce({ question_id: "q01", correct: false })
      .mockResolvedValueOnce({
        question_id: "q01",
        correct: true,
        answer: "тестовая крылатая фраза",
      });

    render(<TiCozelContest questions={questions} />);

    const card = taskCard();
    const input = within(card).getByLabelText("Ваш вариант · картинка №1");
    const button = within(card).getByRole("button", { name: "Проверить" });

    await user.type(input, "неверный вариант");
    await user.click(button);

    expect(await screen.findByText("Пока неверно. Попробуйте ещё раз")).toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(input).toHaveValue("неверный вариант");
    expect(screen.getByText("Отгадано 0 из 11")).toBeInTheDocument();
    expect(screen.queryByText("Отгадано")).not.toBeInTheDocument();
    expect(submitContestAnswer).toHaveBeenNthCalledWith(
      1,
      "ti-cozel",
      "q01",
      "неверный вариант",
    );
    expect(window.localStorage.getItem(CONTEST_PROGRESS_KEY)).toBeNull();

    await user.clear(input);
    await user.type(input, "  Тестовая крылатая фраза  ");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("тестовая крылатая фраза")).toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(input).toHaveValue("тестовая крылатая фраза");
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 11")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(submitContestAnswer).toHaveBeenNthCalledWith(
      2,
      "ti-cozel",
      "q01",
      "Тестовая крылатая фраза",
    );
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(CONTEST_PROGRESS_KEY) ?? "null");
      expect(stored).toEqual({
        version: 1,
        solved: { q01: "тестовая крылатая фраза" },
      });
    });
  });

  it("отправляет ответ по Enter и показывает состояние отправки", async () => {
    const user = userEvent.setup();
    let resolveAnswer!: (value: AnswerResult) => void;
    vi.mocked(submitContestAnswer).mockReturnValue(
      new Promise<AnswerResult>((resolve) => {
        resolveAnswer = resolve;
      }),
    );

    render(<TiCozelContest questions={questions} />);

    const card = taskCard();
    const input = within(card).getByLabelText("Ваш вариант · картинка №1");
    await user.type(input, "ответ{Enter}");

    expect(submitContestAnswer).toHaveBeenCalledWith("ti-cozel", "q01", "ответ");
    const pendingButton = within(card).getByRole("button", { name: "Проверяем…" });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(input).toBeDisabled();

    resolveAnswer({ question_id: "q01", correct: true, answer: "ответ" });

    await waitFor(() => {
      expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    });
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 11")).toBeInTheDocument();
  });

  it("показывает ошибку проверки и оставляет поле доступным", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockRejectedValue(new Error("Сервер недоступен"));

    render(<TiCozelContest questions={questions} />);

    const card = taskCard();
    const input = within(card).getByLabelText("Ваш вариант · картинка №1");
    await user.type(input, "какой-то ответ");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(
      await within(card).findByText("Не удалось проверить ответ: Сервер недоступен"),
    ).toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeEnabled();
    expect(screen.getByText("Отгадано 0 из 11")).toBeInTheDocument();
  });

  it("не отправляет пустой ответ и подсказывает, что его нужно ввести", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    const card = taskCard();
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Введите вариант ответа.")).toBeInTheDocument();
    expect(submitContestAnswer).not.toHaveBeenCalled();
    expect(within(card).getByLabelText("Ваш вариант · картинка №1")).toBeEnabled();
  });

  it("восстанавливает прогресс из localStorage и игнорирует чужие id", async () => {
    window.localStorage.setItem(
      CONTEST_PROGRESS_KEY,
      JSON.stringify({
        version: 1,
        solved: { q01: "сохранённая фраза", q99: "чужой ответ" },
      }),
    );

    render(<TiCozelContest questions={questions} />);

    expect(await screen.findByText("Отгадано 1 из 11")).toBeInTheDocument();
    const card = taskCard();
    expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("сохранённая фраза")).toBeInTheDocument();
    expect(within(card).getByLabelText("Ваш вариант · картинка №1")).toBeDisabled();
    expect(screen.getByLabelText("Ваш вариант · картинка №2")).toBeEnabled();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");

    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(CONTEST_PROGRESS_KEY) ?? "null");
      expect(stored).toEqual({ version: 1, solved: { q01: "сохранённая фраза" } });
    });
  });

  it("игнорирует повреждённый прогресс без падения", async () => {
    window.localStorage.setItem(CONTEST_PROGRESS_KEY, "{не json");

    render(<TiCozelContest questions={questions} />);

    expect(screen.getByText("Отгадано 0 из 11")).toBeInTheDocument();
    expect(screen.getByLabelText("Ваш вариант · картинка №1")).toBeEnabled();
    await waitFor(() => {
      expect(window.localStorage.getItem(CONTEST_PROGRESS_KEY)).toBeNull();
    });
  });

  it("не читает localStorage при серверном рендере — без расхождения гидрации", () => {
    window.localStorage.setItem(
      CONTEST_PROGRESS_KEY,
      JSON.stringify({ version: 1, solved: { q01: "сохранённая фраза" } }),
    );

    const html = renderToString(<TiCozelContest questions={questions} />);

    expect(html).toContain("Отгадано 0 из 11");
    expect(html).not.toContain("сохранённая фраза");
  });

  it("показывает поздравление при 11/11 и сбрасывает прогресс после подтверждения", async () => {
    const user = userEvent.setup();
    const solved = Object.fromEntries(
      questions.map((question, index) => [question.id, `фраза ${index + 1}`]),
    );
    window.localStorage.setItem(
      CONTEST_PROGRESS_KEY,
      JSON.stringify({ version: 1, solved }),
    );
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    render(<TiCozelContest questions={questions} />);

    expect(await screen.findByText("Отгадано 11 из 11")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поздравляем!" })).toBeInTheDocument();
    expect(screen.getByText(/Вы отгадали все 11 крылатых фраз/)).toBeInTheDocument();
    expect(screen.getAllByText("Отгадано")).toHaveLength(11);

    const resetButton = screen.getByRole("button", { name: "Сбросить прогресс" });
    await user.click(resetButton);

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Отгадано 11 из 11")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поздравляем!" })).toBeInTheDocument();

    await user.click(resetButton);

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Отгадано 0 из 11")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Поздравляем!" })).not.toBeInTheDocument();
    expect(screen.queryByText("Отгадано")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Ваш вариант · картинка №1")).toBeEnabled();
    expect(screen.getByLabelText("Ваш вариант · картинка №1")).toHaveValue("");
    await waitFor(() => {
      expect(window.localStorage.getItem(CONTEST_PROGRESS_KEY)).toBeNull();
    });
    confirmSpy.mockRestore();
  });
});
