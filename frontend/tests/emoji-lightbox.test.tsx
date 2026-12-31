import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn() };
});

import { EmojiContest } from "@/components/emoji-contest";
import { submitContestAnswer } from "@/lib/api";

import { makeEmojiQuestions } from "./contest-fixtures";

function pressSpace(
  target: Element | Document | Window = document.body,
  init: KeyboardEventInit = {},
) {
  const event = createEvent.keyDown(target, { key: " ", code: "Space", ...init });
  fireEvent(target, event);
  return event;
}

describe("Увеличение эмодзи в конкурсе", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    window.localStorage.clear();
  });

  it("открывает эмодзи в полноэкранной модалке по клику", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Увеличить эмодзи задания №1" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");

    await user.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Эмодзи задания №1");
    expect(within(dialog).getByText("🎭 🌙")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Закрыть изображение" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(dialog);
  });

  it("закрывается по Escape с возвратом фокуса на кнопку", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} />);
    const trigger = screen.getByRole("button", { name: "Увеличить эмодзи задания №1" });

    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("закрывается по Пробелу и клику по фону", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} />);
    const trigger = screen.getByRole("button", { name: "Увеличить эмодзи задания №1" });

    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard(" ");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    await user.click(trigger);
    const dialog = screen.getByRole("dialog");
    await user.click(dialog.previousElementSibling as HTMLElement);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("в слайд-шоу Пробел открывает эмодзи текущего задания и закрывает его повторно", () => {
    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/Пробел/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Увеличить эмодзи задания №1" }),
    ).toHaveAttribute("aria-keyshortcuts", "Space");

    const openEvent = pressSpace();
    expect(openEvent.defaultPrevented).toBe(true);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName("Эмодзи задания №1");
    expect(within(dialog).getByText("🎭 🌙")).toBeInTheDocument();
    expect(document.activeElement).toBe(dialog);

    const closeEvent = pressSpace(document.activeElement as Element);
    expect(closeEvent.defaultPrevented).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    pressSpace();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("после переключения слайда Пробел открывает эмодзи уже нового задания", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);

    await user.click(screen.getByRole("button", { name: "Далее →" }));
    expect(screen.getByText("Задание 2 из 3")).toBeInTheDocument();

    pressSpace();

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName("Эмодзи задания №2");
    expect(within(dialog).getByText("❄️ 👴")).toBeInTheDocument();
  });

  it("в обычной сетке глобального Пробела нет, но кнопка открывает модалку нативно", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} />);

    const event = pressSpace();
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.querySelectorAll('[aria-keyshortcuts="Space"]')).toHaveLength(0);
    expect(screen.queryByText(/Пробел/)).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Увеличить эмодзи задания №1" });
    trigger.focus();
    await user.keyboard(" ");

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("Пробел в поле ответа не открывает модалку", () => {
    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);
    const input = screen.getByLabelText(
      "Название фильма или мультфильма · загадка №1",
    );
    input.focus();

    const event = pressSpace(input);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(input);
  });

  it("при открытом диалоге подтверждения Пробел не открывает эмодзи-модалку", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);

    await user.click(
      screen.getByRole("button", { name: "Показать ответ к заданию №1" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const event = pressSpace();

    expect(event.defaultPrevented).toBe(false);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(
      screen.queryByRole("heading", { name: "Эмодзи задания №1" }),
    ).not.toBeInTheDocument();
  });

  it("переключение слайда закрывает открытую модалку эмодзи", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);

    await user.click(screen.getByRole("button", { name: "Увеличить эмодзи задания №1" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Задание 2 из 3")).toBeInTheDocument();
  });

  it("удерживает фокус внутри модального окна", async () => {
    const user = userEvent.setup();
    render(<EmojiContest questions={makeEmojiQuestions(3)} />);
    await user.click(screen.getByRole("button", { name: "Увеличить эмодзи задания №1" }));

    const dialog = screen.getByRole("dialog");
    const closeButton = within(dialog).getByRole("button", { name: "Закрыть изображение" });

    await user.tab();
    expect(document.activeElement).toBe(closeButton);
    await user.tab();
    expect(document.activeElement).toBe(closeButton);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(closeButton);
  });
});
