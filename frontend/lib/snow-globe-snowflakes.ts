import { MAX_FRAME_DELTA_SECONDS, type RandomSource } from "@/lib/snowflakes";

/** Обычное количество снежинок внутри шара. */
export const GLOBE_SNOWFLAKE_CALM_COUNT = 30;
/** Количество снежинок во время анимации покачивания. */
export const GLOBE_SNOWFLAKE_ACTIVE_COUNT = 60;
/** Три слоя глубины: дальний, средний и ближний. */
export const GLOBE_SNOWFLAKE_LAYERS = 3;
/** Диаметр, для которого заданы базовые радиусы снежинок. */
const SNOWFLAKE_BASE_SIZE = 340;
/** Во сколько раз сильнее закручивает вихрь во время анимации покачивания. */
export const GLOBE_SNOWFLAKE_SWIRL_BOOST = 3.5;

interface LayerSettings {
  radiusMin: number;
  radiusMax: number;
  opacityMin: number;
  opacityMax: number;
  orbitMin: number;
  orbitMax: number;
  angularMin: number;
  angularMax: number;
  descentMin: number;
  descentMax: number;
}

/** Индексы массива — слой: 0 дальний, 1 средний, 2 ближний. */
const LAYERS: readonly LayerSettings[] = [
  {
    radiusMin: 1.25,
    radiusMax: 1.85,
    opacityMin: 0.28,
    opacityMax: 0.48,
    orbitMin: 0.18,
    orbitMax: 0.42,
    angularMin: 0.14,
    angularMax: 0.24,
    descentMin: 0.018,
    descentMax: 0.03,
  },
  {
    radiusMin: 1.8,
    radiusMax: 2.65,
    opacityMin: 0.4,
    opacityMax: 0.64,
    orbitMin: 0.28,
    orbitMax: 0.58,
    angularMin: 0.17,
    angularMax: 0.29,
    descentMin: 0.025,
    descentMax: 0.04,
  },
  {
    radiusMin: 2.5,
    radiusMax: 3.6,
    opacityMin: 0.55,
    opacityMax: 0.84,
    orbitMin: 0.4,
    orbitMax: 0.75,
    angularMin: 0.2,
    angularMax: 0.34,
    descentMin: 0.032,
    descentMax: 0.052,
  },
];

export interface SnowGlobeSnowflake {
  x: number;
  y: number;
  radius: number;
  opacity: number;
  /** Фаза мерцания и лёгкого «дыхания» орбиты. */
  phase: number;
  /** 0 — дальний, 1 — средний, 2 — ближний слой. */
  depth: 0 | 1 | 2;
  angle: number;
  /** Радиус эллиптической орбиты относительно радиуса шара. */
  orbit: number;
  angularSpeed: number;
  /** Скорость медленного опускания центра орбиты за секунду. */
  descent: number;
  /** Положение центра орбиты по вертикали: 0 — верх, 1 — низ. */
  verticalProgress: number;
}

/** Видимое количество: в покое прежние 30, на время shake — 60. */
export function getSnowGlobeSnowflakeCount(shaking: boolean): number {
  return shaking ? GLOBE_SNOWFLAKE_ACTIVE_COUNT : GLOBE_SNOWFLAKE_CALM_COUNT;
}

function between(random: RandomSource, minimum: number, maximum: number): number {
  return minimum + (maximum - minimum) * random();
}

function setPosition(
  flake: SnowGlobeSnowflake,
  width: number,
  height: number,
  vigor: number,
): void {
  const radius = Math.min(width, height) / 2;
  const centerY = height / 2;
  const verticalCenter = (flake.verticalProgress - 0.5) * 0.6 * radius;
  const breathing = 1 + Math.sin(flake.phase * 0.7) * (0.025 + vigor * 0.02);
  const orbitX = flake.orbit * radius * breathing;
  const orbitY = orbitX * 0.72;

  flake.x = width / 2 + Math.cos(flake.angle) * orbitX;
  flake.y = centerY + verticalCenter + Math.sin(flake.angle) * orbitY;
}

export function createSnowGlobeSnowflakes(
  count: number,
  width: number,
  height: number,
  random: RandomSource = Math.random,
): SnowGlobeSnowflake[] {
  const total = Math.max(0, Math.floor(count));
  const sizeScale = Math.min(width, height) / SNOWFLAKE_BASE_SIZE;
  const flakes: SnowGlobeSnowflake[] = [];

  for (let index = 0; index < total; index += 1) {
    const depth = (index % GLOBE_SNOWFLAKE_LAYERS) as 0 | 1 | 2;
    const layer = LAYERS[depth];
    const flake: SnowGlobeSnowflake = {
      x: width / 2,
      y: height / 2,
      radius: between(random, layer.radiusMin, layer.radiusMax) * sizeScale,
      opacity: between(random, layer.opacityMin, layer.opacityMax),
      phase: random() * Math.PI * 2,
      depth,
      angle: random() * Math.PI * 2,
      orbit: between(random, layer.orbitMin, layer.orbitMax),
      angularSpeed: between(random, layer.angularMin, layer.angularMax),
      descent: between(random, layer.descentMin, layer.descentMax),
      verticalProgress: random(),
    };
    setPosition(flake, width, height, 0);
    flakes.push(flake);
  }

  return flakes;
}

/**
 * Сдвинуть снежинки шара на deltaSeconds.
 *
 * В обычном состоянии частицы медленно кружатся вокруг центра по эллиптическим
 * орбитам и так же медленно опускаются. `vigor` — 0..1: во время анимации
 * покачивания он усиливает угловую скорость вихря, не меняя радиусов, числа
 * частиц и скорость опускания.
 */
export function advanceSnowGlobeSnowflakes(
  flakes: SnowGlobeSnowflake[],
  deltaSeconds: number,
  width: number,
  height: number,
  vigor = 0,
): void {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || width <= 0 || height <= 0) {
    return;
  }
  const delta = Math.min(deltaSeconds, MAX_FRAME_DELTA_SECONDS);
  const intensity = Math.min(1, Math.max(0, Number.isFinite(vigor) ? vigor : 0));
  const whirl = 1 + intensity * GLOBE_SNOWFLAKE_SWIRL_BOOST;
  const phaseSpeed = 0.8 + intensity * 2.4;

  for (const flake of flakes) {
    flake.angle = (flake.angle + flake.angularSpeed * whirl * delta) % (Math.PI * 2);
    flake.phase = (flake.phase + delta * phaseSpeed) % (Math.PI * 2);
    flake.verticalProgress = (flake.verticalProgress + flake.descent * delta) % 1;
    setPosition(flake, width, height, intensity);
  }
}
