import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MusicPlayer } from "@/components/music-player";

const SRC = "http://localhost:8000/api/v1/media/music/track.mp3";
const TITLE = "Зимняя мелодия";

interface FakeSource {
  buffer: AudioBuffer | null;
  onended: (() => void) | null;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface FakeDecodedBuffer extends AudioBuffer {
  readonly __channels: Float32Array[];
}

function makeDecodedBuffer(length = 300, sampleRate = 10): FakeDecodedBuffer {
  const data = Float32Array.from({ length }, (_, index) => index);
  return {
    numberOfChannels: 1,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (channel: number) => {
      if (channel !== 0) {
        throw new RangeError("Нет такого канала");
      }
      return data;
    },
    __channels: [data],
  } as unknown as FakeDecodedBuffer;
}

function makeReversedBuffer(
  numberOfChannels: number,
  length: number,
  sampleRate: number,
): AudioBuffer {
  const channels = Array.from(
    { length: numberOfChannels },
    () => new Float32Array(length),
  );
  return {
    numberOfChannels,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (channel: number) => channels[channel],
  } as unknown as AudioBuffer;
}

function setupReverseEnvironment() {
  const contexts: FakeAudioContext[] = [];
  const sources: FakeSource[] = [];
  const decoded = makeDecodedBuffer();

  class FakeAudioContext {
    state: AudioContextState = "running";
    sampleRate = decoded.sampleRate;
    destination = {} as AudioDestinationNode;
    decodeAudioData = vi.fn(async (_data: ArrayBuffer) => decoded);
    createBuffer = vi.fn(
      (numberOfChannels: number, length: number, sampleRate: number) =>
        makeReversedBuffer(numberOfChannels, length, sampleRate),
    );
    createBufferSource = vi.fn(() => {
      const source: FakeSource = {
        buffer: null,
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(source);
      return source as unknown as AudioBufferSourceNode;
    });
    resume = vi.fn(async () => {
      this.state = "running";
    });
    close = vi.fn(async () => {
      this.state = "closed";
    });

    constructor() {
      contexts.push(this);
    }
  }

  vi.stubGlobal("AudioContext", FakeAudioContext);
  const fetchMock = vi.fn(async () =>
    ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    }) as Response,
  );
  vi.stubGlobal("fetch", fetchMock);
  return { contexts, sources, decoded, fetchMock };
}

function renderReversePlayer(
  props: Partial<Parameters<typeof MusicPlayer>[0]> = {},
) {
  return render(
    <MusicPlayer
      src={SRC}
      title={TITLE}
      fragmentDurations={[3, 7, 15]}
      reverseFragments
      {...props}
    />,
  );
}

function getAudio(container: HTMLElement): HTMLAudioElement {
  const audio = container.querySelector("audio");
  expect(audio).not.toBeNull();
  return audio as HTMLAudioElement;
}

function reverseButtonName(seconds: number, title = TITLE) {
  return `Воспроизвести фрагмент ${seconds}с наоборот из „${title}“`;
}

function captureAnimationFrames() {
  let nextId = 1;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    const id = nextId;
    nextId += 1;
    frames.set(id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames.delete(id);
  });
  return {
    frames,
    last() {
      const entries = Array.from(frames.values());
      return entries[entries.length - 1];
    },
  };
}

