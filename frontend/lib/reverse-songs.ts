export const REVERSE_SONGS_COOKIE = "reverse-songs";
export const REVERSE_SONGS_COOKIE_VALUE = "1";
export const REVERSE_SONGS_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Обратное направление включается только точным значением cookie `reverse-songs=1`. */
export function isReverseSongsValue(value: string | null | undefined): boolean {
  return value === REVERSE_SONGS_COOKIE_VALUE;
}

/** Значение document.cookie для включения/выключения обратного направления. */
export function reverseSongsCookie(enabled: boolean): string {
  const value = enabled ? REVERSE_SONGS_COOKIE_VALUE : "";
  const maxAge = enabled ? REVERSE_SONGS_COOKIE_MAX_AGE : 0;
  return `${REVERSE_SONGS_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

export function writeReverseSongsCookie(enabled: boolean): void {
  if (typeof document === "undefined") {
    return;
  }
  document.cookie = reverseSongsCookie(enabled);
}
