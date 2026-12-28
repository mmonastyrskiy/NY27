/**
 * Число сэмплов, которые нужно взять из начала исходного трека для
 * обратного фрагмента длительностью `seconds` (для короткого трека — весь трек).
 */
export function reversedFragmentFrameCount(
  seconds: number,
  sourceSampleRate: number,
  sourceLength: number,
): number {
  const requested = Math.max(1, Math.round(seconds * sourceSampleRate));
  return Math.min(sourceLength, requested);
}

/**
 * Создаёт буфер, в котором первые `seconds` секунд исходного трека идут в
 * обратном порядке сэмплов. Остальная часть трека в буфер не попадает.
 */
export function createReversedFragmentBuffer(
  context: BaseAudioContext,
  source: AudioBuffer,
  seconds: number,
): AudioBuffer {
  const frameCount = reversedFragmentFrameCount(
    seconds,
    source.sampleRate,
    source.length,
  );
  const reversed = context.createBuffer(
    source.numberOfChannels,
    frameCount,
    source.sampleRate,
  );

  for (let channel = 0; channel < source.numberOfChannels; channel += 1) {
    const target = reversed.getChannelData(channel);
    target.set(source.getChannelData(channel).subarray(0, frameCount));
    target.reverse();
  }

  return reversed;
}
