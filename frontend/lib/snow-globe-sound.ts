/**
 * Синтезированный звук «Снежного шара» на Web Audio API.
 *
 * Никаких аудиофайлов и сетевых запросов: шорох снега и короткий звон
 * создаются из шумового буфера и осцилляторов. `AudioContext` создаётся
 * лениво только при первом пользовательском действии.
 */

/** Длительность CSS-анимации встряхивания `.sg-lottery__globe.shaking`. */
export const SHAKE_DURATION_MS = 2800;
/** Акценты анимации встряхивания — доли от длительности. */
export const SHAKE_KEYFRAMES: readonly number[] = [0.12, 0.27, 0.42, 0.58, 0.74];

const MASTER_VOLUME = 0.22;
const SCHEDULE_AHEAD_SECONDS = 0.01;
const BELL_FREQUENCIES: readonly number[] = [1760, 2093, 2349, 2637, 2960];

interface SoundScene {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  stopped: boolean;
}

let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let activeScene: SoundScene | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (audioContext) {
    return audioContext;
  }
  const vendorWindow = window as Window & { webkitAudioContext?: typeof AudioContext };
  const ContextConstructor = window.AudioContext ?? vendorWindow.webkitAudioContext;
  if (!ContextConstructor) {
    return null;
  }
  try {
    const context = new ContextConstructor();
    const master = context.createGain();
    master.gain.value = MASTER_VOLUME;
    master.connect(context.destination);
    audioContext = context;
    masterGain = master;
    return context;
  } catch {
    return null;
  }
}

function resumeContext(context: AudioContext): void {
  try {
    // resume() вызывается синхронно внутри пользовательского жеста.
    const result: unknown = context.resume();
    if (
      typeof result === "object" &&
      result !== null &&
      "catch" in result &&
      typeof (result as Promise<void>).catch === "function"
    ) {
      void (result as Promise<void>).catch(() => undefined);
    }
  } catch {
    // Autoplay-политика или фейковый контекст: розыгрыш продолжится без звука.
  }
}

function createScene(context: AudioContext): SoundScene | null {
  if (!masterGain) {
    return null;
  }
  const gain = context.createGain();
  gain.gain.value = 1;
  gain.connect(masterGain);
  return { gain, sources: [], nodes: [gain], stopped: false };
}

function stopActiveScene(): void {
  const scene = activeScene;
  activeScene = null;
  if (!scene || scene.stopped) {
    return;
  }
  scene.stopped = true;
  for (const source of scene.sources) {
    try {
      source.stop();
    } catch {
      // Источник уже завершился.
    }
  }
  for (const node of scene.nodes) {
    try {
      node.disconnect();
    } catch {
      // Узел уже отключён.
    }
  }
}

