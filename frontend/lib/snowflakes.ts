export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Одна частица снега на примерно такую площадь экрана (px²). */
export const SNOWFLAKE_AREA_PER_PARTICLE = 26000;

/** Жёсткие границы количества частиц — защита от перегрузки CPU/GPU. */
export const MIN_SNOWFLAKES = 16;
export const MAX_SNOWFLAKES = 64;

export const MAX_FRAME_DELTA_SECONDS = 0.05;

export interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speed: number;
  drift: number;
  phase: number;
  opacity: number;
  layer: number;
}

export type RandomSource = () => number;

/** Количество снежинок зависит от площади экрана и ограничено сверху и снизу. */
export function getSnowflakeCount(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 0;
  }
  const byArea = Math.round((width * height) / SNOWFLAKE_AREA_PER_PARTICLE);
  return Math.min(MAX_SNOWFLAKES, Math.max(MIN_SNOWFLAKES, byArea));
}

export function createSnowflakes(
  count: number,
  width: number,
  height: number,
  random: RandomSource = Math.random,
): Snowflake[] {
  const total = Math.max(0, Math.floor(count));
  const flakes: Snowflake[] = [];

  for (let index = 0; index < total; index += 1) {
    const layer = 0.25 + random() * 0.75;
    flakes.push({
      x: random() * width,
      y: random() * height,
      radius: 1.1 + layer * 3.1,
      speed: 10 + layer * 32,
      drift: 6 + layer * 20,
      phase: random() * Math.PI * 2,
      opacity: 0.22 + layer * 0.5,
      layer,
    });
  }

  return flakes;
}

function wrap(value: number, max: number): number {
  if (max <= 0) {
    return 0;
  }
  return ((value % max) + max) % max;
}

/**
 * Сдвигает частицы на deltaSeconds. Функция не рисует и не создаёт объектов —
 * её легко тестировать и безопасно вызывать каждый кадр.
 */
export function advanceSnowflakes(
  flakes: Snowflake[],
  deltaSeconds: number,
  width: number,
  height: number,
): void {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || width <= 0 || height <= 0) {
    return;
  }
  const delta = Math.min(deltaSeconds, MAX_FRAME_DELTA_SECONDS);

  for (const flake of flakes) {
    flake.phase += delta * (0.5 + flake.layer * 0.6);
    flake.y += flake.speed * delta;
    flake.x += Math.sin(flake.phase) * flake.drift * delta;

    if (flake.y - flake.radius > height) {
      flake.y = -flake.radius;
    }
    flake.x = wrap(flake.x, width);
  }
}
