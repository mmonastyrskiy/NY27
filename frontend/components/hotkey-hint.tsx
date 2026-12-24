import type { ReactNode } from "react";

interface HotkeyHintProps {
  children: ReactNode;
  className?: string;
}

/**
 * Короткая видимая подсказка о горячей клавише Пробел. Показывается только
 * в тех контекстах, где клавиша действительно работает.
 */
export function HotkeyHint({ children, className }: HotkeyHintProps) {
  return (
    <p className={className ? `shortcut-hint ${className}` : "shortcut-hint"}>
      <kbd className="shortcut-hint__key">Пробел</kbd> — {children}
    </p>
  );
}
