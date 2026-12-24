import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    submitContestAnswer: vi.fn(),
    revealContestAnswer: vi.fn(),
  };
});

import { EmojiContest } from "@/components/emoji-contest";
import { MusicContest } from "@/components/music-contest";
import { TiCozelContest } from "@/components/ti-cozel-contest";
import {
  revealContestAnswer,
  submitContestAnswer,
  type AnswerResult,
  type RevealAnswerResult,
} from "@/lib/api";

import {
  makeContestQuestions,
  makeEmojiQuestions,
  makeMusicQuestions,
} from "./contest-fixtures";

type FormatKey = "image" | "emoji" | "music";

const FORMATS: ReadonlyArray<{ format: FormatKey; slug: string }> = [
  { format: "image", slug: "ti-cozel" },
  { format: "emoji", slug: "emoji" },
  { format: "music", slug: "music" },
];

const PROGRESS_KEY: Record<FormatKey, string> = {
  image: "ny27:ti-cozel:progress",
  emoji: "ny27:emoji:progress",
  music: "ny27:music:progress",
};

const REVEAL_WARNING =
  "Правильный ответ будет вписан в поле и заблокирует его. Это действие не засчитывается как отгаданное.";
const REVEAL_STATUS = "Ответ раскрыт — прогресс не засчитан";

