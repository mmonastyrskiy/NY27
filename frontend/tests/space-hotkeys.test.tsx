import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, submitContestAnswer: vi.fn() };
});

import { MusicContest } from "@/components/music-contest";
import { TiCozelContest } from "@/components/ti-cozel-contest";
import { submitContestAnswer } from "@/lib/api";

import { makeContestQuestions, makeMusicQuestions } from "./contest-fixtures";

function pressSpace(
  target: Element | Document | Window = document.body,
  init: KeyboardEventInit = {},
) {
  const event = createEvent.keyDown(target, { key: " ", code: "Space", ...init });
  fireEvent(target, event);
  return event;
}

function currentAudio(): HTMLAudioElement {
  const audio = document.querySelector("audio");
  expect(audio).not.toBeNull();
  return audio as HTMLAudioElement;
}

describe("Пробел в музыкальном слайд-шоу", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    window.localStorage.clear();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  it("в слайд-шоу переключает Play/Pause текущей мелодии и не меняет прогресс", () => {
    render(<MusicContest questions={makeMusicQuestions(3)} slideshow />);

    expect(screen.getAllByRole("heading", { name: /^Мелодия №/ })).toHaveLength(1);
    expect(document.querySelectorAll("audio")).toHaveLength(1);
    expect(document.activeElement).toBe(document.body);
    expect(
      screen.getByRole("button", { name: "Воспроизвести „Мелодия №1“" }),
    ).toHaveAttribute("aria-keyshortcuts", "Space");

    const first = pressSpace();
    expect(first.defaultPrevented).toBe(true);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    fireEvent.play(currentAudio());
    expect(
      screen.getByRole("button", { name: "Пауза „Мелодия №1“" }),
    ).toBeInTheDocument();

    const second = pressSpace();
    expect(second.defaultPrevented).toBe(true);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    fireEvent.pause(currentAudio());
    pressSpace();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);

    expect(screen.getByText("Отгадано 0 из 3")).toBeInTheDocument();
    expect(window.localStorage.getItem("ny27:music:progress")).toBeNull();
  });

  it("в обычной сетке и на /media Пробел не перехватывается", () => {
    render(<MusicContest questions={makeMusicQuestions(3)} />);

    const event = pressSpace();

    expect(event.defaultPrevented).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[aria-keyshortcuts="Space"]')).toHaveLength(0);
    expect(screen.queryByText(/Пробел/)).not.toBeInTheDocument();
  });

  it("не мешает вводу в поле ответа и не нажимает музыку", () => {
    render(<MusicContest questions={makeMusicQuestions(3)} slideshow />);
    const input = screen.getByLabelText("Название песни · мелодия №1");
    input.focus();

    const event = pressSpace(input);

    expect(event.defaultPrevented).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(input).toBe(document.activeElement);
  });

  it("после «Далее →» фокус на новой карточке, новый трек не автозапущен", async () => {
    const user = userEvent.setup();
    render(<MusicContest questions={makeMusicQuestions(3)} slideshow />);

    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(screen.getByRole("heading", { name: "Мелодия №2" })).toBeInTheDocument();
    const card = screen
      .getByRole("heading", { name: "Мелодия №2" })
      .closest("li") as HTMLElement;
    expect(document.activeElement).toBe(card);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    pressSpace(document.activeElement as Element);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Воспроизвести „Мелодия №2“" }),
    ).toHaveAttribute("aria-keyshortcuts", "Space");

    fireEvent.play(currentAudio());
    expect(
      screen.getByRole("button", { name: "Пауза „Мелодия №2“" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "← Назад" }));
    const firstCard = screen
      .getByRole("heading", { name: "Мелодия №1" })
      .closest("li") as HTMLElement;
    expect(document.activeElement).toBe(firstCard);
  });

  it("нажатие Пробела на кнопке «Далее →» остаётся нативным действием кнопки", async () => {
    const user = userEvent.setup();
    render(<MusicContest questions={makeMusicQuestions(3)} slideshow />);
    const next = screen.getByRole("button", { name: "Далее →" });
    next.focus();

    await user.keyboard(" ");

    expect(screen.getByRole("heading", { name: "Мелодия №2" })).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Мелодия №2" }).closest("li"),
    );
  });

  it("во время фрагмента Пробел ставит паузу и снимает лимит, следующий — полный трек", async () => {
    const user = userEvent.setup();
    render(<MusicContest questions={makeMusicQuestions(1)} slideshow />);
    const fragment = screen.getByRole("button", {
      name: "Воспроизвести фрагмент 15с из „Мелодия №1“",
    });

    await user.click(fragment);
    fireEvent.play(currentAudio());
    expect(fragment).toHaveAttribute("aria-pressed", "true");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    (document.activeElement as HTMLElement).blur();
    pressSpace();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    fireEvent.pause(currentAudio());
    expect(fragment).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("Играет фрагмент 15с")).not.toBeInTheDocument();

    pressSpace();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(fragment).toHaveAttribute("aria-pressed", "false");
  });

  it("при открытом диалоге подтверждения Пробел не переключает музыку", async () => {
    const user = userEvent.setup();
    render(<MusicContest questions={makeMusicQuestions(3)} slideshow />);

    await user.click(
      screen.getByRole("button", { name: "Показать ответ к заданию №1" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const event = pressSpace();
    expect(event.defaultPrevented).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});

describe("Пробел в «Ти – козел»", () => {
  beforeEach(() => {
    vi.mocked(submitContestAnswer).mockReset();
    window.localStorage.clear();
  });

  it("в слайд-шоу открывает картинку Пробелом и закрывает её повторным Пробелом", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const hint = screen.getByText(/Пробел/);
    expect(hint).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Увеличить картинку задания №1" }),
    ).toHaveAttribute("aria-keyshortcuts", "Space");

    const event = pressSpace();
    expect(event.defaultPrevented).toBe(true);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(dialog).getByRole("heading", { name: "Картинка задания №1" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByAltText("Увеличенная картинка задания №1"),
    ).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(window.localStorage.getItem("ny27:ti-cozel:progress")).toBeNull();
    expect(document.activeElement).toBe(dialog);

    const closeEvent = pressSpace(document.activeElement as Element);
    expect(closeEvent.defaultPrevented).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");

    pressSpace();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    pressSpace();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("повторный Пробел закрывает лайтбокс, открытый с кнопки-картинки, и возвращает фокус", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);
    const trigger = screen.getByRole("button", {
      name: "Увеличить картинку задания №1",
    });
    trigger.focus();

    await user.keyboard(" ");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard(" ");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("не мешает вводу в поле ответа", () => {
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);
    const input = screen.getByLabelText("Ваш вариант · картинка №1");
    input.focus();

    const event = pressSpace(input);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(input).toBe(document.activeElement);
  });

  it("после «Далее →» фокус на новой карточке, Пробел открывает уже её картинку", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={makeContestQuestions(3)} slideshow />);

    await user.click(screen.getByRole("button", { name: "Далее →" }));

    expect(screen.getByRole("heading", { name: "Задание №2" })).toBeInTheDocument();
    const card = screen
      .getByRole("heading", { name: "Задание №2" })
      .closest("li") as HTMLElement;
    expect(document.activeElement).toBe(card);

    pressSpace(document.activeElement as Element);

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Картинка задания №2" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByAltText("Увеличенная картинка задания №2"),
    ).toBeInTheDocument();
  });

  it("в обычной сетке глобального Пробела нет, кнопка-картинка остаётся нативной", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={makeContestQuestions(3)} />);

    const event = pressSpace();
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.querySelectorAll('[aria-keyshortcuts="Space"]')).toHaveLength(0);
    expect(screen.queryByText(/Пробел/)).not.toBeInTheDocument();

    const imageButton = screen.getByRole("button", {
      name: "Увеличить картинку задания №1",
    });
    imageButton.focus();
    await user.keyboard(" ");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
