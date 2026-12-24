export type MediaKind = "photo" | "video" | "music";

export interface MediaItem {
  id: number;
  filename: string;
  folder: string;
  original_name: string;
  mime_type: string;
  size: number;
  kind: MediaKind;
  created_at: string;
}

export interface MediaQuery {
  kind?: MediaKind;
  folder?: string;
  limit?: number;
  offset?: number;
}

export type ContestStatus = "open" | "soon";
export type ContestFormat = "image" | "emoji" | "music";

export interface ContestSummary {
  slug: string;
  number: number;
  format: ContestFormat;
  title: string;
  subtitle: string;
  question_count: number;
  status: ContestStatus;
}

export interface ImageContestQuestion {
  id: string;
  position: number;
  image: MediaItem;
}

export interface EmojiContestQuestion {
  id: string;
  position: number;
  emoji: string;
}

export interface MusicContestQuestion {
  id: string;
  position: number;
  audio: MediaItem;
}

/** Задание конкурса: image — картинка, emoji — строка эмодзи, music — аудиофайл. */
export type ContestQuestion =
  | ImageContestQuestion
  | EmojiContestQuestion
  | MusicContestQuestion;

export function isImageContestQuestion(
  question: ContestQuestion,
): question is ImageContestQuestion {
  return "image" in question && question.image !== null && question.image !== undefined;
}

export function isEmojiContestQuestion(
  question: ContestQuestion,
): question is EmojiContestQuestion {
  return "emoji" in question && typeof question.emoji === "string";
}

export function isMusicContestQuestion(
  question: ContestQuestion,
): question is MusicContestQuestion {
  return (
    "audio" in question &&
    question.audio !== null &&
    question.audio !== undefined &&
    question.audio.kind === "music"
  );
}

export interface AnswerResult {
  question_id: string;
  correct: boolean;
  answer?: string;
  artist?: string;
}

export interface RevealAnswerResult {
  question_id: string;
  answer: string;
  artist?: string;
}

const PUBLIC_API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/+$/,
  "",
);

// На сервере (SSR) в Docker используется внутреннее имя сервиса, в браузере — публичный URL.
const SERVER_API_URL = (process.env.API_URL_INTERNAL ?? PUBLIC_API_URL).replace(/\/+$/, "");

function getApiBaseUrl(): string {
  return typeof window === "undefined" ? SERVER_API_URL : PUBLIC_API_URL;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function toApiError(response: Response): Promise<ApiError> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Тело может быть не JSON — ниже используем сообщение по умолчанию.
  }

  let detail = `Запрос не выполнен (HTTP ${response.status})`;
  let code: string | undefined;
  if (isRecord(payload)) {
    if (typeof payload.detail === "string") {
      detail = payload.detail;
    }
    if (typeof payload.code === "string") {
      code = payload.code;
    }
  }
  return new ApiError(detail, response.status, code);
}

export async function fetchMedia(query: MediaQuery = {}): Promise<MediaItem[]> {
  const searchParams = new URLSearchParams();
  if (query.kind !== undefined) {
    searchParams.set("kind", query.kind);
  }
  if (query.folder !== undefined) {
    searchParams.set("folder", query.folder);
  }
  if (query.limit !== undefined) {
    searchParams.set("limit", String(query.limit));
  }
  if (query.offset !== undefined) {
    searchParams.set("offset", String(query.offset));
  }
  const search = searchParams.toString();
  const response = await fetch(`${getApiBaseUrl()}/api/v1/media${search ? `?${search}` : ""}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as MediaItem[];
}

export async function uploadMedia(kind: MediaKind, file: File): Promise<MediaItem> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${getApiBaseUrl()}/api/v1/upload/${kind}`, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as MediaItem;
}

export async function fetchContests(): Promise<ContestSummary[]> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/contests`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as ContestSummary[];
}

export async function fetchContestQuestions(slug: string): Promise<ContestQuestion[]> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/contests/${encodeURIComponent(slug)}/questions`,
    { cache: "no-store" },
  );
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as ContestQuestion[];
}

