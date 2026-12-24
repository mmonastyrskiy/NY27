import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  disposeSnowGlobeSound,
  playReveal,
  playShake,
  SHAKE_DURATION_MS,
  SHAKE_KEYFRAMES,
  stopSnowGlobeSound,
} from "@/lib/snow-globe-sound";

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}

class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  type = "";
  frequency = new FakeParam();
  Q = { value: 0 };
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  start = vi.fn();
  stop = vi.fn();
}

class FakeOscillator extends FakeNode {
  type = "";
  frequency = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  currentTime = 1;
  sampleRate = 1000;
  state = "suspended";
  destination = {};
  gains: FakeGain[] = [];
  filters: FakeFilter[] = [];
  bufferSources: FakeBufferSource[] = [];
  oscillators: FakeOscillator[] = [];
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }

  createBiquadFilter(): FakeFilter {
    const node = new FakeFilter();
    this.filters.push(node);
    return node;
  }

  createBufferSource(): FakeBufferSource {
    const node = new FakeBufferSource();
    this.bufferSources.push(node);
    return node;
  }

  createOscillator(): FakeOscillator {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }

  createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
    return { getChannelData: () => new Float32Array(length) };
  }
}

function installAudioContext(): typeof FakeAudioContext {
  FakeAudioContext.instances = [];
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    writable: true,
    value: FakeAudioContext,
  });
  return FakeAudioContext;
}

describe("Синтезированный звук «Снежного шара»", () => {
  beforeEach(() => {
    vi.stubGlobal("setTimeout", vi.fn());
    vi.stubGlobal("setInterval", vi.fn());
  });

  afterEach(() => {
    disposeSnowGlobeSound();
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    vi.unstubAllGlobals();
  });

  it("не создаёт AudioContext при импорте и без Web Audio не ломает розыгрыш", () => {
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(() => playShake()).not.toThrow();
    expect(() => playReveal()).not.toThrow();
    expect(() => stopSnowGlobeSound()).not.toThrow();
    expect(() => disposeSnowGlobeSound()).not.toThrow();
  });

  it("лениво создаёт контекст, возобновляет его в жесте и планирует 2,8 с без таймеров", () => {
    expect(SHAKE_DURATION_MS).toBe(2800);
    installAudioContext();
    const context = playShakeContext(playShake);

    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(context.bufferSources).toHaveLength(1);
    const noise = context.bufferSources[0];
    const startAt = noise.start.mock.calls[0][0] as number;
    const stopAt = noise.stop.mock.calls[0][0] as number;
    expect(stopAt - startAt).toBeCloseTo(SHAKE_DURATION_MS / 1000, 6);
    expect(context.filters[0].type).toBe("bandpass");

    // Шумы и колокольчики имеют акценты на долях CSS-анимации.
    const bellTimes = context.oscillators
      .map((oscillator) => oscillator.start.mock.calls[0][0] as number)
      .filter((time) => Math.abs(time - (startAt + (time - startAt))) < 10);
    expect(bellTimes.length).toBeGreaterThanOrEqual(SHAKE_KEYFRAMES.length * 2);
    for (const fraction of SHAKE_KEYFRAMES) {
      const expected = startAt + fraction * (SHAKE_DURATION_MS / 1000);
      expect(
        context.oscillators.some(
          (oscillator) => Math.abs((oscillator.start.mock.calls[0][0] as number) - expected) < 1e-6,
        ),
      ).toBe(true);
    }
    expect(window.setTimeout).not.toHaveBeenCalled();
    expect(window.setInterval).not.toHaveBeenCalled();
  });

  it("финальный звон восходящий и короткий, не использует таймеры", () => {
    installAudioContext();
    playReveal();

    const context = FakeAudioContext.instances[0];
    expect(context.oscillators.length).toBeGreaterThan(0);
    const fundamentalFrequencies = context.oscillators
      .map((oscillator) => oscillator.frequency.setValueAtTime.mock.calls[0]?.[0] as number)
      .filter((frequency) => frequency > 0);
    expect(Math.min(...fundamentalFrequencies)).toBeGreaterThanOrEqual(880);
    expect(Math.max(...fundamentalFrequencies)).toBeLessThanOrEqual(4000);
    for (const oscillator of context.oscillators) {
      const start = oscillator.start.mock.calls[0][0] as number;
      const stop = oscillator.stop.mock.calls[0][0] as number;
      expect(stop - start).toBeLessThanOrEqual(0.5);
    }
    expect(window.setTimeout).not.toHaveBeenCalled();
  });

  it("повторный ход останавливает предыдущую сцену, stop/dispose очищают узлы", () => {
    const Context = installAudioContext();
    playShake();
    const first = Context.instances[0];
    const firstSources = [...first.bufferSources, ...first.oscillators];

    playShake();
    expect(Context.instances).toHaveLength(1);
    expect(firstSources.every((source) => source.stop.mock.calls.length > 0)).toBe(true);
    expect(firstSources.every((source) => source.disconnect.mock.calls.length > 0)).toBe(true);

    const second = Context.instances[0];
    const latestSources = [
      second.bufferSources[second.bufferSources.length - 1],
      ...second.oscillators.slice(-10),
    ];
    stopSnowGlobeSound();
    expect(latestSources.some((source) => source.stop.mock.calls.length > 0)).toBe(true);

    disposeSnowGlobeSound();
    expect(second.close).toHaveBeenCalledTimes(1);

    playReveal();
    expect(Context.instances).toHaveLength(2);
  });

  it("ошибка контекста не выбрасывается наружу", () => {
    class BrokenContext {
      constructor() {
        throw new Error("no audio");
      }
    }
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      writable: true,
      value: BrokenContext,
    });
    expect(() => playShake()).not.toThrow();
    expect(() => playReveal()).not.toThrow();
  });
});

function playShakeContext(play: () => void): FakeAudioContext {
  play();
  return FakeAudioContext.instances[0];
}
