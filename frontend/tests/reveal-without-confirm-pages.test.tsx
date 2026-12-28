import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    fetchContestQuestions: vi.fn(),
    revealContestAnswer: vi.fn(),
  };
});
vi.mock("@/lib/slide-mode-server", () => ({ isSlideModeEnabled: vi.fn() }));
vi.mock("@/lib/reverse-songs-server", () => ({ isReverseSongsEnabled: vi.fn() }));

import EmojiContestPage from "@/app/contests/emoji/page";
import MusicContestPage from "@/app/contests/music/page";
import TiCozelContestPage from "@/app/contests/ti-cozel/page";
import { fetchContestQuestions, revealContestAnswer } from "@/lib/api";
import { isReverseSongsEnabled } from "@/lib/reverse-songs-server";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

import {
  makeContestQuestions,
  makeEmojiQuestions,
  makeMusicQuestions,
} from "./contest-fixtures";

type FormatKey = "image" | "emoji" | "music";

const FORMATS: ReadonlyArray<{ format: FormatKey; slug: string }> = [
  { format: "image", slug: "ti-cozel" },
  { format: "emoji", slug: "emoji" },
  { format: "music", slug: "music" },
];

async function renderPage(format: FormatKey): Promise<void> {
  if (format === "image") {
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeContestQuestions(3));
    render(await TiCozelContestPage());
    return;
  }
  if (format === "emoji") {
    vi.mocked(fetchContestQuestions).mockResolvedValue(makeEmojiQuestions(3));
    render(await EmojiContestPage());
    return;
  }
  vi.mocked(fetchContestQuestions).mockResolvedValue(makeMusicQuestions(3));
  render(await MusicContestPage());
}

describe("Передача REVEAL_WITHOUT_CONFIRM на страницы конкурсов", () => {
  beforeEach(() => {
    vi.mocked(fetchContestQuestions).mockReset();
    vi.mocked(revealContestAnswer).mockReset();
    vi.mocked(revealContestAnswer).mockImplementation(async (_slug, questionId) => ({
      question_id: questionId,
      answer: `Канон ${questionId}`,
    }));
    vi.mocked(isSlideModeEnabled).mockReturnValue(false);
    vi.mocked(isReverseSongsEnabled).mockReturnValue(false);
    vi.stubEnv("RANDOM_ORDER", "0");
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(FORMATS)(
    "$slug: REVEAL_WITHOUT_CONFIRM=1 передаёт skipRevealConfirm и пропускает окно",
    async ({ format, slug }) => {
      vi.stubEnv("REVEAL_WITHOUT_CONFIRM", "1");
      const user = userEvent.setup();
      await renderPage(format);

      const trigger = screen.getByRole("button", { name: "Показать ответ к заданию №1" });
      expect(trigger).not.toHaveAttribute("aria-haspopup");
      await user.click(trigger);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(revealContestAnswer).toHaveBeenCalledWith(slug, "q01");
      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent("Канон q01");
      });
      expect(screen.getByDisplayValue("Канон q01")).toBeDisabled();
    },
  );

  it.each(FORMATS)(
    "$slug: без REVEAL_WITHOUT_CONFIRM показывается подтверждение",
    async ({ format }) => {
      const user = userEvent.setup();
      await renderPage(format);

      const trigger = screen.getByRole("button", { name: "Показать ответ к заданию №1" });
      expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
      await user.click(trigger);

      expect(screen.getByRole("dialog")).toHaveAccessibleName("Показать ответ к заданию №1?");
      expect(revealContestAnswer).not.toHaveBeenCalled();
    },
  );

  it("видимое значение, отличное от 1, не включает пропуск подтверждения", async () => {
    vi.stubEnv("REVEAL_WITHOUT_CONFIRM", "true");
    const user = userEvent.setup();
    await renderPage("emoji");

    const trigger = screen.getByRole("button", { name: "Показать ответ к заданию №1" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(revealContestAnswer).not.toHaveBeenCalled();
  });
});
