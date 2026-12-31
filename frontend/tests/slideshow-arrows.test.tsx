import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn() };
});

import { EmojiContest } from "@/components/emoji-contest";
import { MusicContest } from "@/components/music-contest";
import { TiCozelContest } from "@/components/ti-cozel-contest";
import { submitContestAnswer } from "@/lib/api";

import {
  makeContestQuestions,
  makeEmojiQuestions,
  makeMusicQuestions,
} from "./contest-fixtures";

function pressArrow(
  key: "ArrowLeft" | "ArrowRight",
  target: Element | Document = document.body,
  init: KeyboardEventInit = {},
) {
  const event = createEvent.keyDown(target, { key, ...init });
  fireEvent(target, event);
  return event;
}

function currentCard(title: string): HTMLElement {
  const heading = screen.getByRole("heading", { name: title });
  const card = heading.closest("li");
  expect(card).not.toBeNull();
  return card as HTMLElement;
}

describe("Стрелки ←/→ в слайд-шоу конкурсов", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    window.localStorage.clear();
  });

  it("«Ти – козел»: ←/→ переключают карточки и переносят фокус, на краях не выходят за список", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();

    const forward = pressArrow("ArrowRight");
    expect(forward.defaultPrevented).toBe(true);
    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Задание №1" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(currentCard("Задание №2"));

    pressArrow("ArrowLeft");
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(document.activeElement).toBe(currentCard("Задание №1"));

    pressArrow("ArrowLeft");
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();

    pressArrow("ArrowRight");
    pressArrow("ArrowRight");
    expect(screen.getByRole("heading", { name: "Задание №3" })).toBeInTheDocument();

    pressArrow("ArrowRight");
    expect(screen.getByRole("heading", { name: "Задание №3" })).toBeInTheDocument();
  });

  it("«Ти – козел»: в обычной сетке стрелки не перехватываются", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} />);

    const event = pressArrow("ArrowRight");

    expect(event.defaultPrevented).toBe(false);
    expect(
      screen.getAllByRole("heading", { name: /^Задание №\d+$/ }),
    ).toHaveLength(3);
  });

  it("«Ти – козел»: стрелка в поле ответа двигает курсор, а не карточку", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);
    const input = screen.getByLabelText("Ваш вариант · картинка №1");
    input.focus();

    const event = pressArrow("ArrowRight", input);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
    expect(document.activeElement).toBe(input);
  });

  it("«Ти – козел»: при открытом лайтбоксе стрелки не переключают задание", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    await user.click(
      screen.getByRole("button", { name: "Увеличить картинку задания №1" }),
    );
    const dialog = screen.getByRole("dialog");

    pressArrow("ArrowRight");

    expect(within(dialog).getByRole("heading", { name: "Картинка задания №1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
  });

  it("эмодзи-конкурс: ←/→ переключают загадки", () => {
    render(<EmojiContest questions={makeEmojiQuestions(3)} slideshow />);

    expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();

    pressArrow("ArrowRight");
    expect(screen.getByText("Задание 2 из 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();

    pressArrow("ArrowLeft");
    expect(screen.getByText("Задание 1 из 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
  });

  it("музыкальный конкурс: ←/→ переключают мелодии и не запускают воспроизведение", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);

    render(<MusicContest questions={makeMusicQuestions(3)} slideshow />);

    expect(screen.getByRole("heading", { name: "Мелодия №1" })).toBeInTheDocument();

    pressArrow("ArrowRight");
    expect(screen.getByRole("heading", { name: "Мелодия №2" })).toBeInTheDocument();
    expect(document.activeElement).toBe(currentCard("Мелодия №2"));

    pressArrow("ArrowLeft");
    expect(screen.getByRole("heading", { name: "Мелодия №1" })).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("стрелки с модификаторами не переключают слайд", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    for (const modifier of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) {
      const event = pressArrow("ArrowRight", document.body, { [modifier]: true });
      expect(event.defaultPrevented).toBe(false);
    }

    expect(screen.getByRole("heading", { name: "Задание №1" })).toBeInTheDocument();
  });

  it("кнопки навигации объявляют клавиши-стрелки через aria-keyshortcuts", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    expect(screen.getByRole("button", { name: "← Назад" })).toHaveAttribute(
      "aria-keyshortcuts",
      "ArrowLeft",
    );
    expect(screen.getByRole("button", { name: "Далее →" })).toHaveAttribute(
      "aria-keyshortcuts",
      "ArrowRight",
    );
  });
});
