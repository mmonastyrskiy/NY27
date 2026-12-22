import { describe, expect, it } from "vitest";

import { DEFAULT_ROUTE, NAV_ITEMS, isNavItemActive } from "@/lib/navigation";

describe("Конфигурация навигации", () => {
  it("содержит три самостоятельных пункта, включая «Снежный шар»", () => {
    expect(NAV_ITEMS).toHaveLength(3);
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      "Медиатека",
      "Конкурсы",
      "Снежный шар",
    ]);
    expect(NAV_ITEMS.map((item) => item.href)).toEqual([
      "/media",
      "/contests",
      "/snow-globe",
    ]);
    expect(NAV_ITEMS[2].icon).toBe("snow-globe");
  });

  it("подсвечивает отдельный пункт «Снежный шар»", () => {
    expect(isNavItemActive("/snow-globe", "/snow-globe")).toBe(true);
    expect(isNavItemActive("/snow-globe/prize", "/snow-globe")).toBe(true);
    expect(isNavItemActive("/snow-globe", "/contests")).toBe(false);
    expect(isNavItemActive("/snow-globe-other", "/snow-globe")).toBe(false);
  });

  it("ведёт с корня сайта на раздел конкурсов", () => {
    expect(DEFAULT_ROUTE).toBe("/contests");
  });

  it("подсвечивает пункт для точного и вложенного маршрута", () => {
    expect(isNavItemActive("/media", "/media")).toBe(true);
    expect(isNavItemActive("/media/photo/1", "/media")).toBe(true);
    expect(isNavItemActive("/media", "/contests")).toBe(false);
    expect(isNavItemActive("/contests/2027", "/contests")).toBe(true);
    expect(isNavItemActive("/", "/contests")).toBe(true);
    expect(isNavItemActive(null, "/media")).toBe(false);
    expect(isNavItemActive("/media-library", "/media")).toBe(false);
  });
});