export async function submitContestAnswer(
  slug: string,
  questionId: string,
  answer: string,
): Promise<AnswerResult> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/contests/${encodeURIComponent(slug)}/answers`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question_id: questionId, answer }),
    },
  );
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as AnswerResult;
}

export async function revealContestAnswer(
  slug: string,
  questionId: string,
): Promise<RevealAnswerResult> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/contests/${encodeURIComponent(slug)}/reveal`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question_id: questionId }),
    },
  );
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as RevealAnswerResult;
}

export function mediaUrl(item: Pick<MediaItem, "kind" | "filename">): string {
  const encodedFilename = item.filename.split("/").map(encodeURIComponent).join("/");
  return `${PUBLIC_API_URL}/api/v1/media/${item.kind}/${encodedFilename}`;
}


export type SnowGlobeSource = "mock" | "prod";
export type SnowGlobeStatus = "open" | "sold_out" | "not_ready";
export type SnowGlobeStage = 1 | 2;

/** Публичный приз лотереи с тиражом и текущим остатком. */
export interface SnowGlobePrize {
  id: string;
  emoji: string;
  title: string;
  description: string;
  quantity_total: number;
  quantity_remaining: number;
}

/** Снимок приза в истории или в ответе второго этапа. */
export interface SnowGlobePrizeSnapshot {
  id: string;
  emoji: string;
  title: string;
  description: string;
}

export interface SnowGlobePendingTurn {
  id: string;
  number: number;
  opened_at: string;
}

export interface SnowGlobeNumbers {
  n: number;
  issued: number;
  available: number;
}

export interface SnowGlobeHistoryEntry {
  turn_id: string;
  number: number;
  prize: SnowGlobePrizeSnapshot;
  drawn_at: string;
}

export interface SnowGlobeState {
  requested_source: SnowGlobeSource;
  source: SnowGlobeSource;
  fallback_to_mock: boolean;
  status: SnowGlobeStatus;
  stage: SnowGlobeStage;
  pending_turn: SnowGlobePendingTurn | null;
  numbers: SnowGlobeNumbers;
  history: SnowGlobeHistoryEntry[];
  prizes: SnowGlobePrize[];
}

export interface SnowGlobeTurnResult {
  turn_id: string;
  number: number;
  opened_at: string;
  source: SnowGlobeSource;
}

export interface SnowGlobeRevealResult {
  turn_id: string;
  number: number;
  prize: SnowGlobePrizeSnapshot;
  drawn_at: string;
  source: SnowGlobeSource;
}

export async function fetchSnowGlobeState(): Promise<SnowGlobeState> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/snow-globe`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as SnowGlobeState;
}

/**
 * Все аудиофайлы фоновой музыки снежного шара.
 *
 * Источник — только папка `backend/music/snow-globe`. Порядок стабильный:
 * по имени файла с натуральной сортировкой номеров (`1`, `2`, `10`).
 */
export async function fetchSnowGlobeMusic(): Promise<MediaItem[]> {
  const pageSize = 200;
  const items: MediaItem[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchMedia({
      kind: "music",
      folder: "snow-globe",
      limit: pageSize,
      offset,
    });
    items.push(...page);
    if (page.length < pageSize) {
      break;
    }
    offset += page.length;
  }
  const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });
  return items.sort(
    (left, right) => collator.compare(left.filename, right.filename) || left.id - right.id,
  );
}

export async function startSnowGlobeTurn(): Promise<SnowGlobeTurnResult> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/snow-globe/turns`, {
    method: "POST",
    headers: { "X-Snow-Globe-Draw": "1" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as SnowGlobeTurnResult;
}

export async function revealSnowGlobePrize(turnId: string): Promise<SnowGlobeRevealResult> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/snow-globe/turns/${encodeURIComponent(turnId)}/reveal`,
    {
      method: "POST",
      headers: { "X-Snow-Globe-Draw": "1" },
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as SnowGlobeRevealResult;
}
