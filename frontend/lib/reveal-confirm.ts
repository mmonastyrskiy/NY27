export const REVEAL_WITHOUT_CONFIRM_ENV = "REVEAL_WITHOUT_CONFIRM";
export const REVEAL_WITHOUT_CONFIRM_VALUE = "1";

/**
 * Пропуск подтверждения раскрытия включается только точным значением
 * REVEAL_WITHOUT_CONFIRM=1. Отсутствие, 0, пустая строка и любые другие
 * значения оставляют обязательное модальное подтверждение.
 */
export function isRevealWithoutConfirmValue(value: string | null | undefined): boolean {
  return value === REVEAL_WITHOUT_CONFIRM_VALUE;
}
