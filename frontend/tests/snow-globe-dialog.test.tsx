import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { SnowGlobePrizeDialog } from "@/components/snow-globe-prize-dialog";
import type { SnowGlobePrizeSnapshot } from "@/lib/api";

const PRIZE: SnowGlobePrizeSnapshot = {
  id: "plaid",
  emoji: "🧶",
  title: "Плед",
  description: "Большой и тёплый. Помогает притвориться, что не слышишь, как тебя зовут ужинать.",
};

function Harness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Открыть подарок
      </button>
      {open ? (
        <SnowGlobePrizeDialog
          prize={PRIZE}
          number={37}
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

describe("Диалог подарка «Снежного шара»", () => {
  it("имеет доступные роли, подписи, описание и не содержит промокода", () => {
    const onClose = vi.fn();
    render(<SnowGlobePrizeDialog prize={PRIZE} number={37} onClose={onClose} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const titleId = dialog.getAttribute("aria-labelledby");
    const descriptionId = dialog.getAttribute("aria-describedby");
    expect(titleId).toBeTruthy();
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(titleId as string)).toHaveTextContent("Ваш подарок");
    expect(document.getElementById(descriptionId as string)).toHaveTextContent(PRIZE.description);
    expect(within(dialog).getByText(PRIZE.title)).toBeInTheDocument();
    expect(within(dialog).getByText("Ваш номер:")).toBeInTheDocument();
    expect(within(dialog).getByText("37")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Отлично!" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Закрыть" })).toBeInTheDocument();
    expect(screen.queryByText(/промокод/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /копир/i })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(
      within(dialog).getByRole("button", { name: "Отлично!" }),
    );
  });

  it("удерживает фокус по Tab и Shift+Tab внутри окна", () => {
    render(<SnowGlobePrizeDialog prize={PRIZE} number={37} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    const close = within(dialog).getByRole("button", { name: "Закрыть" });
    const ok = within(dialog).getByRole("button", { name: "Отлично!" });

    expect(document.activeElement).toBe(ok);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(ok);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("закрывается по Escape, крестику, подложке и «Отлично!», но не по клику внутри", () => {
    const onClose = vi.fn();
    render(<SnowGlobePrizeDialog prize={PRIZE} number={37} onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Отлично!" }));
    expect(onClose).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByTestId("snow-globe-dialog-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(4);

    fireEvent.click(screen.getByRole("heading", { name: "Ваш подарок" }));
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it("снимает блокировку прокрутки и возвращает фокус открывшему элементу", () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Открыть подарок" });
    opener.focus();
    fireEvent.click(opener);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Отлично!" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(opener);
  });
});
