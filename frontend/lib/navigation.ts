export type NavIcon = "media" | "contests" | "snow-globe";

export interface NavItem {
  href: "/media" | "/contests" | "/snow-globe";
  label: string;
  icon: NavIcon;
}

/**
 * Единственный источник правды для бокового меню.
 * В меню три самостоятельных раздела: «Медиатека», «Конкурсы» и лотерея
 * «Снежный шар».
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/media", label: "Медиатека", icon: "media" },
  { href: "/contests", label: "Конкурсы", icon: "contests" },
  { href: "/snow-globe", label: "Снежный шар", icon: "snow-globe" },
];

/** Маршрут, на который ведёт корень сайта и логотип. */
export const DEFAULT_ROUTE = "/contests";

/** Активен ли пункт меню для текущего pathname (включая вложенные маршруты). */
export function isNavItemActive(pathname: string | null | undefined, href: string): boolean {
  if (!pathname) {
    return false;
  }
  if (pathname === "/") {
    return href === DEFAULT_ROUTE;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
