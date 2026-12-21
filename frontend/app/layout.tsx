import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { SIDEBAR_INIT_SCRIPT } from "@/lib/sidebar";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "NY27 — зимние конкурсы · Год Козы 2027",
    template: "%s · NY27",
  },
  description:
    "Новогодний сайт конкурсов NY27: зимние конкурсы, медиатека и праздничное настроение. 2027 — Год Козы.",
  applicationName: "NY27",
};

export const viewport: Viewport = {
  themeColor: "#071527",
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
