"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { GoatEmblem } from "@/components/goat-emblem";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ContestsIcon,
  GiftIcon,
  KaraokeIcon,
  MediaIcon,
  SnowflakeIcon,
} from "@/components/icons";
import {
  DEFAULT_ROUTE,
  NAV_ITEMS,
  isNavItemActive,
  type NavIcon,
} from "@/lib/navigation";
import type { SidebarMode } from "@/lib/sidebar";

const NAV_ICONS: Record<NavIcon, typeof MediaIcon> = {
  media: MediaIcon,
  contests: ContestsIcon,
  karaoke: KaraokeIcon,
  "snow-globe": GiftIcon,
};

interface SidebarProps {
  mode: SidebarMode;
  mobileOpen: boolean;
  onToggleMode: () => void;
  onCloseMobile: () => void;
}

export function Sidebar({ mode, mobileOpen, onToggleMode, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const collapsed = mode === "collapsed";

  return (
    <aside
      id="app-sidebar"
      className="sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      data-mobile-open={mobileOpen ? "true" : "false"}
      aria-label="Боковое меню"
    >
      <div className="sidebar__top">
        <Link
          href={DEFAULT_ROUTE}
          className="sidebar__brand"
          aria-label="NY27 — зимние конкурсы, на главную"
          onClick={onCloseMobile}
        >
          <span className="sidebar__emblem">
            <GoatEmblem />
          </span>
          <span className="sidebar__brand-text">
            <strong>NY27</strong>
            <span>Год Козы · 2027</span>
          </span>
        </Link>

        <button
          type="button"
          className="sidebar__collapse"
          onClick={onToggleMode}
          aria-expanded={!collapsed}
          aria-controls="app-sidebar"
          aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"}
          title={collapsed ? "Развернуть меню" : "Свернуть меню"}
        >
          {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
        </button>

        <button
          type="button"
          className="sidebar__mobile-close"
          data-sidebar-close
          onClick={onCloseMobile}
          aria-label="Закрыть боковое меню"
        >
          <CloseIcon />
        </button>
      </div>

      <nav className="sidebar__nav" aria-label="Разделы сайта">
        <ul className="sidebar__list">
          {NAV_ITEMS.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            const Icon = NAV_ICONS[item.icon];

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`sidebar__link${active ? " is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  data-tooltip={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  onClick={onCloseMobile}
                >
                  <span className="sidebar__icon">
                    <Icon width={22} height={22} />
                  </span>
                  <span className="sidebar__label" aria-hidden={collapsed || undefined}>
                    {item.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="sidebar__bottom">
        <p className="sidebar__note">
          <SnowflakeIcon className="sidebar__note-icon" width={18} height={18} />
          <span>Пусть год Козы принесёт удачу и вдохновение!</span>
        </p>
      </div>
    </aside>
  );
}
