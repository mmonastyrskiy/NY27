import type {
  ContestSummary,
  EmojiContestQuestion,
  ImageContestQuestion,
  MediaItem,
  MusicContestQuestion,
} from "@/lib/api";

export const CONTEST_SUMMARY: ContestSummary = {
  slug: "ti-cozel",
  number: 1,
  format: "image",
  title: "Ти – козел. Крылатые фразы.",
  subtitle: "Отгадать по картинке (11шт)",
  question_count: 11,
  status: "soon",
};

export const EMOJI_CONTEST_SUMMARY: ContestSummary = {
  slug: "emoji",
  number: 2,
  format: "emoji",
  title: "Новогоднее кино по смайликам",
  subtitle: "Угадать по смайликам название новогоднего кино или мультфильмов (17шт)",
  question_count: 17,
  status: "open",
};

export const MUSIC_CONTEST_SUMMARY: ContestSummary = {
  slug: "music",
  number: 3,
  format: "music",
  title: "Угадай МЕЕЕ-лодию",
  subtitle: "Угадать песню по мелодии (16шт)",
  question_count: 16,
  status: "soon",
};

export const EMOJI_HINTS = [
  "🎭 🌙",
  "❄️ 👴",
  "❄️ 👑",
  "1️⃣ 2️⃣ 📅",
  "❄️ 👧",
  "🌙 🏡",
  "🧙‍♂️ ✨",
  "📱 🎄",
  "🎄 🎄 🎄",
  "🥈 ⛸️",
  "🛁 ✈️ 🍾",
  "🌰 🪖",
  "3️⃣ 🌰 👸",
  "⚡ 👓 🧙‍♂️",
  "🚂 ❄️ 🌌",
  "❄️ ❤️",
  "👑 ⏳ 🔄",
];

export function makeContestQuestions(count = 11): ImageContestQuestion[] {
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

export function makeEmojiQuestions(count = 17): EmojiContestQuestion[] {
  return Array.from({ length: count }, (_, index) => {
    const position = index + 1;
    return {
      id: `q${String(position).padStart(2, "0")}`,
      position,
      emoji: EMOJI_HINTS[index % EMOJI_HINTS.length],
    };
  });
}

export function makeMusicQuestions(count = 16): MusicContestQuestion[] {
  return Array.from({ length: count }, (_, index) => {
    const position = index + 1;
    const id = `q${String(position).padStart(2, "0")}`;
    const audio: MediaItem = {
      id: 200 + position,
      filename: `meee-lodiya/${position}.mp3`,
      folder: "meee-lodiya",
      original_name: `${position}.mp3`,
      mime_type: "audio/mpeg",
      size: 2048,
      kind: "music",
      created_at: "2027-01-01T00:00:00Z",
    };
    return { id, position, audio };
  });
}
