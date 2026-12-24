import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { MediaGallery } from "@/components/media-gallery";
import type { MediaItem } from "@/lib/api";

const PHOTO: MediaItem = {
  id: 1,
  filename: "8f2a1c0e.jpg",
  folder: "",
  original_name: "snow.jpg",
  mime_type: "image/jpeg",
  size: 2048,
  kind: "photo",
  created_at: "2027-01-01T12:00:00Z",
};

describe("Увеличение фото в медиатеке", () => {
  it("открывает фото в модальном окне и закрывается по Escape", async () => {
    const user = userEvent.setup();
    render(<MediaGallery items={[PHOTO]} />);

    const trigger = screen.getByRole("button", { name: "Открыть фото «snow.jpg»" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("snow.jpg");
    expect(within(dialog).getByRole("img", { name: "snow.jpg" })).toHaveAttribute(
      "src",
      "http://localhost:8000/api/v1/media/photo/8f2a1c0e.jpg",
    );

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("закрывается по Пробелу", async () => {
    const user = userEvent.setup();
    render(<MediaGallery items={[PHOTO]} />);
    const trigger = screen.getByRole("button", { name: "Открыть фото «snow.jpg»" });
    await user.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard(" ");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("открывает фото по клику на само изображение", async () => {
    const user = userEvent.setup();
    render(<MediaGallery items={[PHOTO]} />);

    await user.click(screen.getByAltText("snow.jpg"));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
