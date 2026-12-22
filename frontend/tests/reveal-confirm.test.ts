import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isRevealWithoutConfirmValue,
  REVEAL_WITHOUT_CONFIRM_ENV,
  REVEAL_WITHOUT_CONFIRM_VALUE,
} from "@/lib/reveal-confirm";
import { isRevealWithoutConfirmEnabled } from "@/lib/reveal-confirm-server";

describe("Переменная REVEAL_WITHOUT_CONFIRM", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("использует утверждённое имя и значение 1", () => {
    expect(REVEAL_WITHOUT_CONFIRM_ENV).toBe("REVEAL_WITHOUT_CONFIRM");
    expect(REVEAL_WITHOUT_CONFIRM_VALUE).toBe("1");
  });

  it("включает пропуск только при точном значении 1", () => {
    expect(isRevealWithoutConfirmValue("1")).toBe(true);
    for (const value of [
      null,
      undefined,
      "",
      "0",
      "true",
      "01",
      " 1",
      "1 ",
      "1\n",
      "on",
    ]) {
      expect(isRevealWithoutConfirmValue(value), String(value)).toBe(false);
    }
  });

  it("серверный хелпер читает process.env на момент вызова", () => {
    vi.stubEnv(REVEAL_WITHOUT_CONFIRM_ENV, "1");
    expect(isRevealWithoutConfirmEnabled()).toBe(true);

    vi.stubEnv(REVEAL_WITHOUT_CONFIRM_ENV, "0");
    expect(isRevealWithoutConfirmEnabled()).toBe(false);

    vi.stubEnv(REVEAL_WITHOUT_CONFIRM_ENV, "true");
    expect(isRevealWithoutConfirmEnabled()).toBe(false);
  });

  it("отсутствие переменной требует подтверждения", () => {
    vi.stubEnv(REVEAL_WITHOUT_CONFIRM_ENV, "");
    const emptyResult = isRevealWithoutConfirmEnabled();
    vi.unstubAllEnvs();
    expect(emptyResult).toBe(false);

    const saved = process.env[REVEAL_WITHOUT_CONFIRM_ENV];
    delete process.env[REVEAL_WITHOUT_CONFIRM_ENV];
    try {
      expect(isRevealWithoutConfirmEnabled()).toBe(false);
    } finally {
      if (saved === undefined) {
        delete process.env[REVEAL_WITHOUT_CONFIRM_ENV];
      } else {
        process.env[REVEAL_WITHOUT_CONFIRM_ENV] = saved;
      }
    }
  });
});
