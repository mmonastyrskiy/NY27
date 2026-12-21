export const SHOW_SLIDE_COOKIE = "show-slide";
export const SHOW_SLIDE_COOKIE_VALUE = "1";
export const SHOW_SLIDE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Слайд-шоу включается только точным значением cookie `show-slide=1`. */
export function isSlideModeValue(value: string | null | undefined): boolean {
  return value === SHOW_SLIDE_COOKIE_VALUE;
}

/** Значение document.cookie для включения/выключения слайд-шоу. */
export function slideModeCookie(enabled: boolean): string {
  const value = enabled ? SHOW_SLIDE_COOKIE_VALUE : "";
  const maxAge = enabled ? SHOW_SLIDE_COOKIE_MAX_AGE : 0;
  return `${SHOW_SLIDE_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

export function writeSlideModeCookie(enabled: boolean): void {
  if (typeof document === "undefined") {
    return;
  }
  document.cookie = slideModeCookie(enabled);
}
