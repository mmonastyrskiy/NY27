import { describe, expect, it } from "vitest";

import { DEFAULT_ROUTE, NAV_ITEMS, isNavItemActive } from "@/lib/navigation";

describe("Конфигурация навигации", () => {
  it("содержит ровно два пункта: «Медиатека» и «Конкурсы»", () => {
    expect(NAV_ITEMS).toHaveLength(2);
    expect(NAV_ITEMS.map((item) => item.label)).toEqual(["Медиатека", "Конкурсы"]);
    expect(NAV_ITEMS.map((item) => item.href)).toEqual(["/media", "/contests"]);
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
