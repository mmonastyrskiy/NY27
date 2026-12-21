import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MusicPlayer } from "@/components/music-player";

const SRC = "http://localhost:8000/api/v1/media/music/track.mp3";
const TITLE = "Зимняя мелодия";

function renderPlayer(title = TITLE) {
  return render(<MusicPlayer src={SRC} title={title} />);
}

function getAudio(container: HTMLElement): HTMLAudioElement {
  const audio = container.querySelector("audio");
  expect(audio).not.toBeNull();
  return audio as HTMLAudioElement;
}

describe("MusicPlayer", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  it("не запускает трек автоматически и показывает стартовое время", () => {
    const { container } = renderPlayer();
    const audio = getAudio(container);

    expect(audio).toHaveAttribute("src", SRC);
    expect(audio).toHaveAttribute("preload", "metadata");
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
    expect(screen.getByText("0:00 / 0:00")).toBeInTheDocument();
    expect(
      screen.getByRole("slider", { name: "Позиция воспроизведения" }),
    ).toBeInTheDocument();
  });

  it("Play вызывает audio.play(), а Pause — audio.pause()", async () => {
    const user = userEvent.setup();
    const { container } = renderPlayer();
    const audio = getAudio(container);

    await user.click(screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    fireEvent.play(audio);
    expect(
      screen.getByRole("button", { name: `Пауза „${TITLE}“` }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: `Пауза „${TITLE}“` }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    fireEvent.pause(audio);
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("loadedmetadata и timeupdate обновляют длительность, время и range", () => {
    const { container } = renderPlayer();
    const audio = getAudio(container);
    Object.defineProperty(audio, "duration", { configurable: true, value: 220 });

    fireEvent.loadedMetadata(audio);

    const seek = screen.getByRole("slider", { name: "Позиция воспроизведения" });
    expect(seek).toHaveAttribute("min", "0");
    expect(seek).toHaveAttribute("max", "220");
    expect(seek).toHaveAttribute("step", "0.1");
    expect(seek).toHaveAttribute("aria-valuetext", "0:00 из 3:40");
    expect(screen.getByText("0:00 / 3:40")).toBeInTheDocument();

    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      writable: true,
      value: 65,
    });
    fireEvent.timeUpdate(audio);

    expect(screen.getByText("1:05 / 3:40")).toBeInTheDocument();
    expect(seek).toHaveAttribute("aria-valuetext", "1:05 из 3:40");
  });

  it("перемотка меняет audio.currentTime", () => {
    const { container } = renderPlayer();
    const audio = getAudio(container);
    Object.defineProperty(audio, "duration", { configurable: true, value: 180 });
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      writable: true,
      value: 0,
    });
    fireEvent.loadedMetadata(audio);

    const seek = screen.getByRole("slider", { name: "Позиция воспроизведения" });
    fireEvent.change(seek, { target: { value: "90" } });

    expect(audio.currentTime).toBe(90);
    expect(screen.getByText("1:30 / 3:00")).toBeInTheDocument();
  });

  it("ended сбрасывает трек в начало и переводит кнопку в Play", async () => {
    const user = userEvent.setup();
    const { container } = renderPlayer();
    const audio = getAudio(container);
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      writable: true,
      value: 0,
    });
    fireEvent.loadedMetadata(audio);

    await user.click(screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }));
    fireEvent.play(audio);
    audio.currentTime = 100;
    fireEvent.timeUpdate(audio);
    fireEvent.ended(audio);

    expect(audio.currentTime).toBe(0);
    expect(screen.getByText("0:00 / 1:40")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("показывает понятное сообщение при ошибке загрузки или декодирования", () => {
    const { container } = renderPlayer();
    fireEvent.error(getAudio(container));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Не удалось воспроизвести файл",
    );
  });

  it("обрабатывает отказ audio.play() как ошибку, без unhandled rejection", async () => {
    const user = userEvent.setup();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
      new Error("NotSupportedError"),
    );
    renderPlayer();

    await user.click(screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось воспроизвести файл",
    );
  });

  it("останавливает другие плееры: одновременно играет только один трек", () => {
    render(
      <>
        <MusicPlayer src="http://localhost:8000/api/v1/media/music/first.mp3" title="Первый" />
        <MusicPlayer src="http://localhost:8000/api/v1/media/music/second.mp3" title="Второй" />
      </>,
    );
    const audios = document.querySelectorAll("audio");
    expect(audios).toHaveLength(2);

    fireEvent.play(audios[0]);
    expect(
      screen.getByRole("button", { name: "Пауза „Первый“" }),
    ).toBeInTheDocument();

    fireEvent.play(audios[1]);

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Пауза „Второй“" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Воспроизвести „Первый“" }),
    ).toBeInTheDocument();
  });

  it("останавливается при размонтировании и смене src", () => {
    const { container, rerender, unmount } = renderPlayer();
    const audio = getAudio(container);
    fireEvent.play(audio);

    rerender(
      <MusicPlayer src="http://localhost:8000/api/v1/media/music/other.mp3" title={TITLE} />,
    );
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    unmount();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("управляется с клавиатуры и имеет роли с доступными именами", async () => {
    const user = userEvent.setup();
    const { container } = renderPlayer();
    const audio = getAudio(container);
    Object.defineProperty(audio, "duration", { configurable: true, value: 90 });
    fireEvent.loadedMetadata(audio);

    const button = screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` });
    await user.tab();
    expect(button).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    const seek = screen.getByRole("slider", { name: "Позиция воспроизведения" });
    await user.tab();
    expect(seek).toHaveFocus();
  });
});
