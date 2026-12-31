import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useSlideshowArrows } from "@/lib/use-slideshow-arrows";

interface ProbeProps {
  enabled?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
}

function Probe({
  enabled = true,
  onPrevious = () => undefined,
  onNext = () => undefined,
}: ProbeProps) {
  useSlideshowArrows(enabled, onPrevious, onNext);

  return (
    <div>
      <button type="button">Нативная кнопка</button>
      <a href="#example">Ссылка</a>
      <input aria-label="Поле" />
      <textarea aria-label="Текст" />
      <div contentEditable suppressContentEditableWarning aria-label="Редактор">
        Текст
      </div>
      <p>Свободное место</p>
    </div>
  );
}

function pressArrow(
  key: "ArrowLeft" | "ArrowRight",
  target: Element | Document = document.body,
  init: KeyboardEventInit = {},
) {
  const event = createEvent.keyDown(target, { key, ...init });
  fireEvent(target, event);
  return event;
}

describe("useSlideshowArrows — стрелки слайд-шоу", () => {
  it("по ←/→ вызывает переход назад/вперёд и отменяет прокрутку", () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    render(<Probe onPrevious={onPrevious} onNext={onNext} />);

    const left = pressArrow("ArrowLeft");
    expect(left.defaultPrevented).toBe(true);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();

    const right = pressArrow("ArrowRight");
    expect(right.defaultPrevented).toBe(true);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });

  it("игнорирует другие клавиши, модификаторы, композицию и отменённое событие", () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    render(<Probe onPrevious={onPrevious} onNext={onNext} />);

    const down = pressArrow("ArrowLeft", document.body, { key: "ArrowDown" });
    const enter = pressArrow("ArrowLeft", document.body, { key: "Enter" });
    expect(down.defaultPrevented).toBe(false);
    expect(enter.defaultPrevented).toBe(false);

    for (const modifier of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) {
      const event = pressArrow("ArrowRight", document.body, { [modifier]: true });
      expect(event.defaultPrevented).toBe(false);
    }
    const composing = pressArrow("ArrowRight", document.body, { isComposing: true });
    expect(composing.defaultPrevented).toBe(false);

    const prevented = createEvent.keyDown(document.body, { key: "ArrowRight" });
    prevented.preventDefault();
    fireEvent(document.body, prevented);

    expect(onPrevious).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("не трогает ввод в поле, textarea и contenteditable", () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    render(<Probe onPrevious={onPrevious} onNext={onNext} />);

    for (const label of ["Поле", "Текст", "Редактор"]) {
      const target = screen.getByLabelText(label);
      expect(pressArrow("ArrowRight", target).defaultPrevented).toBe(false);
      expect(pressArrow("ArrowLeft", target).defaultPrevented).toBe(false);
    }

    expect(onPrevious).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("работает при фокусе на кнопке и ссылке — стрелки не их нативное действие", () => {
    const onNext = vi.fn();
    render(<Probe onNext={onNext} />);

    expect(pressArrow("ArrowRight", screen.getByRole("button")).defaultPrevented).toBe(true);
    expect(pressArrow("ArrowRight", screen.getByRole("link")).defaultPrevented).toBe(true);
    expect(onNext).toHaveBeenCalledTimes(2);
  });

  it("не срабатывает при открытом модальном диалоге", () => {
    const onNext = vi.fn();
    render(
      <>
        <Probe onNext={onNext} />
        <div role="dialog" aria-modal="true">
          Модальное окно
        </div>
      </>,
    );

    const event = pressArrow("ArrowRight");

    expect(onNext).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("не подписывается при enabled=false и снимает подписку при размонтировании", () => {
    const onNext = vi.fn();
    const { rerender, unmount } = render(<Probe enabled={false} onNext={onNext} />);
    pressArrow("ArrowRight");
    expect(onNext).not.toHaveBeenCalled();

    rerender(<Probe enabled onNext={onNext} />);
    pressArrow("ArrowRight");
    expect(onNext).toHaveBeenCalledTimes(1);

    unmount();
    pressArrow("ArrowRight");
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
