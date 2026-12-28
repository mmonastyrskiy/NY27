import { describe, expect, it } from "vitest";

import {
  isReverseSongsValue,
  REVERSE_SONGS_COOKIE,
  reverseSongsCookie,
} from "@/lib/reverse-songs";

describe("Cookie направления фрагментов", () => {
  it("включает обратное направление только точным значением 1", () => {
    expect(isReverseSongsValue("1")).toBe(true);
    for (const value of [undefined, null, "", "0", "true", "yes", " 1 ", "01", "1; Path=/"]) {
      expect(isReverseSongsValue(value)).toBe(false);
    }
  });

  it("пишет и гасит отдельную cookie reverse-songs с Path=/", () => {
    expect(REVERSE_SONGS_COOKIE).toBe("reverse-songs");
    expect(reverseSongsCookie(true)).toBe(
      "reverse-songs=1; Path=/; Max-Age=31536000; SameSite=Lax",
    );
    expect(reverseSongsCookie(false)).toBe(
      "reverse-songs=; Path=/; Max-Age=0; SameSite=Lax",
    );
  });
});