describe("MusicPlayer: обратные фрагменты и автозапуск", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([3, 7, 15])(
    "играет первые %i секунд наоборот, не запуская HTMLAudio",
    async (seconds) => {
      const env = setupReverseEnvironment();
      const user = userEvent.setup();
      renderReversePlayer();
      const button = screen.getByRole("button", {
        name: reverseButtonName(seconds),
      });

      await user.click(button);

      await waitFor(() => {
        expect(env.sources).toHaveLength(1);
      });
      const source = env.sources[0];
      expect(source.start).toHaveBeenCalledTimes(1);
      expect(env.fetchMock).toHaveBeenCalledWith(SRC);
      const createdBuffer = source.buffer;
      expect(createdBuffer).not.toBeNull();
      expect(createdBuffer?.duration).toBe(seconds);
      expect(createdBuffer?.length).toBe(seconds * env.decoded.sampleRate);
      expect(Array.from(createdBuffer?.getChannelData(0) ?? [])).toEqual(
        Array.from({ length: seconds * 10 }, (_, index) => seconds * 10 - 1 - index),
      );
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(button).toHaveAccessibleName(reverseButtonName(seconds));
      expect(screen.getByText(`Играет фрагмент ${seconds}с наоборот`)).toBeInTheDocument();
      expect(screen.getByText(`0:${String(seconds).padStart(2, "0")} / 0:30`)).toBeInTheDocument();
    },
  );

  it("останавливается на конце фрагмента и не продолжает трек вперёд", async () => {
    const env = setupReverseEnvironment();
    const frames = captureAnimationFrames();
    vi.spyOn(performance, "now").mockReturnValue(1_000);
    const { container } = renderReversePlayer();
    const audio = getAudio(container);

    fireEvent.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    await waitFor(() => expect(env.sources).toHaveLength(1));

    const firstTick = frames.last();
    expect(firstTick).toBeDefined();
    act(() => firstTick?.(2_000));
    expect(screen.getByText("0:02 / 0:30")).toBeInTheDocument();
    expect(screen.getByText("Играет фрагмент 3с наоборот")).toBeInTheDocument();

    const secondTick = frames.last();
    expect(secondTick).toBeDefined();
    act(() => secondTick?.(4_000));

    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
    expect(screen.getByText("0:00 / 0:30")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: reverseButtonName(3) })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
  });

  it("повторный клик перезапускает, а другая кнопка заменяет обратный фрагмент", async () => {
    const env = setupReverseEnvironment();
    const frames = captureAnimationFrames();
    const user = userEvent.setup();
    renderReversePlayer();

    await user.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    await waitFor(() => expect(env.sources).toHaveLength(1));
    const first = env.sources[0];

    await user.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    await waitFor(() => expect(env.sources).toHaveLength(2));
    expect(first.stop).toHaveBeenCalled();
    expect(env.sources[1].start).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: reverseButtonName(7) }));
    await waitFor(() => expect(env.sources).toHaveLength(3));
    expect(env.sources[1].stop).toHaveBeenCalled();
    expect(env.sources[2].buffer?.duration).toBe(7);
    expect(screen.getByText("Играет фрагмент 7с наоборот")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: reverseButtonName(3) })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: reverseButtonName(7) })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(frames.frames.size).toBeGreaterThan(0);
  });

  it("главная кнопка сначала ставит паузу, следующий Play запускает полный трек с нуля", async () => {
    const env = setupReverseEnvironment();
    captureAnimationFrames();
    const user = userEvent.setup();
    const { container } = renderReversePlayer();
    const audio = getAudio(container);
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      writable: true,
      value: 12,
    });

    await user.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    await waitFor(() => expect(env.sources).toHaveLength(1));

    await user.click(
      screen.getByRole("button", { name: `Пауза „${TITLE}“` }),
    );
    expect(env.sources[0].stop).toHaveBeenCalled();
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);

    await user.click(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    );
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);
  });

  it("ручная перемотка отменяет реверс и продолжает полный трек с выбранной позиции", async () => {
    const env = setupReverseEnvironment();
    captureAnimationFrames();
    const user = userEvent.setup();
    const { container } = renderReversePlayer();
    const audio = getAudio(container);

    await user.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    await waitFor(() => expect(env.sources).toHaveLength(1));
    const seek = screen.getByRole("slider", { name: "Позиция воспроизведения" });
    expect(seek).toHaveAttribute("max", "30");

    fireEvent.change(seek, { target: { value: "10" } });

    expect(env.sources[0].stop).toHaveBeenCalled();
    expect(audio.currentTime).toBe(10);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
    expect(screen.getByText("0:10 / 0:30")).toBeInTheDocument();
  });

  it("другой плеер останавливает обратный фрагмент", async () => {
    const env = setupReverseEnvironment();
    captureAnimationFrames();
    const user = userEvent.setup();
    const { container } = render(
      <>
        <MusicPlayer
          src={SRC}
          title={TITLE}
          fragmentDurations={[3, 7, 15]}
          reverseFragments
        />
        <MusicPlayer
          src="http://localhost:8000/api/v1/media/music/other.mp3"
          title="Другая"
        />
      </>,
    );

    await user.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    await waitFor(() => expect(env.sources).toHaveLength(1));
    const secondAudio = container.querySelectorAll("audio")[1];

    fireEvent.play(secondAudio);

    expect(env.sources[0].stop).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: reverseButtonName(3) })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
  });

  it("ошибка декодирования показывает сообщение и не запускает прямой фрагмент", async () => {
    const env = setupReverseEnvironment();
    renderReversePlayer();
    fireEvent.click(screen.getByRole("button", { name: reverseButtonName(3) }));
    expect(env.contexts).toHaveLength(1);
    env.contexts[0].decodeAudioData.mockRejectedValueOnce(new Error("decode error"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось воспроизвести файл",
    );
    expect(env.sources.every((source) => source.start.mock.calls.length === 0)).toBe(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: reverseButtonName(3) })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("без поддержки Web Audio показывает ошибку, а не прямой фрагмент", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const user = userEvent.setup();
    renderReversePlayer();

    await user.click(screen.getByRole("button", { name: reverseButtonName(3) }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось воспроизвести файл",
    );
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("изменение normalPlaybackToken запускает обычный полный трек с начала", async () => {
    const { container, rerender } = renderReversePlayer({
      reverseFragments: false,
      normalPlaybackToken: 0,
    });
    const audio = getAudio(container);
    Object.defineProperty(audio, "duration", { configurable: true, value: 30 });
    fireEvent.loadedMetadata(audio);
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      writable: true,
      value: 12,
    });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    rerender(
      <MusicPlayer
        src={SRC}
        title={TITLE}
        fragmentDurations={[3, 7, 15]}
        reverseFragments={false}
        normalPlaybackToken={1}
      />,
    );

    await waitFor(() => {
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });
    expect(audio.currentTime).toBe(0);
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
    expect(screen.getByText("0:00 / 0:30")).toBeInTheDocument();
  });

  it("не автозапускается при монтировании с уже ненулевым токеном", () => {
    renderReversePlayer({ reverseFragments: false, normalPlaybackToken: 4 });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("отказ автозапуска NotAllowedError не показывает ошибку файла", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
      Object.assign(new Error("blocked"), { name: "NotAllowedError" }),
    );
    const { rerender } = renderReversePlayer({
      reverseFragments: false,
      normalPlaybackToken: 0,
    });

    rerender(
      <MusicPlayer
        src={SRC}
        title={TITLE}
        fragmentDurations={[3, 7, 15]}
        reverseFragments={false}
        normalPlaybackToken={1}
      />,
    );
    await waitFor(() => {
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Воспроизвести „${TITLE}“` }),
    ).toBeInTheDocument();
  });

  it("токен раскрытия во время реверса переключает на нормальный полный трек", async () => {
    const env = setupReverseEnvironment();
    captureAnimationFrames();
    const user = userEvent.setup();
    const { rerender } = renderReversePlayer({
      normalPlaybackToken: 0,
    });
    await user.click(screen.getByRole("button", { name: reverseButtonName(7) }));
    await waitFor(() => expect(env.sources).toHaveLength(1));
    expect(env.sources[0].start).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Играет фрагмент 7с наоборот")).toBeInTheDocument();

    rerender(
      <MusicPlayer
        src={SRC}
        title={TITLE}
        fragmentDurations={[3, 7, 15]}
        reverseFragments={false}
        normalPlaybackToken={1}
      />,
    );

    expect(env.sources[0].stop).toHaveBeenCalled();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/^Играет фрагмент/)).not.toBeInTheDocument();
    expect(screen.getByText("0:00 / 0:30")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /^Воспроизвести фрагмент/ }).every(
        (button) => !button.getAttribute("aria-label")?.includes("наоборот"),
      ),
    ).toBe(true);
  });

  it("показывает в одном плеере 15с вперёд и 15с наоборот и переключает направление", async () => {
    const env = setupReverseEnvironment();
    captureAnimationFrames();
    const user = userEvent.setup();
    const { container } = render(
      <MusicPlayer
        src={SRC}
        title={TITLE}
        fragmentDurations={[
          { seconds: 15, reverse: false },
          { seconds: 15, reverse: true },
        ]}
      />,
    );

    const group = screen.getByRole("group", { name: "Прослушать фрагмент" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["15с", "15с наоборот"]);

    const forward = within(group).getByRole("button", {
      name: `Воспроизвести фрагмент 15с из „${TITLE}“`,
    });
    const reverse = within(group).getByRole("button", {
      name: `Воспроизвести фрагмент 15с наоборот из „${TITLE}“`,
    });

    await user.click(reverse);
    await waitFor(() => expect(env.sources).toHaveLength(1));
    expect(reverse).toHaveAttribute("aria-pressed", "true");
    expect(forward).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Играет фрагмент 15с наоборот")).toBeInTheDocument();
    expect(env.sources[0].buffer?.duration).toBe(15);

    await user.click(forward);
    expect(env.sources[0].stop).toHaveBeenCalled();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(forward).toHaveAttribute("aria-pressed", "true");
    expect(reverse).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Играет фрагмент 15с")).toBeInTheDocument();
    expect(getAudio(container).currentTime).toBe(0);
  });
});
