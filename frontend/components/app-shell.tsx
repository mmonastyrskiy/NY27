"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { GoatEmblem } from "@/components/goat-emblem";
import { MenuIcon, SnowflakeIcon } from "@/components/icons";
import { Sidebar } from "@/components/sidebar";
import { Snowfall } from "@/components/snowfall";
import { DEFAULT_ROUTE } from "@/lib/navigation";
import {
  applySidebarMode,
  readSidebarMode,
  writeSidebarMode,
  type SidebarMode,
} from "@/lib/sidebar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mode, setMode] = useState<SidebarMode>("expanded");
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasMobileOpen = useRef(false);

  // Сохранённое состояние читаем только на клиенте, чтобы не было расхождения
  // разметки при гидрации. Раннюю отрисовку ширины берёт на себя инлайн-скрипт.
  useEffect(() => {
    const stored = readSidebarMode();
    setMode(stored);
    applySidebarMode(stored);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleToggleMode = useCallback(() => {
    setMode((current) => {
      const next: SidebarMode = current === "expanded" ? "collapsed" : "expanded";
      writeSidebarMode(next);
      applySidebarMode(next);
      return next;
    });
  }, []);

  const handleCloseMobile = useCallback(() => setMobileOpen(false), []);
  const handleOpenMobile = useCallback(() => setMobileOpen(true), []);

  useEffect(() => {
    if (!mobileOpen) {
      if (wasMobileOpen.current) {
        menuButtonRef.current?.focus();
      }
      wasMobileOpen.current = false;
      return;
    }
    wasMobileOpen.current = true;

    const sidebar = document.getElementById("app-sidebar");
    sidebar?.querySelector<HTMLElement>("[data-sidebar-close]")?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  return (
    <div
      className="app-shell"
      data-sidebar-mode={mode}
      data-mobile-open={mobileOpen ? "true" : "false"}
    >
      <a className="skip-link" href="#main-content">
        Перейти к содержимому
      </a>

      <Snowfall />

      <Sidebar
        mode={mode}
        mobileOpen={mobileOpen}
        onToggleMode={handleToggleMode}
        onCloseMobile={handleCloseMobile}
      />

      {mobileOpen ? (
        <button
          type="button"
          className="sidebar-overlay"
          onClick={handleCloseMobile}
          aria-label="Закрыть меню"
          tabIndex={-1}
        />
      ) : null}

      <header className="mobile-header">
        <button
          ref={menuButtonRef}
          type="button"
          className="mobile-header__button"
          onClick={handleOpenMobile}
          aria-label="Открыть меню"
          aria-controls="app-sidebar"
          aria-expanded={mobileOpen}
        >
          <MenuIcon />
        </button>
        <Link
          href={DEFAULT_ROUTE}
          className="mobile-header__brand"
          aria-label="NY27 — зимние конкурсы, на главную"
        >
          <span className="mobile-header__mark">
            <GoatEmblem />
          </span>
          <span>NY27 · Год Козы</span>
        </Link>
      </header>

      <div className="app-content">
        <main id="main-content" className="app-main" tabIndex={-1}>
          {children}
        </main>
        <footer className="app-footer">
          <span>NY27 · зимние конкурсы</span>
          <SnowflakeIcon className="app-footer__flake" width={14} height={14} />
          <span>2027 — Год Козы</span>
        </footer>
      </div>
    </div>
  );
}
