import { describe, expect, it, vi } from "vitest";

import {
  createReversedFragmentBuffer,
  reversedFragmentFrameCount,
} from "@/lib/reverse-audio";

function makeFakeBuffer(channels: Float32Array[], sampleRate: number) {
  const length = channels[0]?.length ?? 0;
  return {
    numberOfChannels: channels.length,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (channel: number) => channels[channel],
  } as unknown as AudioBuffer;
}

function makeFakeContext() {
  const created: Float32Array[][] = [];
  const createBuffer = vi.fn(
    (numberOfChannels: number, length: number, sampleRate: number) => {
      const channels = Array.from(
        { length: numberOfChannels },
        () => new Float32Array(length),
      );
      created.push(channels);
      return {
        numberOfChannels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: (channel: number) => channels[channel],
      } as unknown as AudioBuffer;
    },
  );
  return { context: { createBuffer } as unknown as BaseAudioContext, created, createBuffer };
}

describe("Обратный фрагмент аудиобуфера", () => {
  it("считает число сэмплов фрагмента и ограничивает его длиной трека", () => {
    expect(reversedFragmentFrameCount(3, 10, 300)).toBe(30);
    expect(reversedFragmentFrameCount(7, 10, 300)).toBe(70);
    expect(reversedFragmentFrameCount(15, 10, 300)).toBe(150);
    expect(reversedFragmentFrameCount(15, 10, 50)).toBe(50);
  });

  it.each([
    [3, 30],
    [7, 70],
    [15, 150],
  ])("разворачивает первые %i секунд каждого канала", (seconds, frames) => {
    const sourceChannels = [
      Float32Array.from({ length: 300 }, (_, index) => index),
      Float32Array.from({ length: 300 }, (_, index) => 10_000 + index),
    ];
    const { context, created } = makeFakeContext();

    const reversed = createReversedFragmentBuffer(
      context,
      makeFakeBuffer(sourceChannels, 10),
      seconds,
    );

    expect(reversed.length).toBe(frames);
    expect(reversed.duration).toBe(seconds);
    expect(created).toHaveLength(1);
    expect(Array.from(reversed.getChannelData(0))).toEqual(
      Array.from({ length: frames }, (_, index) => frames - 1 - index),
    );
    expect(Array.from(reversed.getChannelData(1))).toEqual(
      Array.from({ length: frames }, (_, index) => 10_000 + frames - 1 - index),
    );
  });

  it("для трека короче выбранного фрагмента разворачивает весь трек", () => {
    const sourceChannels = [Float32Array.from([1, 2, 3, 4, 5])];
    const { context } = makeFakeContext();

    const reversed = createReversedFragmentBuffer(
      context,
      makeFakeBuffer(sourceChannels, 1),
      15,
    );

    expect(reversed.length).toBe(5);
    expect(Array.from(reversed.getChannelData(0))).toEqual([5, 4, 3, 2, 1]);
  });
});
