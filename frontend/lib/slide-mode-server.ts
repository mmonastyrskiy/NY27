import { cookies } from "next/headers";

import { isSlideModeValue, SHOW_SLIDE_COOKIE } from "@/lib/slide-mode";

/**
 * Читает cookie `show-slide` в серверном компоненте или route handler.
 * Любое значение, кроме точного `1`, означает обычный показ всех заданий.
 */
export function isSlideModeEnabled(): boolean {
  return isSlideModeValue(cookies().get(SHOW_SLIDE_COOKIE)?.value);
}
