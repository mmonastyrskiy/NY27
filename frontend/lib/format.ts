const SIZE_UNITS = ["КБ", "МБ", "ГБ", "ТБ"] as const;

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }
  if (bytes < 1024) {
    return `${bytes} Б`;
  }

  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < SIZE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const formatted = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(value);
  return `${formatted} ${SIZE_UNITS[unitIndex]}`;
}

/** Длительность медиа (видео или аудио) в формате `мм:сс` или `ч:мм:сс`. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  const paddedRemainder = String(remainder).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedRemainder}`;
  }
  return `${minutes}:${paddedRemainder}`;
}

export interface FormatDateTimeOptions {
  /** Явный часовой пояс (IANA). Без него используется локальный пояс браузера. */
  timeZone?: string;
}

export function formatDateTime(iso: string, options: FormatDateTimeOptions = {}): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(options.timeZone ? { timeZone: options.timeZone } : {}),
  });
}
