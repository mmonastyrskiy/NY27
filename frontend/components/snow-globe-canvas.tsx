"use client";

import { useEffect, useRef } from "react";

import {
  advanceSnowflakes,
  createSnowflakes,
  REDUCED_MOTION_QUERY,
  type Snowflake,
} from "@/lib/snowflakes";

const MAX_DEVICE_PIXEL_RATIO = 2;
const SNOWFLAKE_COUNT = 30;
const FALLBACK_SIZE = 280;
const SNOWFLAKE_COLOR = "#f4fbff";

function drawSnow(
  context: CanvasRenderingContext2D,
  flakes: readonly Snowflake[],
  width: number,
  height: number,
): void {
  context.clearRect(0, 0, width, height);
  for (const flake of flakes) {
    const twinkle = 0.75 + 0.25 * Math.sin(flake.phase * 2.1);
    context.globalAlpha = Math.max(0, Math.min(1, flake.opacity * twinkle));
    context.fillStyle = SNOWFLAKE_COLOR;
    context.beginPath();
    context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

/**
 * Декоративный canvas-снег внутри шара. При reduced motion рисует статичный
 * кадр, в скрытой вкладке останавливает RAF-цикл и очищает его при unmount.
 */
export function SnowGlobeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    let width = 0;
    let height = 0;
    let flakes: Snowflake[] = [];
    let frameId: number | null = null;
    let lastTimestamp = 0;
    let disposed = false;

    const motionQuery =
      typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_MOTION_QUERY) : null;
    const prefersReducedMotion = (): boolean => motionQuery?.matches ?? false;

    const draw = () => {
      if (width > 0 && height > 0) {
        drawSnow(context, flakes, width, height);
      }
    };

    const stop = () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
    };

    const tick = (timestamp: number) => {
      frameId = null;
      if (disposed) {
        return;
      }
      const deltaSeconds = lastTimestamp === 0 ? 0 : (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;
      advanceSnowflakes(flakes, deltaSeconds, width, height);
      draw();
      frameId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (disposed || prefersReducedMotion() || document.hidden || frameId !== null) {
        return;
      }
      lastTimestamp = 0;
      frameId = requestAnimationFrame(tick);
    };

    const resize = () => {
      width = Math.max(1, Math.round(canvas.clientWidth || FALLBACK_SIZE));
      height = Math.max(1, Math.round(canvas.clientHeight || FALLBACK_SIZE));
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), MAX_DEVICE_PIXEL_RATIO);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      if (typeof context.setTransform === "function") {
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      flakes = createSnowflakes(SNOWFLAKE_COUNT, width, height);
      draw();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };

    const handleMotionChange = () => {
      if (prefersReducedMotion()) {
        stop();
        draw();
      } else {
        start();
      }
    };

    resize();
    start();

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    motionQuery?.addEventListener?.("change", handleMotionChange);

    return () => {
      disposed = true;
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery?.removeEventListener?.("change", handleMotionChange);
    };
  }, []);

  return <canvas ref={canvasRef} className="sg-lottery__snow" aria-hidden="true" />;
}
