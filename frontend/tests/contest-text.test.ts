import { describe, expect, it } from "vitest";

import {
  contestsWord,
  picturesCountLabel,
  riddlesCountLabel,
  riddlesWord,
  songsCountLabel,
  songsWord,
  tasksCountLabel,
} from "@/lib/contest-text";

describe("Тексты и счётчики конкурсов", () => {
  it("сохраняет счётчик картинок первого конкурса", () => {
    expect(picturesCountLabel(1)).toBe("1 картинка");
    expect(picturesCountLabel(9)).toBe("9 картинок");
    expect(picturesCountLabel(11)).toBe("11 картинок");
    expect(picturesCountLabel(21)).toBe("21 картинка");
  });

  it("склоняет загадки с эмодзи", () => {
    expect(riddlesWord(1)).toBe("загадка");
    expect(riddlesWord(2)).toBe("загадки");
    expect(riddlesWord(5)).toBe("загадок");
    expect(riddlesWord(11)).toBe("загадок");
    expect(riddlesWord(21)).toBe("загадка");
    expect(riddlesCountLabel(17)).toBe("17 загадок с эмодзи");
  });

  it("выбирает счётчик по формату задания", () => {
    expect(tasksCountLabel(9, "image")).toBe("9 картинок");
    expect(tasksCountLabel(17, "emoji")).toBe("17 загадок с эмодзи");
    expect(tasksCountLabel(16, "music")).toBe("16 песен");
  });

  it("склоняет песни для музыкального конкурса", () => {
    expect(songsWord(1)).toBe("песня");
    expect(songsWord(2)).toBe("песни");
    expect(songsWord(5)).toBe("песен");
    expect(songsWord(11)).toBe("песен");
    expect(songsWord(21)).toBe("песня");
    expect(songsCountLabel(16)).toBe("16 песен");
  });

  it("склоняет слово «конкурс» для фактов сезона", () => {
    expect(contestsWord(1)).toBe("конкурс");
    expect(contestsWord(2)).toBe("конкурса");
    expect(contestsWord(5)).toBe("конкурсов");
  });
});
