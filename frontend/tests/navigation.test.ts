import { describe, expect, it } from "vitest";

import { DEFAULT_ROUTE, NAV_ITEMS, isNavItemActive } from "@/lib/navigation";

describe("Конфигурация навигации", () => {
  it("содержит четыре самостоятельных пункта, включая «Караоке» и «Снежный шар»", () => {
    expect(NAV_ITEMS).toHaveLength(4);
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      "Медиатека",
      "Конкурсы",
      "Караоке",
      "Снежный шар",
    ]);
    expect(NAV_ITEMS.map((item) => item.href)).toEqual([
      "/media",
      "/contests",
      "/karaoke",
      "/snow-globe",
    ]);
    expect(NAV_ITEMS[2].icon).toBe("karaoke");
    expect(NAV_ITEMS[3].icon).toBe("snow-globe");
  });

  it("подсвечивает отдельный пункт «Караоке»", () => {
    expect(isNavItemActive("/karaoke", "/karaoke")).toBe(true);
    expect(isNavItemActive("/karaoke/song", "/karaoke")).toBe(true);
    expect(isNavItemActive("/karaoke", "/contests")).toBe(false);
    expect(isNavItemActive("/karaoke-other", "/karaoke")).toBe(false);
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
