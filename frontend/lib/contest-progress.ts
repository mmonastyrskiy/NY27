export const CONTEST_PROGRESS_KEY = "ny27:ti-cozel:progress";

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

export function readContestProgress(knownQuestionIds: Iterable<string>): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    return parseContestProgress(window.localStorage.getItem(CONTEST_PROGRESS_KEY), knownQuestionIds);
  } catch {
    return {};
  }
}

export function writeContestProgress(solved: Record<string, string>): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (Object.keys(solved).length === 0) {
      window.localStorage.removeItem(CONTEST_PROGRESS_KEY);
      return;
    }
    const progress: ContestProgress = { version: 1, solved };
    window.localStorage.setItem(CONTEST_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // При недоступном localStorage прогресс просто не сохранится.
  }
}

export function clearContestProgress(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(CONTEST_PROGRESS_KEY);
  } catch {
    // Хранилище недоступно — очищать нечего.
  }
}
