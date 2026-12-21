import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  isRandomOrderValue,
  orderQuestionsForSlideshow,
  shuffleQuestions,
} from "@/lib/random-order";
import { isRandomOrderEnabled } from "@/lib/random-order-server";

const QUESTIONS = ["q01", "q02", "q03", "q04"];

describe("RANDOM_ORDER и случайный порядок заданий", () => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockReturnValue(0);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("включает флаг только точным значением 1", () => {
    expect(isRandomOrderValue("1")).toBe(true);
    expect(isRandomOrderValue("0")).toBe(false);
    expect(isRandomOrderValue("true")).toBe(false);
    expect(isRandomOrderValue("")).toBe(false);
    expect(isRandomOrderValue(undefined)).toBe(false);
    expect(isRandomOrderValue(null)).toBe(false);
  });

  it("перемешивает копию списка алгоритмом Фишера — Йетса и не меняет исходный", () => {
    const source = [...QUESTIONS];

    expect(shuffleQuestions(source)).toEqual(["q02", "q03", "q04", "q01"]);
    expect(source).toEqual(QUESTIONS);
    expect(Math.random).toHaveBeenCalledTimes(3);
  });

  it("перемешивает только при включённом слайд-шоу и RANDOM_ORDER=1", () => {
    expect(
      orderQuestionsForSlideshow(QUESTIONS, { slideshow: false, randomOrder: true }),
    ).toEqual(QUESTIONS);
    expect(
      orderQuestionsForSlideshow(QUESTIONS, { slideshow: true, randomOrder: false }),
    ).toEqual(QUESTIONS);
    expect(
      orderQuestionsForSlideshow(QUESTIONS, { slideshow: true, randomOrder: true }),
    ).toEqual(["q02", "q03", "q04", "q01"]);
    expect(Math.random).toHaveBeenCalledTimes(3);
  });

  it("читает RANDOM_ORDER из серверного окружения", () => {
    vi.stubEnv("RANDOM_ORDER", "1");
    expect(isRandomOrderEnabled()).toBe(true);

    vi.stubEnv("RANDOM_ORDER", "0");
    expect(isRandomOrderEnabled()).toBe(false);

    vi.stubEnv("RANDOM_ORDER", "");
    expect(isRandomOrderEnabled()).toBe(false);
  });
});
