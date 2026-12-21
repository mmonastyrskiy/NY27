export const SIDEBAR_STORAGE_KEY = "ny27:sidebar-collapsed";
export const SIDEBAR_HTML_ATTR = "data-sidebar";

export type SidebarMode = "expanded" | "collapsed";

export function parseSidebarMode(raw: string | null): SidebarMode {
  return raw === "collapsed" ? "collapsed" : "expanded";
}

/** Читает сохранённое состояние меню. При недоступном localStorage — развёрнуто. */
export function readSidebarMode(): SidebarMode {
  if (typeof window === "undefined") {
    return "expanded";
  }
  try {
    return parseSidebarMode(window.localStorage.getItem(SIDEBAR_STORAGE_KEY));
  } catch {
    return "expanded";
  }
}

export function writeSidebarMode(mode: SidebarMode): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, mode);
  } catch {
    // Хранилище может быть недоступно (приватный режим, политика браузера) —
    // интерфейс продолжает работать, просто без запоминания состояния.
  }
}

/** Выставляет атрибут на <html>, по которому CSS мгновенно применяет ширину сайдбара. */
export function applySidebarMode(mode: SidebarMode): void {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.setAttribute(SIDEBAR_HTML_ATTR, mode);
}

/**
 * Инлайн-скрипт для <head>: применяет сохранённое состояние до первой отрисовки,
 * чтобы свёрнутое меню не «прыгало» из развёрнутого после гидрации.
 */
export const SIDEBAR_INIT_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(
  SIDEBAR_STORAGE_KEY,
)})==="collapsed"){document.documentElement.setAttribute(${JSON.stringify(
  SIDEBAR_HTML_ATTR,
)},"collapsed");}}catch(e){}})();`;