function canonicalFor(questionId: string): string {
  return `Канон ${questionId}`;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderContest(
  format: FormatKey,
  options: { slideshow?: boolean; skipRevealConfirm?: boolean } = {},
) {
  const { slideshow = false, skipRevealConfirm = false } = options;
  if (format === "image") {
    return render(
      <TiCozelContest
        questions={makeContestQuestions(3)}
        slideshow={slideshow}
        skipRevealConfirm={skipRevealConfirm}
      />,
    );
  }
  if (format === "emoji") {
    return render(
      <EmojiContest
        questions={makeEmojiQuestions(3)}
        slideshow={slideshow}
        skipRevealConfirm={skipRevealConfirm}
      />,
    );
  }
  return render(
    <MusicContest
      questions={makeMusicQuestions(3)}
      slideshow={slideshow}
      skipRevealConfirm={skipRevealConfirm}
    />,
  );
}

function taskCard(format: FormatKey, position: number): HTMLElement {
  const heading = format === "music" ? `Мелодия №${position}` : `Задание №${position}`;
  return screen.getByRole("heading", { name: heading }).closest("li") as HTMLElement;
}

function inputFor(format: FormatKey, position: number): HTMLInputElement {
  if (format === "image") {
    return within(taskCard(format, position)).getByLabelText(
      `Ваш вариант · картинка №${position}`,
    );
  }
  if (format === "emoji") {
    return within(taskCard(format, position)).getByLabelText(
      `Название фильма или мультфильма · загадка №${position}`,
    );
  }
  return within(taskCard(format, position)).getByLabelText(
    `Название песни · мелодия №${position}`,
  );
}

function revealTrigger(position: number): HTMLElement {
  return screen.getByRole("button", { name: `Показать ответ к заданию №${position}` });
}

describe("Раскрытие правильного ответа во всех конкурсах", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    vi.mocked(revealContestAnswer).mockReset();
    vi.mocked(revealContestAnswer).mockImplementation(async (_slug, questionId) => ({
      question_id: questionId,
      answer: canonicalFor(questionId),
    }));
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    window.localStorage.clear();
  });

  it.each(FORMATS)(
    "$slug: кнопка раскрытия есть у каждой нерешённой карточки и названа с номером",
    ({ format }) => {
      renderContest(format);

      const triggers = screen.getAllByRole("button", {
        name: /^Показать ответ к заданию №\d+$/,
      });
      expect(triggers).toHaveLength(3);
      for (const [index, trigger] of triggers.entries()) {
        expect(trigger).toHaveAccessibleName(`Показать ответ к заданию №${index + 1}`);
        expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
        expect(trigger).toHaveTextContent("Показать ответ");
        expect(trigger).toBeEnabled();
      }
    },
  );

  it.each(FORMATS)("$slug: уже решённое задание не показывает кнопку раскрытия", async ({ format }) => {
    window.localStorage.setItem(
      PROGRESS_KEY[format],
      JSON.stringify({ version: 1, solved: { q01: "Сохранённый ответ" } }),
    );
    renderContest(format);

    expect(await screen.findByText("Отгадано 1 из 3")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Показать ответ к заданию №1" }),
    ).not.toBeInTheDocument();
    expect(revealTrigger(2)).toBeInTheDocument();
  });

  it.each(FORMATS)(
    "$slug: клик по умолчанию открывает диалог без запроса и без показа ответа",
    async ({ format }) => {
      const user = userEvent.setup();
      renderContest(format);
      const input = inputFor(format, 1);

      await user.click(revealTrigger(1));

      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      const dialog = screen.getByRole("dialog", { name: "Показать ответ к заданию №1?" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(dialog).toHaveAccessibleDescription(REVEAL_WARNING);
      expect(within(dialog).getByText(REVEAL_WARNING)).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Отмена" })).toHaveFocus();
      expect(within(dialog).getByRole("button", { name: "Показать ответ" })).toBeInTheDocument();
      expect(
        within(dialog).getByRole("button", { name: "Закрыть окно подтверждения" }),
      ).toBeInTheDocument();
      expect(document.body.style.overflow).toBe("hidden");
      expect(revealContestAnswer).not.toHaveBeenCalled();
      expect(input).toHaveValue("");
      expect(screen.queryByText(REVEAL_STATUS)).not.toBeInTheDocument();
      expect(screen.queryByText(canonicalFor("q01"))).not.toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: "Отмена" }));
    },
  );

  it("открыт максимум один общий диалог подтверждения", async () => {
    const user = userEvent.setup();
    renderContest("emoji");

    await user.click(revealTrigger(1));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Показать ответ к заданию №1?");

    await user.click(revealTrigger(2));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Показать ответ к заданию №1?");
    expect(revealContestAnswer).not.toHaveBeenCalled();
  });

  it.each(["cancel", "escape", "backdrop", "close"] as const)(
    "закрытие подтверждения (%s) не отправляет запрос и возвращает фокус",
    async (mode) => {
      const user = userEvent.setup();
      renderContest("emoji");
      const trigger = revealTrigger(1);

      await user.click(trigger);
      const dialog = screen.getByRole("dialog");

      if (mode === "cancel") {
        await user.click(within(dialog).getByRole("button", { name: "Отмена" }));
      } else if (mode === "escape") {
        await user.keyboard("{Escape}");
      } else if (mode === "backdrop") {
        const backdrop = document.querySelector(".answer-reveal__backdrop");
        expect(backdrop).not.toBeNull();
        await user.click(backdrop as HTMLElement);
      } else {
        await user.click(
          within(dialog).getByRole("button", { name: "Закрыть окно подтверждения" }),
        );
      }

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(revealContestAnswer).not.toHaveBeenCalled();
      expect(document.body.style.overflow).toBe("");
      expect(document.activeElement).toBe(trigger);
      expect(inputFor("emoji", 1)).toHaveValue("");
      expect(inputFor("emoji", 1)).toBeEnabled();
      expect(trigger).toBeEnabled();
    },
  );

  it("удерживает Tab и Shift+Tab внутри диалога подтверждения", async () => {
    const user = userEvent.setup();
    renderContest("emoji");
    await user.click(revealTrigger(1));

    const dialog = screen.getByRole("dialog");
    const cancel = within(dialog).getByRole("button", { name: "Отмена" });
    const confirm = within(dialog).getByRole("button", { name: "Показать ответ" });
    const close = within(dialog).getByRole("button", { name: "Закрыть окно подтверждения" });
    expect(document.activeElement).toBe(cancel);

    await user.tab({ shift: true });
    expect(document.activeElement).toBe(close);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(confirm);
    await user.tab();
    expect(document.activeElement).toBe(close);
    await user.tab();
    expect(document.activeElement).toBe(cancel);
    await user.tab();
    expect(document.activeElement).toBe(confirm);
  });

  it.each(FORMATS)(
    "$slug: подтверждение показывает загрузку и раскрывает канон без зачёта прогресса",
    async ({ format, slug }) => {
      const user = userEvent.setup();
      const pending = deferred<RevealAnswerResult>();
      vi.mocked(revealContestAnswer).mockReturnValue(pending.promise);
      renderContest(format);

      const card = taskCard(format, 1);
      const input = inputFor(format, 1);
      await user.type(input, "черновой вариант");
      await user.click(revealTrigger(1));
      const dialog = screen.getByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Показать ответ" }));

      expect(revealContestAnswer).toHaveBeenCalledTimes(1);
      expect(revealContestAnswer).toHaveBeenCalledWith(slug, "q01");
      const loadingButton = within(dialog).getByRole("button", { name: "Раскрываем…" });
      expect(loadingButton).toBeDisabled();
      expect(loadingButton).toHaveAttribute("aria-busy", "true");
      expect(dialog).toBeInTheDocument();
      expect(input).toHaveValue("черновой вариант");

      await user.click(loadingButton);
      fireEvent.submit(input.closest("form") as HTMLFormElement);
      expect(revealContestAnswer).toHaveBeenCalledTimes(1);
      expect(submitContestAnswer).not.toHaveBeenCalled();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();

      await act(async () => {
        pending.resolve({ question_id: "q01", answer: canonicalFor("q01") });
        await pending.promise;
      });

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(input).toHaveValue(canonicalFor("q01"));
      expect(input).toBeDisabled();
      expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
      expect(
        screen.queryByRole("button", { name: "Показать ответ к заданию №1" }),
      ).not.toBeInTheDocument();
      expect(within(card).queryByText("Отгадано")).not.toBeInTheDocument();
      expect(within(card).queryByText("черновой вариант")).not.toBeInTheDocument();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
      expect(screen.queryByRole("heading", { name: "Поздравляем!" })).not.toBeInTheDocument();
      expect(window.localStorage.getItem(PROGRESS_KEY[format])).toBeNull();
      expect(window.localStorage.length).toBe(0);

      const status = within(card).getByRole("status");
      expect(status).toHaveTextContent(REVEAL_STATUS);
      expect(status).toHaveTextContent(canonicalFor("q01"));
      expect(status).toHaveAttribute("aria-live", "polite");
      expect(status).toHaveAttribute("tabindex", "-1");
      expect(document.activeElement).toBe(status);

      // Принудительная отправка формы/Enter после раскрытия ничего не засчитывает.
      fireEvent.submit(input.closest("form") as HTMLFormElement);
      fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
      await user.click(within(card).getByRole("button", { name: "Проверить" }));
      expect(submitContestAnswer).not.toHaveBeenCalled();
      expect(input).toHaveValue(canonicalFor("q01"));
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
      expect(window.localStorage.length).toBe(0);
    },
  );

  it.each(FORMATS)(
    "$slug: после раскрытия показывает исполнителя только у music",
    async ({ format }) => {
      const user = userEvent.setup();
      vi.mocked(revealContestAnswer).mockResolvedValueOnce({
        question_id: "q01",
        answer: canonicalFor("q01"),
        ...(format === "music" ? { artist: "Wham!" } : {}),
      });
      renderContest(format, { skipRevealConfirm: true });

      await user.click(revealTrigger(1));

      const card = taskCard(format, 1);
      await waitFor(() => {
        expect(within(card).getByRole("status")).toHaveTextContent(canonicalFor("q01"));
      });
      const status = within(card).getByRole("status");
      if (format === "music") {
        expect(status).toHaveTextContent("Исполнитель: Wham!");
      } else {
        expect(status).not.toHaveTextContent("Исполнитель");
      }
      expect(window.localStorage.getItem(PROGRESS_KEY[format])).toBeNull();
    },
  );

  it.each(FORMATS)(
    "$slug: ошибка остаётся в диалоге, задание можно раскрыть повторно",
    async ({ format }) => {
      const user = userEvent.setup();
      vi.mocked(revealContestAnswer).mockRejectedValueOnce(new Error("Сервер недоступен"));
      renderContest(format);
      const input = inputFor(format, 1);

      await user.click(revealTrigger(1));
      const dialog = screen.getByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Показать ответ" }));

      const alert = await within(dialog).findByRole("alert");
      expect(alert).toHaveTextContent("Не удалось раскрыть ответ: Сервер недоступен");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      const retry = within(dialog).getByRole("button", { name: "Показать ответ" });
      expect(retry).toBeEnabled();
      expect(retry).not.toHaveAttribute("aria-busy");
      expect(revealTrigger(1)).toBeEnabled();
      expect(input).toHaveValue("");
      expect(screen.queryByText(REVEAL_STATUS)).not.toBeInTheDocument();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();

      await user.click(retry);
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(revealContestAnswer).toHaveBeenCalledTimes(2);
      expect(input).toHaveValue(canonicalFor("q01"));
      expect(input).toBeDisabled();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
      expect(window.localStorage.length).toBe(0);
    },
  );

  it.each(FORMATS)(
    "$slug: skipRevealConfirm сразу вызывает API, без диалога и с тем же результатом",
    async ({ format, slug }) => {
      const user = userEvent.setup();
      const pending = deferred<RevealAnswerResult>();
      vi.mocked(revealContestAnswer).mockReturnValue(pending.promise);
      renderContest(format, { skipRevealConfirm: true });

      const card = taskCard(format, 1);
      const input = inputFor(format, 1);
      const trigger = revealTrigger(1);
      expect(trigger).not.toHaveAttribute("aria-haspopup");

      await user.click(trigger);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText(/Показать ответ к заданию №1\?/)).not.toBeInTheDocument();
      expect(revealContestAnswer).toHaveBeenCalledTimes(1);
      expect(revealContestAnswer).toHaveBeenCalledWith(slug, "q01");

      const loadingButton = within(card).getByRole("button", { name: "Раскрываем…" });
      expect(loadingButton).toBeDisabled();
      expect(loadingButton).toHaveAttribute("aria-busy", "true");
      expect(input).toBeDisabled();
      expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
      fireEvent.submit(input.closest("form") as HTMLFormElement);
      expect(submitContestAnswer).not.toHaveBeenCalled();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();

      await act(async () => {
        pending.resolve({ question_id: "q01", answer: canonicalFor("q01") });
        await pending.promise;
      });

      await waitFor(() => {
        expect(within(card).getByRole("status")).toHaveTextContent(canonicalFor("q01"));
      });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(input).toHaveValue(canonicalFor("q01"));
      expect(input).toBeDisabled();
      expect(within(card).getByRole("button", { name: "Проверить" })).toBeDisabled();
      expect(document.activeElement).toBe(within(card).getByRole("status"));
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
      expect(window.localStorage.length).toBe(0);
    },
  );

  it("skipRevealConfirm: ошибка выводится инлайн у кнопки и запрос можно повторить", async () => {
    const user = userEvent.setup();
    vi.mocked(revealContestAnswer).mockRejectedValueOnce(new Error("Нет сети"));
    renderContest("emoji", { skipRevealConfirm: true });
    const card = taskCard("emoji", 1);
    const input = inputFor("emoji", 1);

    await user.click(revealTrigger(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const alert = await within(card).findByRole("alert");
    expect(alert).toHaveTextContent("Не удалось раскрыть ответ: Нет сети");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(input).toHaveValue("");
    expect(within(card).getByRole("button", { name: "Показать ответ к заданию №1" })).toBeEnabled();
    expect(screen.queryByText(REVEAL_STATUS)).not.toBeInTheDocument();

    await user.click(revealTrigger(1));
    await waitFor(() => {
      expect(within(card).getByRole("status")).toHaveTextContent(canonicalFor("q01"));
    });
    expect(revealContestAnswer).toHaveBeenCalledTimes(2);
    expect(within(card).queryByRole("alert")).not.toBeInTheDocument();
    expect(input).toHaveValue(canonicalFor("q01"));
    expect(input).toBeDisabled();
    expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
  });

  it.each(FORMATS)(
    "$slug: раскрытие сохраняется между слайдами и привязано к question.id",
    async ({ format }) => {
      const user = userEvent.setup();
      renderContest(format, { slideshow: true });

      expect(
        screen.getAllByRole("button", { name: /^Показать ответ к заданию №\d+$/ }),
      ).toHaveLength(1);
      expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();
      await user.click(revealTrigger(1));
      const dialog = screen.getByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Показать ответ" }));

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(inputFor(format, 1)).toHaveValue(canonicalFor("q01"));
      expect(inputFor(format, 1)).toBeDisabled();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Далее →" }));
      expect(taskCard(format, 2)).toBeInTheDocument();
      expect(inputFor(format, 2)).toHaveValue("");
      expect(inputFor(format, 2)).toBeEnabled();
      expect(revealTrigger(2)).toBeEnabled();
      expect(screen.queryByText(REVEAL_STATUS)).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue(canonicalFor("q01"))).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "← Назад" }));
      expect(taskCard(format, 1)).toBeInTheDocument();
      expect(inputFor(format, 1)).toHaveValue(canonicalFor("q01"));
      expect(inputFor(format, 1)).toBeDisabled();
      expect(within(taskCard(format, 1)).getByRole("status")).toHaveTextContent(REVEAL_STATUS);
      expect(
        screen.queryByRole("button", { name: "Показать ответ к заданию №1" }),
      ).not.toBeInTheDocument();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
      expect(window.localStorage.length).toBe(0);
    },
  );

  it.each(FORMATS)(
    "$slug: сброс прогресса очищает раскрытие и возвращает поле к вводу",
    async ({ format }) => {
      const user = userEvent.setup();
      const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
      renderContest(format);

      await user.click(revealTrigger(1));
      const dialog = screen.getByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Показать ответ" }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(inputFor(format, 1)).toHaveValue(canonicalFor("q01"));

      await user.click(screen.getByRole("button", { name: "Сбросить прогресс" }));
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(inputFor(format, 1)).toHaveValue("");
      expect(inputFor(format, 1)).toBeEnabled();
      expect(within(taskCard(format, 1)).getByRole("button", { name: "Проверить" })).toBeEnabled();
      expect(screen.queryByText(REVEAL_STATUS)).not.toBeInTheDocument();
      expect(revealTrigger(1)).toBeEnabled();
      expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
      expect(window.localStorage.length).toBe(0);

      // Открытый диалог подтверждения тоже закрывается сбросом.
      await user.click(revealTrigger(2));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Сбросить прогресс" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(revealTrigger(2)).toBeEnabled();
      expect(confirmSpy).toHaveBeenCalledTimes(2);
    },
  );

  it("проверка и раскрытие блокируют друг друга и не идут одновременно", async () => {
    const user = userEvent.setup();
    const pendingCheck = deferred<AnswerResult>();
    vi.mocked(submitContestAnswer).mockReturnValue(pendingCheck.promise);
    renderContest("emoji");
    const firstCard = taskCard("emoji", 1);
    const input = inputFor("emoji", 1);
    await user.type(input, "черновик");

    await user.click(within(firstCard).getByRole("button", { name: "Проверить" }));
    expect(within(firstCard).getByRole("button", { name: "Проверяем…" })).toBeDisabled();
    expect(revealTrigger(1)).toBeDisabled();
    expect(revealTrigger(2)).toBeDisabled();
    await user.click(revealTrigger(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await act(async () => {
      pendingCheck.resolve({ question_id: "q01", correct: false });
      await pendingCheck.promise;
    });
    await waitFor(() => {
      expect(revealTrigger(1)).toBeEnabled();
    });
    expect(screen.getByText("Пока неверно. Попробуйте ещё раз")).toBeInTheDocument();

    // Открытый диалог не даёт отправить обычную проверку формы.
    await user.click(revealTrigger(1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(submitContestAnswer).toHaveBeenCalledTimes(1);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Отмена" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("после раскрытия прежняя ошибка неверного ответа очищается и не переживает сброс", async () => {
    const user = userEvent.setup();
    vi.mocked(submitContestAnswer).mockResolvedValueOnce({ question_id: "q01", correct: false });
    renderContest("emoji");
    const card = taskCard("emoji", 1);
    const input = inputFor("emoji", 1);
    await user.type(input, "неверный");
    await user.click(within(card).getByRole("button", { name: "Проверить" }));
    expect(await within(card).findByText("Пока неверно. Попробуйте ещё раз")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");

    await user.click(revealTrigger(1));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Показать ответ" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(within(card).queryByText("Пока неверно. Попробуйте ещё раз")).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).toHaveValue(canonicalFor("q01"));

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "Сбросить прогресс" }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("");
    expect(input).toBeEnabled();
    expect(within(card).queryByText("Пока неверно. Попробуйте ещё раз")).not.toBeInTheDocument();
  });
});
