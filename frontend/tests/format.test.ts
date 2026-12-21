import { describe, expect, it } from "vitest";

import { formatDateTime, formatDuration } from "@/lib/format";

describe("formatDateTime", () => {
  it("поддерживает явный часовой пояс для детерминированного SSR", () => {
    expect(formatDateTime("2027-01-02T12:00:00Z", { timeZone: "UTC" })).toBe(
      "2 января 2027 г. в 12:00",
    );
  });

  it("возвращает исходную строку для некорректной даты", () => {
    expect(formatDateTime("not-a-date")).toBe("not-a-date");
  });
});

describe("formatDuration", () => {
  it("форматирует секунды как мм:сс", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(5)).toBe("0:05");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(599)).toBe("9:59");
  });

  it("добавляет часы для длинных видео", () => {
    expect(formatDuration(3600)).toBe("1:00:00");
    expect(formatDuration(3661)).toBe("1:01:01");
    expect(formatDuration(7325)).toBe("2:02:05");
  });

  it("отбрасывает дробную часть и корректно обрабатывает некорректные значения", () => {
    expect(formatDuration(59.99)).toBe("0:59");
    expect(formatDuration(-10)).toBe("0:00");
    expect(formatDuration(Number.NaN)).toBe("0:00");
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});
