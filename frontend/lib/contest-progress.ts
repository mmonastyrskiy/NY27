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
  /** Исполнители решённых музыкальных заданий (необязательно). */
  artists?: Record<string, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface ParsedContestProgress {
  solved: Record<string, string>;
  artists: Record<string, string>;
}

/**
 * Разобрать сохранённый прогресс и оставить только известные задания.
 * Повреждённые данные и чужие id из старого прогресса игнорируются.
 * `artists` необязателен: старые записи без него остаются валидными.
 */
function parseContestProgressData(
  raw: string | null,
  knownQuestionIds: Iterable<string>,
): ParsedContestProgress {
  const empty: ParsedContestProgress = { solved: {}, artists: {} };
  if (!raw) {
    return empty;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.solved)) {
    return empty;
  }

  const known = new Set(knownQuestionIds);
  const solved: Record<string, string> = {};
  for (const [questionId, answer] of Object.entries(parsed.solved)) {
    if (known.has(questionId) && typeof answer === "string" && answer.trim()) {
      solved[questionId] = answer;
    }
  }

  const artists: Record<string, string> = {};
  if (isRecord(parsed.artists)) {
    for (const [questionId, artist] of Object.entries(parsed.artists)) {
      if (
        known.has(questionId) &&
        questionId in solved &&
        typeof artist === "string" &&
        artist.trim()
      ) {
        artists[questionId] = artist;
      }
    }
  }
  return { solved, artists };
}

export function parseContestProgress(
  raw: string | null,
  knownQuestionIds: Iterable<string>,
): Record<string, string> {
  return parseContestProgressData(raw, knownQuestionIds).solved;
}

export function parseContestProgressArtists(
  raw: string | null,
  knownQuestionIds: Iterable<string>,
): Record<string, string> {
  return parseContestProgressData(raw, knownQuestionIds).artists;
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

export function readContestProgressArtists(
  knownQuestionIds: Iterable<string>,
  contest: string = "ti-cozel",
): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    return parseContestProgressArtists(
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
  artists: Record<string, string> = {},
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
    const savedArtists: Record<string, string> = {};
    for (const [questionId, artist] of Object.entries(artists)) {
      if (questionId in solved && artist.trim()) {
        savedArtists[questionId] = artist;
      }
    }
    const progress: ContestProgress = { version: 1, solved };
    if (Object.keys(savedArtists).length > 0) {
      progress.artists = savedArtists;
    }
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
