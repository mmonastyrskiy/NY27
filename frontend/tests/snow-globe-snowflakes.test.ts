import { describe, expect, it } from "vitest";

import {
  GLOBE_SNOWFLAKE_ACTIVE_COUNT,
  GLOBE_SNOWFLAKE_CALM_COUNT,
  GLOBE_SNOWFLAKE_LAYERS,
  GLOBE_SNOWFLAKE_SWIRL_BOOST,
  advanceSnowGlobeSnowflakes,
  createSnowGlobeSnowflakes,
  getSnowGlobeSnowflakeCount,
  type SnowGlobeSnowflake,
} from "@/lib/snow-globe-snowflakes";

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function radiusFromCenter(flake: SnowGlobeSnowflake, width: number, height: number): number {
  return Math.hypot(flake.x - width / 2, flake.y - height / 2);
}

describe("Снежинки внутри снежного шара", () => {
  it("в покое их 30, во время покачивания 60, поровну по трём слоям", () => {
    expect(GLOBE_SNOWFLAKE_CALM_COUNT).toBe(30);
    expect(GLOBE_SNOWFLAKE_ACTIVE_COUNT).toBe(60);
    expect(GLOBE_SNOWFLAKE_LAYERS).toBe(3);
    expect(getSnowGlobeSnowflakeCount(false)).toBe(30);
    expect(getSnowGlobeSnowflakeCount(true)).toBe(60);

    const flakes = createSnowGlobeSnowflakes(
      GLOBE_SNOWFLAKE_ACTIVE_COUNT,
      340,
      340,
      seededRandom(13),
    );

    expect(flakes).toHaveLength(60);
    expect(flakes.filter((flake) => flake.depth === 0)).toHaveLength(20);
    expect(flakes.filter((flake) => flake.depth === 1)).toHaveLength(20);
    expect(flakes.filter((flake) => flake.depth === 2)).toHaveLength(20);
    expect(flakes.slice(0, 30).filter((flake) => flake.depth === 0)).toHaveLength(10);
    expect(flakes.slice(0, 30).filter((flake) => flake.depth === 1)).toHaveLength(10);
    expect(flakes.slice(0, 30).filter((flake) => flake.depth === 2)).toHaveLength(10);
    for (const flake of flakes) {
      expect(flake.radius).toBeGreaterThan(0);
      expect(flake.opacity).toBeGreaterThanOrEqual(0.28);
      expect(flake.opacity).toBeLessThanOrEqual(0.84);
      expect(flake.orbit).toBeGreaterThanOrEqual(0.18);
      expect(flake.orbit).toBeLessThanOrEqual(0.75);
    }
  });

  it("сделаны крупнее: радиусы растут от дальнего слоя к ближнему", () => {
    const flakes = createSnowGlobeSnowflakes(60, 340, 340, seededRandom(17));
    const far = flakes.filter((flake) => flake.depth === 0);
    const middle = flakes.filter((flake) => flake.depth === 1);
    const near = flakes.filter((flake) => flake.depth === 2);

    expect(Math.min(...near.map((flake) => flake.radius))).toBeGreaterThanOrEqual(2.5);
    expect(Math.max(...near.map((flake) => flake.radius))).toBeLessThanOrEqual(3.6);
    expect(Math.min(...middle.map((flake) => flake.radius))).toBeGreaterThanOrEqual(1.8);
    expect(Math.min(...far.map((flake) => flake.radius))).toBeGreaterThanOrEqual(1.25);
    expect(Math.min(...near.map((flake) => flake.radius))).toBeGreaterThan(
      Math.min(...far.map((flake) => flake.radius)),
    );
  });

  it("начинают движение внутри круглой области шара", () => {
    const width = 340;
    const height = 340;
    const flakes = createSnowGlobeSnowflakes(60, width, height, seededRandom(21));

    for (const flake of flakes) {
      expect(flake.x).toBeGreaterThanOrEqual(0);
      expect(flake.x).toBeLessThanOrEqual(width);
      expect(flake.y).toBeGreaterThanOrEqual(0);
      expect(flake.y).toBeLessThanOrEqual(height);
      expect(radiusFromCenter(flake, width, height)).toBeLessThan(width / 2);
    }
  });

  it("в обычном состоянии кружатся вокруг центра и медленно опускаются", () => {
    const width = 340;
    const height = 340;
    const flakes = createSnowGlobeSnowflakes(60, width, height, seededRandom(31));
    const before = flakes.map((flake) => ({
      angle: flake.angle,
      progress: flake.verticalProgress,
      orbit: flake.orbit,
    }));

    advanceSnowGlobeSnowflakes(flakes, 0.04, width, height);

    for (const [index, flake] of flakes.entries()) {
      expect(flake.angle).toBeGreaterThan(before[index].angle);
      expect(flake.verticalProgress).toBeGreaterThan(before[index].progress);
      expect(flake.orbit).toBe(before[index].orbit);
      expect(flake.angle).toBeLessThan(Math.PI * 2);
    }
  });

  it("во время покачивания сильнее закручивает вихрь, но не меняет орбиты и спуск", () => {
    const width = 340;
    const height = 340;
    const calm = createSnowGlobeSnowflakes(60, width, height, seededRandom(41));
    const shaken = createSnowGlobeSnowflakes(60, width, height, seededRandom(41));
    const initial = calm.map((flake) => ({
      angle: flake.angle,
      progress: flake.verticalProgress,
      orbit: flake.orbit,
      descent: flake.descent,
      angularSpeed: flake.angularSpeed,
    }));

    for (let step = 0; step < 40; step += 1) {
      advanceSnowGlobeSnowflakes(calm, 0.04, width, height, 0);
      advanceSnowGlobeSnowflakes(shaken, 0.04, width, height, 1);
    }

    for (const [index, flake] of shaken.entries()) {
      const calmDelta =
        (calm[index].angle - initial[index].angle + Math.PI * 2) % (Math.PI * 2);
      const shakenDelta =
        (flake.angle - initial[index].angle + Math.PI * 2) % (Math.PI * 2);
      expect(shakenDelta).toBeGreaterThan(calmDelta);
      expect(shakenDelta - calmDelta).toBeCloseTo(
        initial[index].angularSpeed * 0.04 * 40 * GLOBE_SNOWFLAKE_SWIRL_BOOST,
        5,
      );
      expect(flake.verticalProgress).toBeCloseTo(calm[index].verticalProgress, 10);
      expect(flake.orbit).toBe(initial[index].orbit);
      expect(flake.descent).toBe(initial[index].descent);
    }
  });

  it("после окончания покачивания возвращает обычную скорость", () => {
    const width = 340;
    const height = 340;
    const afterShake = createSnowGlobeSnowflakes(60, width, height, seededRandom(43));

    advanceSnowGlobeSnowflakes(afterShake, 0.04, width, height, 1);
    const afterShakeAngles = afterShake.map((flake) => flake.angle);
    advanceSnowGlobeSnowflakes(afterShake, 0.04, width, height, 0);

    for (const [index, flake] of afterShake.entries()) {
      const increment =
        (flake.angle - afterShakeAngles[index] + Math.PI * 2) % (Math.PI * 2);
      expect(increment).toBeCloseTo(flake.angularSpeed * 0.04, 5);
    }
  });

  it("при любой интенсивности остаётся в круге и не накапливает рывок", () => {
    const width = 340;
    const height = 340;
    const flakes = createSnowGlobeSnowflakes(60, width, height, seededRandom(53));
    const start = flakes.map((flake) => ({ x: flake.x, y: flake.y }));

    advanceSnowGlobeSnowflakes(flakes, 10, width, height, 1);
    for (const [index, flake] of flakes.entries()) {
      expect(flake.x).not.toBe(start[index].x);
      expect(flake.y).not.toBe(start[index].y);
      expect(flake.x).toBeGreaterThan(0);
      expect(flake.y).toBeGreaterThan(0);
    }

    for (let step = 0; step < 3000; step += 1) {
      advanceSnowGlobeSnowflakes(flakes, step % 3 === 0 ? 0.05 : 0.016, width, height, step % 70 === 0 ? 1 : 0);
    }

    for (const flake of flakes) {
      expect(Number.isFinite(flake.x)).toBe(true);
      expect(Number.isFinite(flake.y)).toBe(true);
      expect(radiusFromCenter(flake, width, height)).toBeLessThanOrEqual(width / 2);
    }
  });

  it("не двигает частицы при некорректной дельте", () => {
    const flake = createSnowGlobeSnowflakes(1, 340, 340, seededRandom(61))[0];
    const before = { x: flake.x, y: flake.y, angle: flake.angle };

    advanceSnowGlobeSnowflakes([flake], 0, 340, 340, 1);
    advanceSnowGlobeSnowflakes([flake], -1, 340, 340, 1);
    advanceSnowGlobeSnowflakes([flake], Number.NaN, 340, 340, 1);

    expect({ x: flake.x, y: flake.y, angle: flake.angle }).toEqual(before);
  });

  it("увеличивает радиусы снежинок пропорционально размеру шара", () => {
    const base = createSnowGlobeSnowflakes(60, 340, 340, seededRandom(71));
    const large = createSnowGlobeSnowflakes(60, 680, 680, seededRandom(71));

    for (const [index, flake] of large.entries()) {
      expect(flake.radius).toBeCloseTo(base[index].radius * 2, 10);
    }
  });
});
