import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MusicCard } from "@/components/music-card";
import { mediaUrl, type MediaItem } from "@/lib/api";
import { formatDateTime, formatFileSize } from "@/lib/format";

const MUSIC: MediaItem = {
  id: 42,
  filename: "contest1/зима.mp3",
  folder: "contest1",
  original_name: "зима.mp3",
  mime_type: "audio/mpeg",
  size: 3145728,
  kind: "music",
  created_at: "2027-01-01T12:00:00Z",
};

describe("MusicCard", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  it("показывает название, бейдж «Музыка», размер и дату, а src берёт из mediaUrl", () => {
    render(<MusicCard item={MUSIC} />);

    const article = screen.getByRole("article", { name: "зима.mp3" });
    expect(within(article).getByRole("heading", { name: "зима.mp3" })).toBeInTheDocument();
    expect(within(article).getByText("Музыка")).toBeInTheDocument();
    expect(within(article).getByText(formatFileSize(MUSIC.size))).toBeInTheDocument();

    const time = article.querySelector("time");
    expect(time).not.toBeNull();
    expect(time).toHaveAttribute("datetime", MUSIC.created_at);
    expect(time?.textContent).toBe(formatDateTime(MUSIC.created_at));

    const audio = article.querySelector("audio");
    expect(audio).not.toBeNull();
    expect(audio?.getAttribute("src")).toBe(mediaUrl(MUSIC));
    expect(audio?.getAttribute("src")).toBe(
      "http://localhost:8000/api/v1/media/music/contest1/%D0%B7%D0%B8%D0%BC%D0%B0.mp3",
    );

    expect(
      within(article).getByRole("button", { name: "Воспроизвести „зима.mp3“" }),
    ).toBeInTheDocument();
    expect(
      within(article).queryByRole("group", { name: "Прослушать фрагмент" }),
    ).not.toBeInTheDocument();
    expect(
      within(article).queryByRole("button", { name: /фрагмент/i }),
    ).not.toBeInTheDocument();
  });

  it("принимает свой title, caption, eyebrow и showMeta={false} без контекста медиатеки", () => {
    const { container } = render(
      <MusicCard
        item={MUSIC}
        title="Мелодия №1"
        eyebrow="Премьера"
        caption="Конкурсный трек"
        showMeta={false}
        className="contest-track"
      />,
    );

    const article = screen.getByRole("article", { name: "Мелодия №1" });
    expect(article).toHaveClass("music-card", "contest-track");
    expect(screen.getByRole("heading", { name: "Мелодия №1" })).toBeInTheDocument();
    expect(screen.getByText("Премьера")).toBeInTheDocument();
    expect(screen.queryByText("Музыка")).not.toBeInTheDocument();
    expect(screen.getByText("Конкурсный трек")).toBeInTheDocument();

    expect(article.querySelector("time")).toBeNull();
    expect(screen.queryByText(formatFileSize(MUSIC.size))).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Воспроизвести „Мелодия №1“" }),
    ).toBeInTheDocument();

    // Ни изображений, ни ссылок на /media — карточка самостоятельна.
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('a[href*="/media"]')).toBeNull();
  });

  it("показывает кнопки фрагментов и запускает нужный фрагмент, только когда передан проп", () => {
    const { container, rerender } = render(<MusicCard item={MUSIC} />);
    expect(
      screen.queryByRole("group", { name: "Прослушать фрагмент" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /фрагмент/i })).not.toBeInTheDocument();

    rerender(<MusicCard item={MUSIC} fragmentDurations={[3, 7, 15]} />);

    const group = screen.getByRole("group", { name: "Прослушать фрагмент" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["3с", "7с", "15с"]);
    expect(
      within(group).getByRole("button", {
        name: "Воспроизвести фрагмент 3с из „зима.mp3“",
      }),
    ).toBeInTheDocument();

    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      writable: true,
      value: 25,
    });
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    fireEvent.click(
      within(group).getByRole("button", {
        name: "Воспроизвести фрагмент 7с из „зима.mp3“",
      }),
    );

    expect(audio.currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(1);
    expect(
      within(group).getByRole("button", {
        name: "Воспроизвести фрагмент 7с из „зима.mp3“",
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
