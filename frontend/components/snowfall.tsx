"use client";

import { useEffect, useRef } from "react";

import {
  advanceSnowflakes,
  createSnowflakes,
  getSnowflakeCount,
  REDUCED_MOTION_QUERY,
  type Snowflake,
} from "@/lib/snowflakes";

const MAX_DEVICE_PIXEL_RATIO = 2;
const SNOWFLAKE_COLOR = "#eaf4ff";

function drawSnowflakes(
  context: CanvasRenderingContext2D,
  flakes: readonly Snowflake[],
  width: number,
  height: number,
): void {
  context.clearRect(0, 0, width, height);

  for (const flake of flakes) {
    const twinkle = 0.78 + 0.22 * Math.sin(flake.phase * 2.1);
    context.globalAlpha = Math.max(0, Math.min(1, flake.opacity * twinkle));
    context.fillStyle = SNOWFLAKE_COLOR;

    context.beginPath();
    context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
    context.fill();

    // Крупные «ближние» снежинки получают лучики, мелкие остаются точками —
    // так кадр выглядит объёмнее без лишних частиц.
    if (flake.layer > 0.62) {
      context.save();
      context.translate(flake.x, flake.y);
      context.rotate(flake.phase * 0.35);
      context.strokeStyle = SNOWFLAKE_COLOR;
      context.lineWidth = Math.max(0.7, flake.radius * 0.18);
      context.beginPath();
      for (let arm = 0; arm < 3; arm += 1) {
        const angle = (Math.PI / 3) * arm;
        const dx = Math.cos(angle) * flake.radius * 2.1;
        const dy = Math.sin(angle) * flake.radius * 2.1;
        context.moveTo(-dx, -dy);
        context.lineTo(dx, dy);
      }
      context.stroke();
      context.restore();
    }
  }

  context.globalAlpha = 1;
}

/**
 * Ненавязчивый снегопад на canvas: ограниченное число частиц, пауза в скрытой
 * вкладке и статичный кадр при `prefers-reduced-motion: reduce`.
 */
export function Snowfall() {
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
      typeof window.matchMedia === "function"
        ? window.matchMedia(REDUCED_MOTION_QUERY)
        : null;
    const prefersReducedMotion = (): boolean => motionQuery?.matches ?? false;

    const draw = () => {
      if (width > 0 && height > 0) {
        drawSnowflakes(context, flakes, width, height);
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
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      const dpr = Math.min(
        Math.max(window.devicePixelRatio || 1, 1),
        MAX_DEVICE_PIXEL_RATIO,
      );

      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      flakes = createSnowflakes(getSnowflakeCount(width, height), width, height);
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

  return <canvas ref={canvasRef} className="snowfall" aria-hidden="true" />;
}
