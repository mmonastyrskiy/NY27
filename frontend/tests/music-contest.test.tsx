import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn(), revealContestAnswer: vi.fn() };
});

import { MusicContest } from "@/components/music-contest";
import {
  mediaUrl,
  revealContestAnswer,
  submitContestAnswer,
  type AnswerResult,
  type ContestQuestion,
} from "@/lib/api";
import { MUSIC_CONTEST_PROGRESS_KEY } from "@/lib/contest-progress";

import { makeContestQuestions, makeEmojiQuestions, makeMusicQuestions } from "./contest-fixtures";

const questions = makeMusicQuestions();
const PROGRESS_KEY = "ny27:music:progress";
const FIRST_CONTEST_KEY = "ny27:ti-cozel:progress";
const SECOND_CONTEST_KEY = "ny27:emoji:progress";

function taskCard(position = 1): HTMLElement {
  return screen
    .getByRole("heading", { name: `Мелодия №${position}` })
    .closest("li") as HTMLElement;
}

function inputFor(position = 1): HTMLElement {
  return within(taskCard(position)).getByLabelText(
    `Название песни · мелодия №${position}`,
  );
}

describe("Клиентская часть музыкального конкурса", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    vi.mocked(revealContestAnswer).mockReset();
    vi.mocked(revealContestAnswer).mockImplementation(async (_slug, questionId) => ({
      question_id: questionId,
      answer: "сохранённое название",
    }));
    window.localStorage.clear();
  });

  it("показывает 16 нейтральных карточек с плеером, полями и прогрессом", () => {
    render(<MusicContest questions={questions} />);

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
    expect(screen.getByRole("heading", { name: "Мелодия №1" })).toHaveAttribute(
      "title",
      "Мелодия №1",
    );

    expect(screen.getAllByRole("textbox")).toHaveLength(16);
    expect(screen.getAllByRole("button", { name: "Проверить" })).toHaveLength(16);
    expect(screen.getByLabelText("Название песни · мелодия №1")).toBeInTheDocument();
    expect(screen.getByLabelText("Название песни · мелодия №16")).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText("Ваш вариант")).toHaveLength(16);

    expect(document.querySelectorAll(".music-card")).toHaveLength(16);
    expect(document.querySelectorAll(".music-card__meta")).toHaveLength(0);
    expect(document.querySelectorAll("time")).toHaveLength(0);
    expect(screen.queryByText("1.mp3")).not.toBeInTheDocument();
    expect(screen.queryByText("meee-lodiya")).not.toBeInTheDocument();
    expect(screen.queryByTitle("1.mp3")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Увеличить/ })).not.toBeInTheDocument();

    const audioElements = document.querySelectorAll("audio");
    expect(audioElements).toHaveLength(16);
    audioElements.forEach((audio, index) => {
      expect(audio.getAttribute("src")).toBe(mediaUrl(questions[index].audio));
      expect(audio.autoplay).toBe(false);
      expect(audio.hasAttribute("autoplay")).toBe(false);
    });

    const feedback = document.getElementById("music-feedback-q01");
    expect(feedback).toHaveAttribute("aria-live", "polite");
    expect(feedback).toHaveAttribute("aria-atomic", "true");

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
        answer: "Тестовая песня",
      });

    render(<MusicContest questions={questions} />);

    const card = taskCard();
    const input = inputFor();
    const button = within(card).getByRole("button", { name: "Проверить" });

    await user.type(input, "неверный вариант");
    await user.click(button);

    expect(await screen.findByText("Пока неверно. Попробуйте ещё раз")).toBeInTheDocument();
    expect(within(card).queryByText(/Исполнитель:/)).not.toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(input).toHaveValue("неверный вариант");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "music-feedback-q01");
    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
    expect(screen.queryByText("Отгадано")).not.toBeInTheDocument();
    expect(submitContestAnswer).toHaveBeenNthCalledWith(1, "music", "q01", "неверный вариант");
    expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();

    await user.clear(input);
    await user.type(input, "  Тестовая песня  ");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("Тестовая песня")).toBeInTheDocument();
    expect(within(card).queryByText(/Исполнитель:/)).not.toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(input).toHaveValue("Тестовая песня");
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 16")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Отгадано 1 из 16",
    );
    expect(submitContestAnswer).toHaveBeenNthCalledWith(2, "music", "q01", "Тестовая песня");
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null");
      expect(stored).toEqual({
        version: 1,
        solved: { q01: "Тестовая песня" },
      });
    });
  });

  it("показывает исполнителя после верного ответа, не записывая его в поле", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockResolvedValue({
      question_id: "q01",
      correct: true,
      answer: "Last Christmas",
      artist: "Wham!",
    });

    render(<MusicContest questions={questions} />);

    const card = taskCard(1);
    expect(within(card).queryByText(/Исполнитель:/)).not.toBeInTheDocument();

    await user.type(inputFor(1), "last christmas");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("Last Christmas")).toBeInTheDocument();
    expect(within(card).getByText("Исполнитель: Wham!")).toBeInTheDocument();
    expect(inputFor(1)).toHaveValue("Last Christmas");
    expect(inputFor(1)).toBeDisabled();
    expect(revealContestAnswer).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null")).toEqual({
        version: 1,
        solved: { q01: "Last Christmas" },
        artists: { q01: "Wham!" },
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

    render(<MusicContest questions={questions} />);

    const card = taskCard();
    const input = inputFor();
    await user.type(input, "ответ{Enter}");

    expect(submitContestAnswer).toHaveBeenCalledWith("music", "q01", "ответ");
    const pendingButton = within(card).getByRole("button", { name: "Проверяем…" });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(input).toBeDisabled();

    resolveAnswer({ question_id: "q01", correct: true, answer: "ответ" });

    await waitFor(() => {
      expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    });
    expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
    expect(screen.getByText("Отгадано 1 из 16")).toBeInTheDocument();
  });

  it("показывает ошибку проверки и оставляет поле доступным", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockRejectedValue(new Error("Сервер недоступен"));

    render(<MusicContest questions={questions} />);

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
    expect(input).toHaveAttribute("aria-describedby", "music-feedback-q01");
    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
  });

  it("не отправляет пустой ответ и подсказывает, что его нужно ввести", async () => {
    const user = userEvent.setup();
    render(<MusicContest questions={questions} />);

    const card = taskCard();
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Введите вариант ответа.")).toBeInTheDocument();
    expect(submitContestAnswer).not.toHaveBeenCalled();
    expect(inputFor()).toBeEnabled();
    expect(inputFor()).toHaveAttribute("aria-invalid", "true");
  });

  it("восстанавливает прогресс из ny27:music:progress и игнорирует чужие id", async () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        version: 1,
        solved: { q01: "сохранённое название", q99: "чужой ответ" },
        artists: { q01: "Сохранённый исполнитель", q99: "Чужой исполнитель" },
      }),
    );
    window.localStorage.setItem(FIRST_CONTEST_KEY, "прогресс первого конкурса");
    window.localStorage.setItem(SECOND_CONTEST_KEY, "прогресс второго конкурса");

    render(<MusicContest questions={questions} />);

    expect(await screen.findByText("Отгадано 1 из 16")).toBeInTheDocument();
    const card = taskCard();
    expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("сохранённое название")).toBeInTheDocument();
    expect(within(card).getByText("Исполнитель: Сохранённый исполнитель")).toBeInTheDocument();
    expect(revealContestAnswer).not.toHaveBeenCalled();
    expect(inputFor()).toBeDisabled();
    expect(inputFor(2)).toBeEnabled();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(window.localStorage.getItem(FIRST_CONTEST_KEY)).toBe("прогресс первого конкурса");
    expect(window.localStorage.getItem(SECOND_CONTEST_KEY)).toBe(
      "прогресс второго конкурса",
    );

    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null");
      expect(stored).toEqual({
        version: 1,
        solved: { q01: "сохранённое название" },
        artists: { q01: "Сохранённый исполнитель" },
      });
    });
  });

  it("дозапрашивает исполнителей для старого прогресса без artists", async () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        version: 1,
        solved: { q01: "сохранённое название", q02: "второе название" },
      }),
    );
    vi.mocked(revealContestAnswer).mockImplementation(async (_slug, questionId) => ({
      question_id: questionId,
      answer: questionId === "q01" ? "сохранённое название" : "второе название",
      artist: questionId === "q01" ? "Восстановленный исполнитель" : "Второй исполнитель",
    }));

    render(<MusicContest questions={questions} />);

    const card = taskCard(1);
    expect(
      await within(card).findByText("Исполнитель: Восстановленный исполнитель"),
    ).toBeInTheDocument();
    expect(within(card).getByText("Отгадано")).toBeInTheDocument();
    expect(within(card).getByText("сохранённое название")).toBeInTheDocument();
    expect(
      within(card).queryByText("Ответ раскрыт — прогресс не засчитан"),
    ).not.toBeInTheDocument();
    expect(
      await within(taskCard(2)).findByText("Исполнитель: Второй исполнитель"),
    ).toBeInTheDocument();
    expect(within(taskCard(2)).getByText("Отгадано")).toBeInTheDocument();
    expect(within(taskCard(2)).queryByText(/раскрыт/i)).not.toBeInTheDocument();
    expect(screen.getByText("Отгадано 2 из 16")).toBeInTheDocument();
    expect(revealContestAnswer).toHaveBeenCalledTimes(2);
    expect(revealContestAnswer).toHaveBeenCalledWith("music", "q01");
    expect(revealContestAnswer).toHaveBeenCalledWith("music", "q02");
    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null")).toEqual({
        version: 1,
        solved: { q01: "сохранённое название", q02: "второе название" },
        artists: {
          q01: "Восстановленный исполнитель",
          q02: "Второй исполнитель",
        },
      });
    });
  });

  it("хранит исполнителей по question.id при одинаковых названиях", async () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        version: 1,
        solved: {
          q02: "Новогодняя",
          q05: "Новогодняя",
          q07: "Новогодняя",
        },
        artists: {
          q02: "Дилижанс",
          q05: "Верка Сердючка",
          q07: "Детский хор «Великан»",
        },
      }),
    );

    render(<MusicContest questions={questions} />);

    expect(
      await within(taskCard(2)).findByText("Исполнитель: Дилижанс"),
    ).toBeInTheDocument();
    expect(
      within(taskCard(5)).getByText("Исполнитель: Верка Сердючка"),
    ).toBeInTheDocument();
    expect(
      within(taskCard(7)).getByText("Исполнитель: Детский хор «Великан»"),
    ).toBeInTheDocument();
    expect(screen.getByText("Отгадано 3 из 16")).toBeInTheDocument();
    expect(revealContestAnswer).not.toHaveBeenCalled();
  });

  it("игнорирует повреждённый прогресс без падения", async () => {
    window.localStorage.setItem(PROGRESS_KEY, "{не json");

    render(<MusicContest questions={questions} />);

    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
    expect(inputFor()).toBeEnabled();
    await waitFor(() => {
      expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();
    });
  });

  it("переживает недоступный localStorage", () => {
    const getItem = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("localStorage недоступен");
    });
    const setItem = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("localStorage недоступен");
    });

    expect(() => render(<MusicContest questions={questions} />)).not.toThrow();
    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
    expect(inputFor()).toBeEnabled();
    expect(getItem).toBeDefined();
    expect(setItem).toBeDefined();
  });

  it("не читает localStorage при серверном рендере — без расхождения гидрации", () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ version: 1, solved: { q01: "сохранённое название" } }),
    );

    const html = renderToString(<MusicContest questions={questions} />);

    expect(html).toContain("Отгадано 0 из 16");
    expect(html).not.toContain("сохранённое название");
  });

  it("показывает поздравление при 16/16 и сбрасывает прогресс после подтверждения", async () => {
    const user = userEvent.setup();
    const solved = Object.fromEntries(
      questions.map((question, index) => [question.id, `название ${index + 1}`]),
    );
    const artists = Object.fromEntries(
      questions.map((question, index) => [question.id, `исполнитель ${index + 1}`]),
    );
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ version: 1, solved, artists }),
    );
    window.localStorage.setItem(FIRST_CONTEST_KEY, "прогресс первого конкурса");
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    render(<MusicContest questions={questions} />);

    expect(await screen.findByText("Отгадано 16 из 16")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поздравляем!" })).toBeInTheDocument();
    expect(
      screen.getByText("Вы угадали все 16 песен. Конкурс пройден!"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Отгадано")).toHaveLength(16);
    expect(screen.getAllByText(/^Исполнитель:/)).toHaveLength(16);
    expect(within(taskCard(1)).getByText("Исполнитель: исполнитель 1")).toBeInTheDocument();
    expect(window.localStorage.getItem(MUSIC_CONTEST_PROGRESS_KEY)).not.toBeNull();

    const resetButton = screen.getByRole("button", { name: "Сбросить прогресс" });
    await user.click(resetButton);

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Отгадано 16 из 16")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поздравляем!" })).toBeInTheDocument();

    await user.click(resetButton);

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Отгадано 0 из 16")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Поздравляем!" })).not.toBeInTheDocument();
    expect(screen.queryByText("Отгадано")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Исполнитель:/)).not.toBeInTheDocument();
    expect(inputFor()).toBeEnabled();
    expect(inputFor()).toHaveValue("");
    await waitFor(() => {
      expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();
    });
    expect(window.localStorage.getItem(FIRST_CONTEST_KEY)).toBe("прогресс первого конкурса");
    confirmSpy.mockRestore();
  });

  it("показывает только задания music-формата и пропускает данные image/emoji", () => {
    const mixed = [
      ...makeContestQuestions(2),
      ...makeEmojiQuestions(2),
      ...makeMusicQuestions(16),
    ] as unknown as ContestQuestion[];

    render(<MusicContest questions={mixed} />);

    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(16);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Мелодия №16" })).toBeInTheDocument();
    expect(screen.queryByText("Задание №1")).not.toBeInTheDocument();
    expect(screen.queryByText("🎭 🌙")).not.toBeInTheDocument();
  });

  it("не активирует пустой набор и данные других форматов", () => {
    const { container, rerender } = render(<MusicContest questions={[]} />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    const foreign = [
      ...makeContestQuestions(2),
      ...makeEmojiQuestions(2),
    ] as unknown as ContestQuestion[];
    rerender(<MusicContest questions={foreign} />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("в каждой карточке есть кнопки фрагментов 3с, 7с, 15с, и клик запускает её аудио", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    render(<MusicContest questions={questions} />);

    for (let position = 1; position <= questions.length; position += 1) {
      const card = taskCard(position);
      const group = within(card).getByRole("group", { name: "Прослушать фрагмент" });
      expect(
        within(group)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual(["3с", "7с", "15с"]);
      for (const seconds of [3, 7, 15]) {
        expect(
          within(group).getByRole("button", {
            name: `Воспроизвести фрагмент ${seconds}с из „Мелодия №${position}“`,
          }),
        ).toBeInTheDocument();
      }
    }
    expect(
      screen.getAllByRole("button", { name: /^Воспроизвести фрагмент/ }),
    ).toHaveLength(questions.length * 3);

    const firstCard = taskCard(1);
    const firstAudio = firstCard.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(firstAudio, "currentTime", {
      configurable: true,
      writable: true,
      value: 12,
    });
    const button3 = within(firstCard).getByRole("button", {
      name: "Воспроизвести фрагмент 3с из „Мелодия №1“",
    });

    await user.click(button3);

    expect(firstAudio.currentTime).toBe(0);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(button3).toHaveAttribute("aria-pressed", "true");
    expect(within(firstCard).getByText("Играет фрагмент 3с")).toBeInTheDocument();
    expect(
      within(taskCard(2)).getByRole("button", {
        name: "Воспроизвести фрагмент 3с из „Мелодия №2“",
      }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Отгадано 0 из 16")).toBeInTheDocument();
  });

  it("оставляет кнопки фрагментов после отгаданного задания, не меняя прогресс", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockResolvedValueOnce({
      question_id: "q01",
      correct: true,
      answer: "Тестовая песня",
    });
    render(<MusicContest questions={questions} />);
    const card = taskCard(1);

    await user.type(inputFor(1), "тестовая песня");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Отгадано")).toBeInTheDocument();
    const group = within(card).getByRole("group", { name: "Прослушать фрагмент" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["3с", "7с", "15с"]);
    expect(
      within(group).getByRole("button", {
        name: "Воспроизвести фрагмент 15с из „Мелодия №1“",
      }),
    ).toBeEnabled();
    expect(screen.getByText("Отгадано 1 из 16")).toBeInTheDocument();
  });

  it("в слайд-шоу переключение задания останавливает фрагмент и не оставляет активную кнопку", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    render(<MusicContest questions={questions.slice(0, 2)} slideshow />);
    const firstCard = taskCard(1);
    const firstAudio = firstCard.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(firstAudio, "currentTime", {
      configurable: true,
      writable: true,
      value: 0,
    });
    const button3 = within(firstCard).getByRole("button", {
      name: "Воспроизвести фрагмент 3с из „Мелодия №1“",
    });

    await user.click(button3);
    fireEvent.play(firstAudio);
    expect(button3).toHaveAttribute("aria-pressed", "true");
    expect(within(firstCard).getByText("Играет фрагмент 3с")).toBeInTheDocument();

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Мелодия №2" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Мелодия №1" })).not.toBeInTheDocument();
    const secondGroup = within(taskCard(2)).getByRole("group", {
      name: "Прослушать фрагмент",
    });
    for (const button of within(secondGroup).getAllByRole("button")) {
      expect(button).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
  });

  it("при обратном направлении после верного ответа автозапускает обычный трек с начала", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.mocked(submitContestAnswer).mockResolvedValueOnce({
      question_id: "q01",
      correct: true,
      answer: "Тестовая песня",
    });
    render(<MusicContest questions={questions.slice(0, 2)} reverseSongs />);

    const card = taskCard(1);
    expect(
      within(card).getByRole("button", {
        name: "Воспроизвести фрагмент 3с наоборот из „Мелодия №1“",
      }),
    ).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    await user.type(inputFor(1), "тестовая песня");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));

    expect(await within(card).findByText("Отгадано")).toBeInTheDocument();
    await waitFor(() => {
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });
    const audio = card.querySelector("audio") as HTMLAudioElement;
    expect(audio.currentTime).toBe(0);
    expect(
      within(card).getByRole("button", {
        name: "Воспроизвести фрагмент 3с из „Мелодия №1“",
      }),
    ).toBeInTheDocument();
    expect(
      within(card).queryByRole("button", {
        name: "Воспроизвести фрагмент 3с наоборот из „Мелодия №1“",
      }),
    ).not.toBeInTheDocument();
    expect(
      within(taskCard(2)).getByRole("button", {
        name: "Воспроизвести фрагмент 3с наоборот из „Мелодия №2“",
      }),
    ).toBeInTheDocument();
    fireEvent.play(audio);
    expect(
      within(card).getByRole("button", { name: "Пауза „Мелодия №1“" }),
    ).toBeInTheDocument();
  });

  it("при обратном направлении успешное раскрытие ответа автозапускает обычный трек", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.mocked(revealContestAnswer).mockResolvedValueOnce({
      question_id: "q01",
      answer: "Раскрытая песня",
    });
    render(
      <MusicContest questions={questions.slice(0, 2)} reverseSongs skipRevealConfirm />,
    );

    const card = taskCard(1);
    await user.click(
      within(card).getByRole("button", { name: "Показать ответ к заданию №1" }),
    );

    expect(await within(card).findByText(/Ответ раскрыт/)).toBeInTheDocument();
    await waitFor(() => {
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });
    expect(
      within(card).getByRole("button", {
        name: "Воспроизвести фрагмент 3с из „Мелодия №1“",
      }),
    ).toBeInTheDocument();
  });

  it("не автозапускает уже отгаданную при загрузке песню и возвращает реверс после сброса", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ version: 1, solved: { q01: "Сохранённая песня" } }),
    );
    render(<MusicContest questions={questions.slice(0, 2)} reverseSongs />);

    expect(await screen.findByText("Отгадано 1 из 2")).toBeInTheDocument();
    expect(
      within(taskCard(1)).getByRole("button", {
        name: "Воспроизвести фрагмент 3с из „Мелодия №1“",
      }),
    ).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Сбросить прогресс" }));

    expect(screen.getByText("Отгадано 0 из 2")).toBeInTheDocument();
    expect(
      within(taskCard(1)).getByRole("button", {
        name: "Воспроизвести фрагмент 3с наоборот из „Мелодия №1“",
      }),
    ).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("неверный ответ при обратном направлении не запускает трек", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.mocked(submitContestAnswer).mockResolvedValueOnce({
      question_id: "q01",
      correct: false,
    });
    render(<MusicContest questions={questions.slice(0, 2)} reverseSongs />);

    await user.type(inputFor(1), "неверно");
    await user.click(
      within(taskCard(1)).getByRole("button", { name: "Проверить" }),
    );

    expect(await screen.findByText("Пока неверно. Попробуйте ещё раз")).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(
      within(taskCard(1)).getByRole("button", {
        name: "Воспроизвести фрагмент 3с наоборот из „Мелодия №1“",
      }),
    ).toBeInTheDocument();
  });

  it("без обратного направления после ответа автозапуска нет", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.mocked(submitContestAnswer).mockResolvedValueOnce({
      question_id: "q01",
      correct: true,
      answer: "Тестовая песня",
    });
    render(<MusicContest questions={questions.slice(0, 2)} />);

    await user.type(inputFor(1), "тестовая песня");
    await user.click(
      within(taskCard(1)).getByRole("button", { name: "Проверить" }),
    );

    expect(await within(taskCard(1)).findByText("Отгадано")).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
});
