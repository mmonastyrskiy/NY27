/** Ключ прогресса первого конкурса — сохранён для обратной совместимости. */
export const CONTEST_PROGRESS_KEY = "ny27:ti-cozel:progress";
export const EMOJI_CONTEST_PROGRESS_KEY = "ny27:emoji:progress";
export const MUSIC_CONTEST_PROGRESS_KEY = "ny27:music:progress";

/** Ключ прогресса конкурса по его slug: `ny27:<slug>:progress`. */
export function contestProgressKey(slug: string): string {
  return `ny27:${slug}:progress`;
}

function resolveProgressKey(slugOrKey: string): string {
  return slugOrKey.startsWith("ny27:") ? slugOrKey : contestProgressKey(slugOrKey);
}

export interface ContestProgress {
  version: 1;
  solved: Record<string, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Разобрать сохранённый прогресс и оставить только известные задания.
 * Повреждённые данные и чужие id из старого прогресса игнорируются.
 */
export function parseContestProgress(
  raw: string | null,
  knownQuestionIds: Iterable<string>,
): Record<string, string> {
  if (!raw) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.solved)) {
    return {};
  }

  const known = new Set(knownQuestionIds);
  const solved: Record<string, string> = {};
  for (const [questionId, answer] of Object.entries(parsed.solved)) {
    if (known.has(questionId) && typeof answer === "string" && answer.trim()) {
      solved[questionId] = answer;
    }
  }
  return solved;
}

export function readContestProgress(
  knownQuestionIds: Iterable<string>,
  contest: string = "ti-cozel",
): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    return parseContestProgress(
      window.localStorage.getItem(resolveProgressKey(contest)),
      knownQuestionIds,
    );
  } catch {
    return {};
  }
}

export function writeContestProgress(
  solved: Record<string, string>,
  contest: string = "ti-cozel",
): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const key = resolveProgressKey(contest);
    if (Object.keys(solved).length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    const progress: ContestProgress = { version: 1, solved };
    window.localStorage.setItem(key, JSON.stringify(progress));
  } catch {
    // При недоступном localStorage прогресс просто не сохранится.
  }
}

export function clearContestProgress(contest: string = "ti-cozel"): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(resolveProgressKey(contest));
  } catch {
    // Хранилище недоступно — очищать нечего.
  }
}
