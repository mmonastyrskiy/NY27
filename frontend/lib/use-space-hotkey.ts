"use client";

import { useEffect, useRef } from "react";

/** Элементы, в которых Пробел должен оставаться вводом символа. */
const EDITABLE_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable='']",
  "[contenteditable='true']",
  "[contenteditable='plaintext-only']",
  "[role='textbox']",
  "[role='searchbox']",
  "[role='combobox']",
  "[role='slider']",
].join(", ");

/** Нативные элементы управления, у которых Пробел — часть их собственного поведения. */
const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "summary",
  "[contenteditable='']",
  "[contenteditable='true']",
  "[contenteditable='plaintext-only']",
  "[role='button']",
  "[role='link']",
  "[role='menuitem']",
  "[role='tab']",
  "[role='option']",
  "[role='slider']",
].join(", ");

/**
 * Чистая проверка «это нажатие чистого Пробела»: keydown без модификаторов,
 * без повтора, не во время IME-композиции и не уже отменённое. `code` —
 * основной признак, чтобы клавиша работала и в русской раскладке; `key`
 * оставлен запасным вариантом для окружений без `code`.
 */
export function isSpaceHotkeyEvent(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || event.isComposing) {
    return false;
  }
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
    return false;
  }
  return event.code === "Space" || event.key === " " || event.key === "Spacebar";
}

/** Фокус внутри поля ввода/редактируемого элемента — Пробел не перехватываем. */
export function isEditableSpaceTarget(target: EventTarget | null): boolean {
  const element = target instanceof Element ? target : null;
  if (!element) {
    return false;
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    return true;
  }
  return element.closest(EDITABLE_SELECTOR) !== null;
}

/** Фокус на нативном элементе управления — Пробел принадлежит ему. */
export function isInteractiveSpaceTarget(target: EventTarget | null): boolean {
  const element = target instanceof Element ? target : null;
  if (!element) {
    return false;
  }
  return element.closest(INTERACTIVE_SELECTOR) !== null;
}

/** Открытый модальный диалог (например, подтверждение или лайтбокс) блокирует горячую клавишу. */
export function hasOpenModalDialog(): boolean {
  return document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]') !== null;
}

export interface UseSpaceHotkeyOptions {
  /**
   * Необязательное исключение: элемент считается допустимой целью, даже если
   * это нативная кнопка. Нужен для кнопки уже выбранного караоке-ролика.
   */
  isTargetAllowed?: (target: Element) => boolean;
}

/**
 * Глобальная контекстная горячая клавиша Пробел. Слушает document только при
 * `enabled`, отдаёт Пробел нативным полям/кнопкам/диалогам и вызывает handler
 * ровно один раз на keydown. Обработанное нажатие отменяет прокрутку.
 */
export function useSpaceHotkey(
  enabled: boolean,
  handler: () => void,
  options?: UseSpaceHotkeyOptions,
): void {
  const handlerRef = useRef(handler);
  const isTargetAllowedRef = useRef(options?.isTargetAllowed);

  handlerRef.current = handler;
  isTargetAllowedRef.current = options?.isTargetAllowed;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isSpaceHotkeyEvent(event)) {
        return;
      }
      if (hasOpenModalDialog()) {
        return;
      }
      if (isEditableSpaceTarget(event.target)) {
        return;
      }
      if (isInteractiveSpaceTarget(event.target)) {
        const target = event.target instanceof Element ? event.target : null;
        if (!target || !isTargetAllowedRef.current?.(target)) {
          return;
        }
      }

      event.preventDefault();
      handlerRef.current();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);
}
