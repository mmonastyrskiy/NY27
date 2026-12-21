import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Snowfall } from "@/components/snowfall";
import { REDUCED_MOTION_QUERY } from "@/lib/snowflakes";

function createFakeContext() {
  return {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    setTransform: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
  };
}

function mockMatchMedia(matches: boolean): void {
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches,
    media: REDUCED_MOTION_QUERY,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList);
}

describe("Компонент снегопада", () => {
  it("рендерит декоративный canvas, скрытый от скринридеров", () => {
    mockMatchMedia(true);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);

    const { container } = render(<Snowfall />);
    const canvas = container.querySelector("canvas.snowfall");

    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
  });

  it("при prefers-reduced-motion рисует статичный кадр и не запускает анимацию", () => {
    mockMatchMedia(true);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");

    render(<Snowfall />);

    expect(rafSpy).not.toHaveBeenCalled();
    expect(context.clearRect).toHaveBeenCalled();
    expect(context.setTransform).toHaveBeenCalled();
  });

  it("запускает анимационный цикл, когда reduced motion не запрошен", () => {
    mockMatchMedia(false);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(17);
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

    const { unmount } = render(<Snowfall />);

    expect(rafSpy).toHaveBeenCalledTimes(1);
    expect(context.clearRect).toHaveBeenCalledTimes(1);

    const tick = rafSpy.mock.calls[0][0];
    act(() => {
      tick(16);
    });

    expect(rafSpy).toHaveBeenCalledTimes(2);
    expect(context.clearRect).toHaveBeenCalledTimes(2);

    unmount();
    expect(cancelSpy).toHaveBeenCalledWith(17);
  });
});
