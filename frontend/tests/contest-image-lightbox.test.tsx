import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TiCozelContest } from "@/components/ti-cozel-contest";

import { makeContestQuestions } from "./contest-fixtures";

const questions = makeContestQuestions();

describe("Увеличение картинок конкурса", () => {
  it("открывает картинку в модальном окне по клику", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Увеличить картинку задания №1" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.getByAltText("Картинка задания №1")).toBeInTheDocument();

    await user.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Картинка задания №1");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(dialog);

    const enlarged = within(dialog).getByRole("img", {
      name: "Увеличенная картинка задания №1",
    });
    expect(enlarged).toHaveAttribute(
      "src",
      "http://localhost:8000/api/v1/media/photo/ti-cozel/1.jpg",
    );
    expect(enlarged).toHaveClass("image-lightbox__image");
    expect(within(dialog).getByRole("button", { name: "Закрыть изображение" })).toBeInTheDocument();
  });

  it("показывает в модальном окне именно выбранную картинку", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    await user.click(screen.getByRole("button", { name: "Увеличить картинку задания №4" }));
    let dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("img", { name: "Увеличенная картинка задания №4" }),
    ).toHaveAttribute(
      "src",
      "http://localhost:8000/api/v1/media/photo/ti-cozel/4.jpg",
    );
    await user.click(within(dialog).getByRole("button", { name: "Закрыть изображение" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Увеличить картинку задания №9" }));
    dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("img", { name: "Увеличенная картинка задания №9" }),
    ).toHaveAttribute(
      "src",
      "http://localhost:8000/api/v1/media/photo/ti-cozel/9.jpg",
    );
  });

  it("открывает модальное окно при клике именно по картинке", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    await user.click(screen.getByAltText("Картинка задания №3"));

    expect(screen.getByRole("dialog")).toHaveAccessibleName("Картинка задания №3");
  });

  it("закрывается по Escape, возвращает фокус и снимает блокировку прокрутки", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    const trigger = screen.getByRole("button", { name: "Увеличить картинку задания №2" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("закрывается по Пробелу и возвращает фокус на кнопку-триггер", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    const trigger = screen.getByRole("button", { name: "Увеличить картинку задания №1" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard(" ");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("закрывается кликом по затемнённому фону", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    await user.click(screen.getByRole("button", { name: "Увеличить картинку задания №1" }));
    const dialog = screen.getByRole("dialog");
    const backdrop = document.querySelector(".image-lightbox__backdrop");
    expect(backdrop).not.toBeNull();

    await user.click(backdrop as HTMLElement);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(dialog).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("удерживает фокус внутри модального окна", async () => {
    const user = userEvent.setup();
    render(<TiCozelContest questions={questions} />);

    await user.click(screen.getByRole("button", { name: "Увеличить картинку задания №1" }));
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
