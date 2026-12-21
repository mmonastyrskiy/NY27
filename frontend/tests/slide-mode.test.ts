import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getCookieMock } = vi.hoisted(() => ({ getCookieMock: vi.fn() }));

vi.mock("next/headers", () => ({
  cookies: () => ({ get: getCookieMock }),
}));

import {
  isSlideModeValue,
  slideModeCookie,
  writeSlideModeCookie,
} from "@/lib/slide-mode";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

function clearSlideCookie() {
  document.cookie = "show-slide=; Path=/; Max-Age=0; SameSite=Lax";
}

describe("Cookie show-slide", () => {
  beforeEach(() => {
    clearSlideCookie();
    getCookieMock.mockReset();
  });

  afterEach(() => {
    clearSlideCookie();
  });

  it("включает слайд-шоу только при точном значении 1", () => {
    expect(isSlideModeValue("1")).toBe(true);
    expect(isSlideModeValue("0")).toBe(false);
    expect(isSlideModeValue("")).toBe(false);
    expect(isSlideModeValue("true")).toBe(false);
    expect(isSlideModeValue("01")).toBe(false);
    expect(isSlideModeValue(undefined)).toBe(false);
    expect(isSlideModeValue(null)).toBe(false);
  });

  it("формирует cookie на год с Path=/ и удаляет её при выключении", () => {
    expect(slideModeCookie(true)).toBe(
      "show-slide=1; Path=/; Max-Age=31536000; SameSite=Lax",
    );
    expect(slideModeCookie(false)).toBe("show-slide=; Path=/; Max-Age=0; SameSite=Lax");
  });

  it("записывает и очищает cookie через document.cookie", () => {
    writeSlideModeCookie(true);
    expect(document.cookie).toContain("show-slide=1");

    writeSlideModeCookie(false);
    expect(document.cookie).not.toMatch(/(?:^|;\s*)show-slide=1(?:;|$)/);
  });

  it("читает значение через серверный helper: только 1 включает режим", () => {
    getCookieMock.mockReturnValue({ name: "show-slide", value: "1" });
    expect(isSlideModeEnabled()).toBe(true);

    getCookieMock.mockReturnValue({ name: "show-slide", value: "0" });
    expect(isSlideModeEnabled()).toBe(false);

    getCookieMock.mockReturnValue(undefined);
    expect(isSlideModeEnabled()).toBe(false);
  });
});
