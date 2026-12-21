import type { ContestQuestion, ContestSummary, MediaItem } from "@/lib/api";

export const CONTEST_SUMMARY: ContestSummary = {
  slug: "ti-cozel",
  title: "Ти – козел. Крылатые фразы.",
  subtitle: "Отгадать по картинке (11шт)",
  question_count: 11,
  status: "soon",
};

export function makeContestQuestions(count = 11): ContestQuestion[] {
  return Array.from({ length: count }, (_, index) => {
    const position = index + 1;
    const id = `q${String(position).padStart(2, "0")}`;
    const image: MediaItem = {
      id: 100 + position,
      filename: `ti-cozel/${position}.jpg`,
      folder: "ti-cozel",
      original_name: `${position}.jpg`,
      mime_type: "image/jpeg",
      size: 1024,
      kind: "photo",
      created_at: "2027-01-01T00:00:00Z",
    };
    return { id, position, image };
  });
}
