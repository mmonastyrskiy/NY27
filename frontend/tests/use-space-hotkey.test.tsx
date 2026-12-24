import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useSpaceHotkey } from "@/lib/use-space-hotkey";

interface ProbeProps {
  enabled?: boolean;
  onTrigger?: () => void;
  isTargetAllowed?: (target: Element) => boolean;
}

function Probe({ enabled = true, onTrigger = () => undefined, isTargetAllowed }: ProbeProps) {
  useSpaceHotkey(enabled, onTrigger, isTargetAllowed ? { isTargetAllowed } : undefined);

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

function pressSpace(
  target: Element | Document | Window = document.body,
  init: KeyboardEventInit = {},
) {
  const event = createEvent.keyDown(target, { key: " ", code: "Space", ...init });
  fireEvent(target, event);
  return event;
}

describe("useSpaceHotkey — общий фильтр горячей клавиши", () => {
  it("вызывает обработчик на чистом Пробеле и отменяет прокрутку", () => {
    const onTrigger = vi.fn();
    render(<Probe onTrigger={onTrigger} />);

    const event = pressSpace();

    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it("распознаёт физический Пробел и резервное значение key (в т.ч. русская раскладка)", () => {
    const onTrigger = vi.fn();
    render(<Probe onTrigger={onTrigger} />);

    pressSpace(document.body, { code: "Space", key: " " });
    pressSpace(document.body, { code: "", key: " " });
    pressSpace(document.body, { code: "", key: "Spacebar" });

    expect(onTrigger).toHaveBeenCalledTimes(3);
  });

  it("не перехватывает Enter, модификаторы, repeat, композицию и отменённое событие", () => {
    const onTrigger = vi.fn();
    render(<Probe onTrigger={onTrigger} />);

    pressSpace(document.body, { key: "Enter", code: "Enter" });
    pressSpace(document.body, { ctrlKey: true });
    pressSpace(document.body, { metaKey: true });
    pressSpace(document.body, { altKey: true });
    pressSpace(document.body, { shiftKey: true });
    pressSpace(document.body, { repeat: true });
    pressSpace(document.body, { isComposing: true });

    const prevented = createEvent.keyDown(document.body, { key: " ", code: "Space" });
    prevented.preventDefault();
    fireEvent(document.body, prevented);

    expect(onTrigger).not.toHaveBeenCalled();
    expect(prevented.defaultPrevented).toBe(true);
  });

  it("не трогает ввод в поле, textarea и contenteditable — Пробел остаётся пробелом", () => {
    const onTrigger = vi.fn();
    render(<Probe onTrigger={onTrigger} />);

    for (const label of ["Поле", "Текст", "Редактор"]) {
      const event = pressSpace(screen.getByLabelText(label));
      expect(event.defaultPrevented).toBe(false);
    }

    expect(onTrigger).not.toHaveBeenCalled();
  });

  it("отдаёт Пробел нативным кнопке и ссылке", () => {
    const onTrigger = vi.fn();
    render(<Probe onTrigger={onTrigger} />);

    const buttonEvent = pressSpace(screen.getByRole("button", { name: "Нативная кнопка" }));
    const linkEvent = pressSpace(screen.getByRole("link", { name: "Ссылка" }));

    expect(buttonEvent.defaultPrevented).toBe(false);
    expect(linkEvent.defaultPrevented).toBe(false);
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it("поддерживает разрешённую цель-исключение (выбранная кнопка списка караоке)", () => {
    const onTrigger = vi.fn();
    render(
      <Probe
        onTrigger={onTrigger}
        isTargetAllowed={(target) => target.closest("button") !== null}
      />,
    );

    const event = pressSpace(screen.getByRole("button", { name: "Нативная кнопка" }));

    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it("не срабатывает при открытом модальном диалоге", () => {
    const onTrigger = vi.fn();
    render(
      <>
        <Probe onTrigger={onTrigger} />
        <div role="dialog" aria-modal="true">
          Модальное окно
        </div>
      </>,
    );

    const event = pressSpace();

    expect(onTrigger).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("не подписывается при enabled=false, снимает подписку при размонтировании", () => {
    const onTrigger = vi.fn();
    const { rerender, unmount } = render(<Probe enabled={false} onTrigger={onTrigger} />);
    pressSpace();
    expect(onTrigger).not.toHaveBeenCalled();

    rerender(<Probe enabled onTrigger={onTrigger} />);
    pressSpace();
    expect(onTrigger).toHaveBeenCalledTimes(1);

    unmount();
    pressSpace();
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it("не перехватывает Пробел, когда обработчик не подписан на контекст", () => {
    const onTrigger = vi.fn();
    render(<Probe enabled={false} onTrigger={onTrigger} />);

    const event = pressSpace();

    expect(event.defaultPrevented).toBe(false);
    expect(onTrigger).not.toHaveBeenCalled();
  });
});