function createNoiseBuffer(context: AudioContext, durationSeconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * durationSeconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const channel = buffer.getChannelData(0);
  let state = 0x1234567;
  for (let index = 0; index < length; index += 1) {
    // Детерминированный «белый» шум: для шороха снега не нужен криптостойкий
    // источник, а одинаковый буфер делает сцену предсказуемой для тестов.
    state = (state * 1664525 + 1013904223) >>> 0;
    channel[index] = (state / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function addBell(
  context: AudioContext,
  scene: SoundScene,
  frequency: number,
  startTime: number,
  durationSeconds: number,
  peak: number,
): void {
  const oscillator = context.createOscillator();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, startTime);
  const bellGain = context.createGain();
  bellGain.gain.setValueAtTime(0.0001, startTime);
  bellGain.gain.linearRampToValueAtTime(peak, startTime + 0.012);
  bellGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSeconds);
  oscillator.connect(bellGain);
  bellGain.connect(scene.gain);
  oscillator.start(startTime);
  oscillator.stop(startTime + durationSeconds + 0.01);
  scene.sources.push(oscillator);
  scene.nodes.push(oscillator, bellGain);
}

/**
 * Короткий «снежный» шорох с тихими колокольчиками.
 *
 * Акценты шумовой огибающей и звонов приходятся на те же доли 2,8 с, что и
 * ключевые кадры CSS-анимации встряхивания. Всё расписание — от
 * `AudioContext.currentTime`, без `setTimeout`/`setInterval`.
 */
export function playShake(): void {
  const context = getAudioContext();
  if (!context) {
    return;
  }
  resumeContext(context);
  stopActiveScene();
  try {
    const scene = createScene(context);
    if (!scene) {
      return;
    }
    activeScene = scene;

    const start = context.currentTime + SCHEDULE_AHEAD_SECONDS;
    const duration = SHAKE_DURATION_MS / 1000;

    const noise = context.createBufferSource();
    noise.buffer = createNoiseBuffer(context, duration);
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2100, start);
    filter.Q.value = 0.8;
    const noiseGain = context.createGain();
    noiseGain.gain.setValueAtTime(0.0001, start);
    SHIMMER_LEVELS.forEach((level, index) => {
      const peakTime = start + SHAKE_KEYFRAMES[index] * duration;
      noiseGain.gain.linearRampToValueAtTime(level, Math.max(start, peakTime - 0.02));
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, peakTime + 0.055);
    });
    noiseGain.gain.setValueAtTime(0.0001, start + duration);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(scene.gain);
    noise.start(start);
    noise.stop(start + duration);
    scene.sources.push(noise);
    scene.nodes.push(noise, filter, noiseGain);

    SHAKE_KEYFRAMES.forEach((fraction, index) => {
      const at = start + fraction * duration;
      const frequency = BELL_FREQUENCIES[index % BELL_FREQUENCIES.length];
      const peak = index % 2 === 0 ? 0.06 : 0.045;
      addBell(context, scene, frequency, at, 0.18, peak);
      addBell(context, scene, frequency * 1.5, at + 0.004, 0.14, peak * 0.55);
    });
  } catch {
    // Звук не должен ломать розыгрыш даже при неполной реализации Web Audio.
    stopActiveScene();
  }
}

/** Доли шумовой огибающей: тише к середине и громче к финалу покачиваний. */
const SHIMMER_LEVELS: readonly number[] = [0.12, 0.17, 0.1, 0.16, 0.2];

/** Короткий восходящий звон — воспроизводится в момент показа подарка. */
export function playReveal(): void {
  const context = getAudioContext();
  if (!context) {
    return;
  }
  resumeContext(context);
  stopActiveScene();
  try {
    const scene = createScene(context);
    if (!scene) {
      return;
    }
    activeScene = scene;
    const start = context.currentTime + SCHEDULE_AHEAD_SECONDS;
    const notes: ReadonlyArray<{ frequency: number; offset: number }> = [
      { frequency: 880, offset: 0 },
      { frequency: 1174.66, offset: 0.085 },
      { frequency: 1567.98, offset: 0.17 },
    ];
    for (const note of notes) {
      addBell(context, scene, note.frequency, start + note.offset, 0.34, 0.085);
      addBell(context, scene, note.frequency * 2, start + note.offset + 0.004, 0.22, 0.03);
    }
  } catch {
    stopActiveScene();
  }
}

/** Остановить звук текущего хода (например, при сетевой ошибке draw). */
export function stopSnowGlobeSound(): void {
  stopActiveScene();
}

/** Остановить узлы и закрыть контекст при размонтировании страницы. */
export function disposeSnowGlobeSound(): void {
  stopActiveScene();
  const context = audioContext;
  audioContext = null;
  masterGain = null;
  if (context) {
    try {
      const result: unknown = context.close();
      if (
        typeof result === "object" &&
        result !== null &&
        "catch" in result &&
        typeof (result as Promise<void>).catch === "function"
      ) {
        void (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Контекст уже закрыт или недоступен.
    }
  }
}
