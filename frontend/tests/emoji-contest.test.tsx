import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn() };
});

import { EmojiContest } from "@/components/emoji-contest";
import { submitContestAnswer, type AnswerResult, type ContestQuestion } from "@/lib/api";
import { EMOJI_CONTEST_PROGRESS_KEY } from "@/lib/contest-progress";

import { makeContestQuestions, makeEmojiQuestions } from "./contest-fixtures";

const questions = makeEmojiQuestions();
const PROGRESS_KEY = "ny27:emoji:progress";
const FIRST_CONTEST_KEY = "ny27:ti-cozel:progress";

function taskCard(position = 1): HTMLElement {
  return screen
    .getByRole("heading", { name: `Задание №${position}` })
    .closest("li") as HTMLElement;
}

function inputFor(position = 1): HTMLElement {
  return within(taskCard(position)).getByLabelText(
    `Название фильма или мультфильма · загадка №${position}`,
  );
}

describe("Клиентская часть конкурса «Новогоднее кино по смайликам»", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    window.localStorage.clear();
  });

  it("показывает 17 карточек с эмодзи-подсказками, полями и прогрессом", () => {
    render(<EmojiContest questions={questions} />);

    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(screen.getByText("17 загадок с эмодзи")).toBeInTheDocument();

    const progressbar = screen.getByRole("progressbar", { name: "Прогресс конкурса" });
    expect(progressbar).toHaveAttribute("aria-valuemin", "0");
    expect(progressbar).toHaveAttribute("aria-valuemax", "17");
    expect(progressbar).toHaveAttribute("aria-valuenow", "0");
    expect(progressbar).toHaveAttribute("aria-valuetext", "Отгадано 0 из 17");

    expect(screen.getAllByRole("heading", { name: /^Задание №\d+$/ })).toHaveLength(17);
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Задание №17" })).toBeInTheDocument();

    expect(screen.getAllByRole("textbox")).toHaveLength(17);
    expect(screen.getAllByRole("button", { name: "Проверить" })).toHaveLength(17);
    expect(screen.getByLabelText("Название фильма или мультфильма · загадка №1")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Название фильма или мультфильма · загадка №17"),
    ).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText("Ваш вариант")).toHaveLength(17);

    expect(screen.getByText("🎭 🌙")).toBeInTheDocument();
    expect(screen.getByText("🎭 🌙")).not.toHaveAttribute("aria-hidden");
    expect(screen.getByText("👑 ⏳ 🔄")).toBeInTheDocument();

    // Картинок по-прежнему нет — увеличение эмодзи открывает полноэкранную
    // модалку, как и у картинок в «Ти – козле».
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(document.querySelector("img")).toBeNull();
    expect(
      screen.getAllByRole("button", { name: /^Увеличить эмодзи задания №\d+$/ }),
    ).toHaveLength(17);

    expect(screen.getByRole("button", { name: "Сбросить прогресс" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Поздравляем!" })).not.toBeInTheDocument();
  });

  it("при неверном ответе показывает сообщение и даёт повторить, а верный фиксирует", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer)
      .mockResolvedValueOnce({ question_id: "q01", correct: false })
      .mockResolvedValueOnce({
        question_id: "q01",
        correct: true,
        answer: "Тестовое название",
      });

    render(<EmojiContest questions={questions} />);

    const card = taskCard();
    const input = inputFor();
    const button = within(card).getByRole("button", { name: "Проверить" });

    await user.type(input, "неверный вариант");
    await user.click(button);

    expect(await screen.findByText("Пока неверно. Попробуйте ещё раз")).toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(input).toHaveValue("неверный вариант");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "emoji-feedback-q01");
    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(screen.queryByText("Отгадано")).not.toBeInTheDocument();
    expect(submitContestAnswer).toHaveBeenNthCalledWith(
      1,
      "emoji",
      "q01",
      "неверный вариант",
    );
    expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();

    await user.clear(input);
    await user.type(input, "  Тестовое название  ");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("Тестовое название")).toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(input).toHaveValue("Тестовое название");
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 17")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Отгадано 1 из 17",
    );
    expect(submitContestAnswer).toHaveBeenNthCalledWith(
      2,
      "emoji",
      "q01",
      "Тестовое название",
    );
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null");
      expect(stored).toEqual({
        version: 1,
        solved: { q01: "Тестовое название" },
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

    render(<EmojiContest questions={questions} />);

    const card = taskCard();
    const input = inputFor();
    await user.type(input, "ответ{Enter}");

    expect(submitContestAnswer).toHaveBeenCalledWith("emoji", "q01", "ответ");
    const pendingButton = within(card).getByRole("button", { name: "Проверяем…" });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(input).toBeDisabled();

    resolveAnswer({ question_id: "q01", correct: true, answer: "ответ" });

    await waitFor(() => {
      expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    });
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 17")).toBeInTheDocument();
  });

  it("показывает ошибку проверки и оставляет поле доступным", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockRejectedValue(new Error("Сервер недоступен"));

    render(<EmojiContest questions={questions} />);

    const card = taskCard();
    const input = inputFor();
    await user.type(input, "какой-то ответ");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(
      await within(card).findByText("Не удалось проверить ответ: Сервер недоступен"),
    ).toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeEnabled();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "emoji-feedback-q01");
    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
  });

  it("не отправляет пустой ответ и подсказывает, что его нужно ввести", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={questions} />);

    const card = taskCard();
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Введите вариант ответа.")).toBeInTheDocument();
    expect(submitContestAnswer).not.toHaveBeenCalled();
    expect(inputFor()).toBeEnabled();
    expect(inputFor()).toHaveAttribute("aria-invalid", "true");
  });

  it("восстанавливает прогресс из ny27:emoji:progress и игнорирует чужие id", async () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        version: 1,
        solved: { q01: "сохранённое название", q99: "чужой ответ" },
      }),
    );
    window.localStorage.setItem(FIRST_CONTEST_KEY, "прогресс первого конкурса");

    render(<EmojiContest questions={questions} />);

    expect(await screen.findByText("Отгадано 1 из 17")).toBeInTheDocument();
    const card = taskCard();
    expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("сохранённое название")).toBeInTheDocument();
    expect(inputFor()).toBeDisabled();
    expect(inputFor(2)).toBeEnabled();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(window.localStorage.getItem(FIRST_CONTEST_KEY)).toBe("прогресс первого конкурса");

    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null");
      expect(stored).toEqual({ version: 1, solved: { q01: "сохранённое название" } });
    });
  });

  it("игнорирует повреждённый прогресс без падения", async () => {
    window.localStorage.setItem(PROGRESS_KEY, "{не json");

    render(<EmojiContest questions={questions} />);

    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(inputFor()).toBeEnabled();
    await waitFor(() => {
      expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();
    });
  });

  it("переживает недоступный localStorage", () => {
    const getItem = vi
      .spyOn(window.localStorage, "getItem")
      .mockImplementation(() => {
        throw new Error("localStorage недоступен");
      });
    const setItem = vi
      .spyOn(window.localStorage, "setItem")
      .mockImplementation(() => {
        throw new Error("localStorage недоступен");
      });

    expect(() => render(<EmojiContest questions={questions} />)).not.toThrow();
    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(inputFor()).toBeEnabled();
    expect(getItem).toBeDefined();
    expect(setItem).toBeDefined();
  });

  it("не читает localStorage при серверном рендере — без расхождения гидрации", () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ version: 1, solved: { q01: "сохранённое название" } }),
    );

    const html = renderToString(<EmojiContest questions={questions} />);

    expect(html).toContain("Отгадано 0 из 17");
    expect(html).not.toContain("сохранённое название");
  });

  it("показывает поздравление при 17/17 и сбрасывает прогресс после подтверждения", async () => {
    const user = userEvent.setup();
    const solved = Object.fromEntries(
      questions.map((question, index) => [question.id, `название ${index + 1}`]),
    );
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ version: 1, solved }),
    );
    window.localStorage.setItem(FIRST_CONTEST_KEY, "прогресс первого конкурса");
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    render(<EmojiContest questions={questions} />);

    expect(await screen.findByText("Отгадано 17 из 17")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поздравляем!" })).toBeInTheDocument();
    expect(screen.getByText(/Вы отгадали все 17 загадок с эмодзи/)).toBeInTheDocument();
    expect(screen.getAllByText("Отгадано")).toHaveLength(17);
    expect(window.localStorage.getItem(EMOJI_CONTEST_PROGRESS_KEY)).not.toBeNull();

    const resetButton = screen.getByRole("button", { name: "Сбросить прогресс" });
    await user.click(resetButton);

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Отгадано 17 из 17")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поздравляем!" })).toBeInTheDocument();

    await user.click(resetButton);

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Поздравляем!" })).not.toBeInTheDocument();
    expect(screen.queryByText("Отгадано")).not.toBeInTheDocument();
    expect(inputFor()).toBeEnabled();
    expect(inputFor()).toHaveValue("");
    await waitFor(() => {
      expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();
    });
    expect(window.localStorage.getItem(FIRST_CONTEST_KEY)).toBe("прогресс первого конкурса");
    confirmSpy.mockRestore();
  });

  it("показывает только задания emoji-формата и пропускает image-данные", () => {
    const mixed = [
      ...makeContestQuestions(2),
      ...makeEmojiQuestions(17),
    ] as unknown as ContestQuestion[];

    render(<EmojiContest questions={mixed} />);

    expect(screen.getByText("Отгадано 0 из 17")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(17);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Задание №17" })).toBeInTheDocument();
    expect(screen.queryByText("Пока неверно. Попробуйте ещё раз")).not.toBeInTheDocument();
  });

  it("не активирует пустой набор заданий", () => {
    render(<EmojiContest questions={[]} />);

    expect(screen.getByText("Отгадано 0 из 0")).toBeInTheDocument();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryByRole("progressbar")).toBeInTheDocument();
  });
});
