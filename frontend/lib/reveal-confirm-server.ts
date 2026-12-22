import {
  isRevealWithoutConfirmValue,
  REVEAL_WITHOUT_CONFIRM_ENV,
} from "@/lib/reveal-confirm";

/**
 * Серверная runtime-переменная фронтенда: REVEAL_WITHOUT_CONFIRM=1
 * пропускает клиентское подтверждение раскрытия. Значение читается на сервере
 * при каждом запросе страницы, а не вшивается в браузерный бандл.
 */
export function isRevealWithoutConfirmEnabled(): boolean {
  return isRevealWithoutConfirmValue(process.env[REVEAL_WITHOUT_CONFIRM_ENV]);
}
