import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { afterEach, vi } from "vitest";

// В Node 25+ глобальный localStorage экспериментальный и может перекрывать
// jsdom-хранилище (тогда window.localStorage === undefined). Ставим простое
// in-memory хранилище, чтобы тесты не зависели от версии Node.
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();

  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

if (typeof window.localStorage === "undefined") {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    writable: true,
    value: createMemoryStorage(),
  });
}

type MockLinkProps = {
  href: string | { pathname?: string };
  children?: ReactNode;
  onClick?: (event: ReactMouseEvent<HTMLAnchorElement>) => void;
} & Record<string, unknown>;

// В тестах Next.js Link заменён обычной ссылкой: маршрутизация не нужна,
// а переход по клику не должен запускать navigation в jsdom.
vi.mock("next/link", async () => {
  const React = await import("react");

  function MockLink({ href, children, onClick, ...rest }: MockLinkProps) {
    const resolvedHref =
      typeof href === "string" ? href : (href?.pathname ?? "#");

    return React.createElement(
      "a",
      {
        ...rest,
        href: resolvedHref,
        onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => {
          event.preventDefault();
          onClick?.(event);
        },
      },
      children,
    );
  }

  return { default: MockLink };
});

function createMediaQueryList(query: string, matches = false): MediaQueryList {
  return {
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList;
}

if (typeof window.matchMedia !== "function") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn((query: string) => createMediaQueryList(query)),
  });
}

if (typeof window.requestAnimationFrame !== "function") {
  window.requestAnimationFrame = ((callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 16)) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = ((id: number) => window.clearTimeout(id)) as typeof window.cancelAnimationFrame;
}

// jsdom не реализует canvas 2D. Базовый стаб позволяет рендерить компонент,
// а тест снегопада подменяет getContext своим контекстом.
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  writable: true,
  value: vi.fn(() => null),
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-sidebar");
  document.body.style.overflow = "";
});

export { createMediaQueryList };
