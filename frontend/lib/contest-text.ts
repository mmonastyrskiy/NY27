import type { ContestFormat } from "@/lib/api";

/** Заголовок конкурса без технической точки в конце — как в макете. */
export function contestDisplayTitle(title: string): string {
  return title.trim().replace(/\.+$/, "");
}

/** «Отгадать по картинке (11шт)» → «Отгадать по картинке». */
export function contestDisplaySubtitle(subtitle: string): string {
  return subtitle
    .replace(/\s*\(\s*\d+\s*шт\.?\s*\)\s*$/i, "")
    .trim();
}

export function picturesWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return "картинка";
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "картинки";
  }
  return "картинок";
}

export function picturesCountLabel(count: number): string {
  return `${count} ${picturesWord(count)}`;
}

export function riddlesWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return "загадка";
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "загадки";
  }
  return "загадок";
}

/** «17 загадок с эмодзи» — счётчик заданий emoji-конкурса. */
export function riddlesCountLabel(count: number): string {
  return `${count} ${riddlesWord(count)} с эмодзи`;
}

export function songsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return "песня";
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "песни";
  }
  return "песен";
}

/** «16 песен» — счётчик заданий музыкального конкурса. */
export function songsCountLabel(count: number): string {
  return `${count} ${songsWord(count)}`;
}

/** Счётчик заданий по формату конкурса. */
export function tasksCountLabel(count: number, format: ContestFormat): string {
  if (format === "emoji") {
    return riddlesCountLabel(count);
  }
  if (format === "music") {
    return songsCountLabel(count);
  }
  return picturesCountLabel(count);
}

export function contestsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return "конкурс";
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "конкурса";
  }
  return "конкурсов";
}
