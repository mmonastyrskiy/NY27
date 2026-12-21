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
