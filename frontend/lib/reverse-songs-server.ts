import { cookies } from "next/headers";

import { isReverseSongsValue, REVERSE_SONGS_COOKIE } from "@/lib/reverse-songs";

/**
 * Читает cookie `reverse-songs` в серверном компоненте или route handler.
 * Любое значение, кроме точного `1`, означает обычное направление фрагментов.
 */
export function isReverseSongsEnabled(): boolean {
  return isReverseSongsValue(cookies().get(REVERSE_SONGS_COOKIE)?.value);
}
