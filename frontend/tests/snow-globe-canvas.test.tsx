import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SnowGlobeCanvas } from "@/components/snow-globe-canvas";
import { REDUCED_MOTION_QUERY } from "@/lib/snowflakes";

function createFakeContext() {
  return {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    setTransform: vi.fn(),
    fillStyle: "",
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

describe("Canvas-снег внутри шара", () => {
  it("декоративен: скрыт от скринридеров", () => {
    mockMatchMedia(true);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);

    const { container } = render(<SnowGlobeCanvas />);
    const canvas = container.querySelector("canvas.sg-lottery__snow");
    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
  });

  it("при prefers-reduced-motion рисует статичный кадр без RAF", () => {
    mockMatchMedia(true);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");

    render(<SnowGlobeCanvas />);

    expect(rafSpy).not.toHaveBeenCalled();
    expect(context.clearRect).toHaveBeenCalled();
    expect(context.setTransform).toHaveBeenCalled();
  });

  it("запускает RAF-цикл и очищает его при размонтировании", () => {
    mockMatchMedia(false);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(17);
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

    const { unmount } = render(<SnowGlobeCanvas />);
    expect(rafSpy).toHaveBeenCalledTimes(1);
    expect(context.clearRect).toHaveBeenCalledTimes(1);

    const tick = rafSpy.mock.calls[0][0];
    act(() => {
      tick(16);
    });
    expect(rafSpy).toHaveBeenCalledTimes(2);

    unmount();
    expect(cancelSpy).toHaveBeenCalledWith(17);
  });

  it("ставит цикл на паузу при скрытой вкладке", () => {
    mockMatchMedia(false);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(23);
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    const hiddenSpy = vi.spyOn(document, "hidden", "get").mockReturnValue(false);

    const originalMatchMedia = window.matchMedia;
    let motionChange: (() => void) | undefined;
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn((type: string, listener: () => void) => {
            if (type === "change") {
              motionChange = listener;
            }
          }),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );

    const { unmount } = render(<SnowGlobeCanvas />);
    hiddenSpy.mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(cancelSpy).toHaveBeenCalledWith(23);

    hiddenSpy.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(rafSpy).toHaveBeenCalledTimes(2);
    expect(motionChange).toBeTypeOf("function");
    unmount();
    window.matchMedia = originalMatchMedia;
  });

  it("рисует 30 снежинок в покое и 60 только во время покачивания", () => {
    mockMatchMedia(false);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(17);

    const { rerender } = render(<SnowGlobeCanvas />);
    expect(context.arc).toHaveBeenCalledTimes(30);

    rerender(<SnowGlobeCanvas shaking />);
    const shakingTick = rafSpy.mock.calls.at(-1)?.[0];
    expect(shakingTick).toBeTypeOf("function");
    act(() => shakingTick?.(16));
    expect(context.arc).toHaveBeenCalledTimes(30 + 60);

    rerender(<SnowGlobeCanvas shaking={false} />);
    const calmTick = rafSpy.mock.calls.at(-1)?.[0];
    act(() => calmTick?.(32));
    expect(context.arc).toHaveBeenCalledTimes(30 + 60 + 30);
  });

  it("при prefers-reduced-motion держит обычные 30 снежинок даже с флагом shaking", () => {
    mockMatchMedia(true);
    const context = createFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);

    render(<SnowGlobeCanvas shaking />);

    expect(context.arc).toHaveBeenCalledTimes(30);
  });
});
