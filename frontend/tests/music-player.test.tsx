import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MusicPlayer } from "@/components/music-player";
import { formatDuration } from "@/lib/format";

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

function setMediaTime(audio: HTMLAudioElement, value: number) {
  Object.defineProperty(audio, "currentTime", {
    configurable: true,
    writable: true,
    value,
  });
}

function setMediaDuration(audio: HTMLAudioElement, value: number) {
  Object.defineProperty(audio, "duration", { configurable: true, value });
}

function fragmentButtonName(seconds: number, title = TITLE) {
  return `Воспроизвести фрагмент ${seconds}с из „${title}“`;
}

function renderFragmentPlayer(title = TITLE) {
  return render(
    <MusicPlayer src={SRC} title={title} fragmentDurations={[3, 7, 15]} />,
  );
}

describe("MusicPlayer", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it("без fragmentDurations не показывает группу и кнопки фрагментов", () => {
    renderPlayer();

    expect(
      screen.queryByRole("group", { name: "Прослушать фрагмент" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /фрагмент/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Фрагмент")).not.toBeInTheDocument();
  });

  it("показывает ровно три кнопки фрагментов в порядке 3с, 7с, 15с", () => {
    renderFragmentPlayer();

    const group = screen.getByRole("group", { name: "Прослушать фрагмент" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["3с", "7с", "15с"]);
    buttons.forEach((button) => {
      expect(button).toHaveAttribute("type", "button");
      expect(button).toHaveAttribute("aria-pressed", "false");
    });
    expect(
      within(group).getByRole("button", { name: fragmentButtonName(3) }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("button", { name: fragmentButtonName(7) }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("button", { name: fragmentButtonName(15) }),
    ).toBeInTheDocument();
    expect(screen.getByText("Фрагмент")).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
  });

  it("клик по каждой кнопке сбрасывает позицию и запускает play с начала", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 27);
    fireEvent.loadedMetadata(audio);

    for (const seconds of [3, 7, 15]) {
      setMediaTime(audio, 27);
      await user.click(
        screen.getByRole("button", { name: fragmentButtonName(seconds) }),
      );

      expect(audio.currentTime).toBe(0);
      expect(screen.getByText("0:00 / 1:00")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: fragmentButtonName(seconds) }),
      ).toHaveAttribute("aria-pressed", "true");
      for (const other of [3, 7, 15].filter((value) => value !== seconds)) {
        expect(
          screen.getByRole("button", { name: fragmentButtonName(other) }),
        ).toHaveAttribute("aria-pressed", "false");
      }
      expect(screen.getByText(`Играет фрагмент ${seconds}с`)).toBeInTheDocument();
    }

    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(3);
  });

  it.each([3, 7, 15])(
    "останавливает фрагмент %iс по фактической позиции currentTime",
    async (seconds) => {
      const user = userEvent.setup();
      const { container } = renderFragmentPlayer();
      const audio = getAudio(container);
      setMediaDuration(audio, 30);
      setMediaTime(audio, 0);
      fireEvent.loadedMetadata(audio);
      const button = screen.getByRole("button", { name: fragmentButtonName(seconds) });

      await user.click(button);
      fireEvent.play(audio);
      expect(button).toHaveAttribute("aria-pressed", "true");

      setMediaTime(audio, seconds - 0.2);
      fireEvent.timeUpdate(audio);
      expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
      expect(button).toHaveAttribute("aria-pressed", "true");

      setMediaTime(audio, seconds);
      fireEvent.timeUpdate(audio);

      expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
      expect(audio.currentTime).toBe(seconds);
      expect(button).toHaveAttribute("aria-pressed", "false");
      expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          `${formatDuration(seconds)} / ${formatDuration(30)}`,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("slider", { name: "Позиция воспроизведения" }),
      ).toHaveAttribute("aria-valuetext", `${formatDuration(seconds)} из ${formatDuration(30)}`);
    },
  );

  it("полный трек без кнопок фрагментов не получает фрагментный лимит", () => {
    const { container } = renderPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 30);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);

    fireEvent.play(audio);
    setMediaTime(audio, 20);
    fireEvent.timeUpdate(audio);

    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(screen.getByText("0:20 / 0:30")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Пауза „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("повторный клик по той же кнопке перезапускает фрагмент с нуля", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button7 = screen.getByRole("button", { name: fragmentButtonName(7) });

    await user.click(button7);
    fireEvent.play(audio);
    setMediaTime(audio, 5);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(button7).toHaveAttribute("aria-pressed", "true");

    await user.click(button7);

    expect(audio.currentTime).toBe(0);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(button7).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("0:00 / 1:00")).toBeInTheDocument();

    setMediaTime(audio, 6.8);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("другая кнопка меняет лимит: старый снимается, новый стартует с нуля", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });
    const button7 = screen.getByRole("button", { name: fragmentButtonName(7) });

    await user.click(button3);
    fireEvent.play(audio);
    setMediaTime(audio, 2);
    fireEvent.timeUpdate(audio);
    expect(button3).toHaveAttribute("aria-pressed", "true");

    await user.click(button7);
    expect(audio.currentTime).toBe(0);
    expect(button3).toHaveAttribute("aria-pressed", "false");
    expect(button7).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Играет фрагмент 7с")).toBeInTheDocument();

    // Старый лимит 3с больше не действует — новая граница 7с.
    setMediaTime(audio, 3.1);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(button7).toHaveAttribute("aria-pressed", "true");

    await user.click(button3);
    expect(button3).toHaveAttribute("aria-pressed", "true");
    expect(button7).toHaveAttribute("aria-pressed", "false");
    setMediaTime(audio, 3);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    expect(button3).toHaveAttribute("aria-pressed", "false");
  });

  it("ручная пауза снимает лимит, а обычный Play после неё ведёт полный трек", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });

    await user.click(button3);
    fireEvent.play(audio);
    setMediaTime(audio, 1);
    fireEvent.timeUpdate(audio);

    await user.click(screen.getByRole("button", { name: `Пауза „${TITLE}“` }));

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    expect(button3).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }));
    fireEvent.play(audio);
    setMediaTime(audio, 5);
    fireEvent.timeUpdate(audio);

    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(button3).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: `Пауза „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("ручная перемотка ползунком снимает фрагментный лимит", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });

    await user.click(button3);
    fireEvent.play(audio);
    setMediaTime(audio, 1);
    fireEvent.timeUpdate(audio);

    fireEvent.change(screen.getByRole("slider", { name: "Позиция воспроизведения" }), {
      target: { value: "20" },
    });

    expect(audio.currentTime).toBe(20);
    expect(button3).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();

    setMediaTime(audio, 21);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: `Пауза „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("после автоматической остановки обычный Play продолжает трек без лимита", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });

    await user.click(button3);
    fireEvent.play(audio);
    setMediaTime(audio, 3);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    expect(button3).toHaveAttribute("aria-pressed", "false");

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }));
    fireEvent.play(audio);
    setMediaTime(audio, 5);
    fireEvent.timeUpdate(audio);

    expect(audio.currentTime).toBe(5);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(button3).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: `Пауза „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("другой плеер останавливает фрагмент и снимает его лимит", async () => {
    const user = userEvent.setup();
    render(
      <>
        <MusicPlayer
          src="http://localhost:8000/api/v1/media/music/first.mp3"
          title="Первый"
          fragmentDurations={[3, 7, 15]}
        />
        <MusicPlayer
          src="http://localhost:8000/api/v1/media/music/second.mp3"
          title="Второй"
          fragmentDurations={[3, 7, 15]}
        />
      </>,
    );
    const audios = document.querySelectorAll("audio");
    const firstAudio = audios[0];
    const secondAudio = audios[1];
    setMediaDuration(firstAudio, 30);
    setMediaTime(firstAudio, 0);
    fireEvent.loadedMetadata(firstAudio);
    const firstButton7 = screen.getByRole("button", {
      name: fragmentButtonName(7, "Первый"),
    });

    await user.click(firstButton7);
    fireEvent.play(firstAudio);
    setMediaTime(firstAudio, 1);
    fireEvent.timeUpdate(firstAudio);
    expect(firstButton7).toHaveAttribute("aria-pressed", "true");

    await user.click(
      screen.getByRole("button", { name: fragmentButtonName(3, "Второй") }),
    );
    fireEvent.play(secondAudio);

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(firstButton7).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.queryByText("Играет фрагмент 7с"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Играет фрагмент 3с")).toBeInTheDocument();

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    setMediaTime(firstAudio, 10);
    fireEvent.timeUpdate(firstAudio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("смена src очищает лимит и активную кнопку, старый лимит не действует", async () => {
    const user = userEvent.setup();
    const { container, rerender } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);

    await user.click(screen.getByRole("button", { name: fragmentButtonName(3) }));
    fireEvent.play(audio);
    setMediaTime(audio, 1);
    fireEvent.timeUpdate(audio);
    expect(
      screen.getByRole("button", { name: fragmentButtonName(3) }),
    ).toHaveAttribute("aria-pressed", "true");

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    rerender(
      <MusicPlayer
        src="http://localhost:8000/api/v1/media/music/other.mp3"
        title={TITLE}
        fragmentDurations={[3, 7, 15]}
      />,
    );

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: fragmentButtonName(3) }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();

    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    setMediaTime(audio, 5);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("размонтирование останавливает трек и отменяет отложенную проверку", () => {
    vi.useFakeTimers();
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame");
    const { container, unmount } = renderFragmentPlayer("Первый");
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    fireEvent.click(
      screen.getByRole("button", { name: fragmentButtonName(3, "Первый") }),
    );
    fireEvent.play(audio);
    expect(
      screen.getByRole("button", { name: fragmentButtonName(3, "Первый") }),
    ).toHaveAttribute("aria-pressed", "true");

    unmount();

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(cancelSpy).toHaveBeenCalled();
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();

    const next = renderFragmentPlayer("Второй");
    const nextAudio = getAudio(next.container);
    setMediaTime(nextAudio, 10);
    vi.advanceTimersByTime(100);

    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: fragmentButtonName(3, "Второй") }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("ошибка загрузки или декодирования сбрасывает фрагмент", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });

    await user.click(button3);
    expect(button3).toHaveAttribute("aria-pressed", "true");

    fireEvent.error(audio);

    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось воспроизвести файл");
    expect(button3).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
  });

  it("отказ audio.play() при запуске фрагмента сбрасывает лимит и показывает ошибку", async () => {
    const user = userEvent.setup();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
      new Error("NotSupportedError"),
    );
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    const button7 = screen.getByRole("button", { name: fragmentButtonName(7) });

    await user.click(button7);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось воспроизвести файл",
    );
    expect(button7).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();

    setMediaTime(audio, 10);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("короткий трек доигрывает до ended без ошибки и без лишнего лимита", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 2);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button15 = screen.getByRole("button", { name: fragmentButtonName(15) });

    await user.click(button15);
    fireEvent.play(audio);
    setMediaTime(audio, 2);
    fireEvent.timeUpdate(audio);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(button15).toHaveAttribute("aria-pressed", "true");

    fireEvent.ended(audio);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(audio.currentTime).toBe(0);
    expect(button15).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("0:00 / 0:02")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("кнопки фрагментов доступны с клавиатуры, Enter и Space запускают фрагмент", async () => {
    const user = userEvent.setup();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 90);
    fireEvent.loadedMetadata(audio);

    await user.tab();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toHaveFocus();
    await user.tab();
    expect(
      screen.getByRole("slider", { name: "Позиция воспроизведения" }),
    ).toHaveFocus();
    await user.tab();
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });
    expect(button3).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(button3).toHaveAttribute("aria-pressed", "true");

    await user.tab();
    const button7 = screen.getByRole("button", { name: fragmentButtonName(7) });
    expect(button7).toHaveFocus();
    await user.keyboard(" ");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
    expect(button7).toHaveAttribute("aria-pressed", "true");
    expect(button3).toHaveAttribute("aria-pressed", "false");
  });

  it("не останавливает фрагмент по прошедшему времени, пока currentTime меньше границы", () => {
    vi.useFakeTimers();
    const { container } = renderFragmentPlayer();
    const audio = getAudio(container);
    setMediaDuration(audio, 60);
    setMediaTime(audio, 0);
    fireEvent.loadedMetadata(audio);
    const button3 = screen.getByRole("button", { name: fragmentButtonName(3) });

    fireEvent.click(button3);
    fireEvent.play(audio);
    vi.advanceTimersByTime(5000);

    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
    expect(button3).toHaveAttribute("aria-pressed", "true");

    setMediaTime(audio, 3.2);
    fireEvent.timeUpdate(audio);

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    expect(button3).toHaveAttribute("aria-pressed", "false");
  });
});
