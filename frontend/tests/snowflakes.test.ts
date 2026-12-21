import { describe, expect, it } from "vitest";

import {
  MAX_FRAME_DELTA_SECONDS,
  MAX_SNOWFLAKES,
  MIN_SNOWFLAKES,
  SNOWFLAKE_AREA_PER_PARTICLE,
  advanceSnowflakes,
  createSnowflakes,
  getSnowflakeCount,
  type Snowflake,
} from "@/lib/snowflakes";

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe("Количество снежинок", () => {
  it("возвращает ноль для некорректных размеров экрана", () => {
    expect(getSnowflakeCount(0, 0)).toBe(0);
    expect(getSnowflakeCount(-100, 500)).toBe(0);
    expect(getSnowflakeCount(Number.NaN, 500)).toBe(0);
  });

  it("не даёт частицам выйти за жёсткие границы", () => {
    expect(getSnowflakeCount(320, 568)).toBe(MIN_SNOWFLAKES);
    expect(getSnowflakeCount(3840, 2160)).toBe(MAX_SNOWFLAKES);
    expect(MAX_SNOWFLAKES).toBeLessThanOrEqual(64);
  });

  it("масштабируется по площади экрана", () => {
    const width = 1440;
    const height = 900;
    const expected = Math.min(
      MAX_SNOWFLAKES,
      Math.max(MIN_SNOWFLAKES, Math.round((width * height) / SNOWFLAKE_AREA_PER_PARTICLE)),
    );
    expect(getSnowflakeCount(width, height)).toBe(expected);
    expect(getSnowflakeCount(width, height)).toBeGreaterThan(getSnowflakeCount(800, 600));
  });
});

describe("Создание снежинок", () => {
  it("создаёт ровно запрошенное количество частиц", () => {
    const flakes = createSnowflakes(25, 1000, 800, seededRandom(1));
    expect(flakes).toHaveLength(25);
    expect(createSnowflakes(0, 1000, 800)).toEqual([]);
    expect(createSnowflakes(3.9, 1000, 800, seededRandom(1))).toHaveLength(3);
  });

  it("генерирует частицы внутри экрана с корректными параметрами", () => {
    const width = 1000;
    const height = 800;
    const flakes = createSnowflakes(40, width, height, seededRandom(42));

    for (const flake of flakes) {
      expect(flake.x).toBeGreaterThanOrEqual(0);
      expect(flake.x).toBeLessThan(width);
      expect(flake.y).toBeGreaterThanOrEqual(0);
      expect(flake.y).toBeLessThanOrEqual(height);
      expect(flake.radius).toBeGreaterThan(0);
      expect(flake.speed).toBeGreaterThan(0);
      expect(flake.opacity).toBeGreaterThanOrEqual(0);
      expect(flake.opacity).toBeLessThanOrEqual(1);
      expect(flake.layer).toBeGreaterThanOrEqual(0.25);
      expect(flake.layer).toBeLessThanOrEqual(1);
    }
  });

  it("детерминирован при одинаковом источнике случайности", () => {
    const first = createSnowflakes(5, 600, 400, seededRandom(7));
    const second = createSnowflakes(5, 600, 400, seededRandom(7));
    expect(first).toEqual(second);
  });
});

describe("Движение снежинок", () => {
  function makeFlake(overrides: Partial<Snowflake> = {}): Snowflake {
    return {
      x: 50,
      y: 100,
      radius: 2,
      speed: 20,
      drift: 0,
      phase: 0,
      opacity: 0.5,
      layer: 1,
      ...overrides,
    };
  }

  it("не двигает частицы при неположительной дельте", () => {
    const flake = makeFlake();
    advanceSnowflakes([flake], 0, 500, 500);
    expect(flake.y).toBe(100);
    advanceSnowflakes([flake], -1, 500, 500);
    expect(flake.y).toBe(100);
    advanceSnowflakes([flake], Number.NaN, 500, 500);
    expect(flake.y).toBe(100);
  });

  it("двигает снежинку вниз на скорость × время", () => {
    const flake = makeFlake();
    advanceSnowflakes([flake], 0.04, 500, 500);
    expect(flake.y).toBeCloseTo(100 + 20 * 0.04, 5);
    expect(flake.x).toBeCloseTo(50, 5);
  });

  it("ограничивает дельту одного кадра, чтобы не было рывков", () => {
    const flake = makeFlake();
    advanceSnowflakes([flake], 10, 500, 500);
    expect(flake.y).toBeCloseTo(100 + 20 * MAX_FRAME_DELTA_SECONDS, 5);
  });

  it("зацикливает частицы в пределах экрана после долгого движения", () => {
    const width = 320;
    const height = 480;
    const flakes = createSnowflakes(30, width, height, seededRandom(99));

    for (let step = 0; step < 2000; step += 1) {
      advanceSnowflakes(flakes, 0.05, width, height);
    }

    for (const flake of flakes) {
      expect(Number.isFinite(flake.x)).toBe(true);
      expect(Number.isFinite(flake.y)).toBe(true);
      expect(flake.x).toBeGreaterThanOrEqual(0);
      expect(flake.x).toBeLessThan(width);
      expect(flake.y).toBeGreaterThanOrEqual(-flake.radius);
      expect(flake.y).toBeLessThanOrEqual(height + flake.radius);
    }
  });

  it("плавно покачивает снежинки по горизонтали", () => {
    const flake = makeFlake({ drift: 30, layer: 1 });
    for (let step = 0; step < 20; step += 1) {
      advanceSnowflakes([flake], 0.05, 500, 500);
    }
    expect(flake.x).not.toBe(50);
  });
});
