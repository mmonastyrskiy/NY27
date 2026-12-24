import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  fetchContestQuestions,
  fetchContests,
  isEmojiContestQuestion,
  isImageContestQuestion,
  isMusicContestQuestion,
  revealContestAnswer,
  submitContestAnswer,
} from "@/lib/api";

import { makeContestQuestions, makeEmojiQuestions, makeMusicQuestions } from "./contest-fixtures";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("API конкурсов", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("запрашивает список конкурсов без кеша", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchContests()).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledWith("http://localhost:8000/api/v1/contests", {
      cache: "no-store",
    });
  });

  it("кодирует slug и запрашивает задания конкурса", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchContestQuestions("ti cozel")).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/contests/ti%20cozel/questions",
      { cache: "no-store" },
    );
  });

  it("отправляет ответ методом POST в JSON и возвращает результат", async () => {
    const result = { question_id: "q04", correct: true, answer: "нафига козе баян" };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(result));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      submitContestAnswer("ti-cozel", "q04", "Нафига козе баян"),
    ).resolves.toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/contests/ti-cozel/answers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: "q04", answer: "Нафига козе баян" }),
      },
    );
  });

  it("превращает 409 contest_not_ready в ApiError с кодом", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ detail: "Конкурс ещё не готов", code: "contest_not_ready" }, 409),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchContestQuestions("ti-cozel")).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "contest_not_ready",
      message: "Конкурс ещё не готов",
    });
    await expect(fetchContestQuestions("ti-cozel")).rejects.toBeInstanceOf(ApiError);
  });

  it("явно раскрывает ответ POST-запросом с закодированным slug и question_id", async () => {
    const result = { question_id: "q04", answer: "Карнавальная ночь" };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(result));
    vi.stubGlobal("fetch", fetchMock);

    await expect(revealContestAnswer("ti cozel", "q04")).resolves.toEqual(result);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/contests/ti%20cozel/reveal",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: "q04" }),
      },
    );
  });

  it("превращает ошибку раскрытия в ApiError с detail, статусом и кодом", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ detail: "Вопрос не найден", code: "question_not_found" }, 404),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = revealContestAnswer("emoji", "q99");
    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      code: "question_not_found",
      message: "Вопрос не найден",
    });
  });

  it("превращает не-JSON ошибку раскрытия в ApiError со статусом", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("bad gateway", { status: 502 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(revealContestAnswer("music", "q01")).rejects.toMatchObject({
      name: "ApiError",
      status: 502,
      message: "Запрос не выполнен (HTTP 502)",
    });
  });

  it("возвращает artist в успешном ответе и раскрытии музыкального конкурса", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          question_id: "q01",
          correct: true,
          answer: "Last Christmas",
          artist: "Wham!",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          question_id: "q01",
          answer: "Last Christmas",
          artist: "Wham!",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(submitContestAnswer("music", "q01", "Last Christmas")).resolves.toEqual({
      question_id: "q01",
      correct: true,
      answer: "Last Christmas",
      artist: "Wham!",
    });
    await expect(revealContestAnswer("music", "q01")).resolves.toEqual({
      question_id: "q01",
      answer: "Last Christmas",
      artist: "Wham!",
    });
  });

  it("распознаёт music-вопрос и не путает его с другими форматами", () => {
    const musicQuestion = makeMusicQuestions(1)[0];
    const imageQuestion = makeContestQuestions(1)[0];
    const emojiQuestion = makeEmojiQuestions(1)[0];

    expect(isMusicContestQuestion(musicQuestion)).toBe(true);
    expect(isMusicContestQuestion(imageQuestion)).toBe(false);
    expect(isMusicContestQuestion(emojiQuestion)).toBe(false);
    expect(isImageContestQuestion(musicQuestion)).toBe(false);
    expect(isEmojiContestQuestion(musicQuestion)).toBe(false);

    const wrongKind = {
      ...musicQuestion,
      audio: { ...musicQuestion.audio, kind: "photo" as const },
    };
    expect(isMusicContestQuestion(wrongKind)).toBe(false);
  });
});
