import type { Metadata } from "next";
import Link from "next/link";

import { ContextSwitcher } from "@/components/context-switcher";
import { isReverseSongsEnabled } from "@/lib/reverse-songs-server";
import { isSlideModeEnabled } from "@/lib/slide-mode-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Режим показа",
};

export default function ContextSwitcherPage() {
  const slideshow = isSlideModeEnabled();
  const reverseSongs = isReverseSongsEnabled();

  return (
    <div className="page context-switcher-page">
      <header className="contest-header">
        <Link className="contest-back" href="/contests">
          ← Все конкурсы
        </Link>
        <p className="eyebrow">Настройки · NY27</p>
        <h1 className="page-title contest-title">Режим показа конкурсов</h1>
        <p className="contest-rule">
          Выберите, как показывать задания: все сразу или по одному в режиме слайд-шоу.
          Настройка общая для всех конкурсов и действует на этом устройстве. Ниже можно
          отдельно выбрать направление фрагментов музыкального конкурса.
        </p>
      </header>

      <ContextSwitcher
        initialSlideshow={slideshow}
        initialReverseSongs={reverseSongs}
      />
    </div>
  );
}
