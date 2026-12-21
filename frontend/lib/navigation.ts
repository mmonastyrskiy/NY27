export type NavIcon = "media" | "contests";

export interface NavItem {
  href: "/media" | "/contests";
  label: string;
  icon: NavIcon;
}

/**
 * Единственный источник правды для бокового меню.
 * В меню ровно два пункта: «Медиатека» и «Конкурсы».
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/media", label: "Медиатека", icon: "media" },
  { href: "/contests", label: "Конкурсы", icon: "contests" },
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
