import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, uploadMedia: vi.fn() };
});

import { UploadForm } from "@/components/upload-form";
import { uploadMedia, type MediaItem } from "@/lib/api";

const UPLOADED: MediaItem = {
  id: 10,
  filename: "00000000-0000-0000-0000-000000000000.mp3",
  folder: "",
  original_name: "melody.mp3",
  mime_type: "audio/mpeg",
  size: 3,
  kind: "music",
  created_at: "2027-01-01T12:00:00Z",
};

function fileInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  expect(input).not.toBeNull();
  return input as HTMLInputElement;
}

describe("UploadForm", () => {
  beforeEach(() => {
    vi.mocked(uploadMedia).mockReset();
    refreshMock.mockReset();
  });

  it("переключает на «Музыку», показывает аудио-форматы и загружает через upload/music", async () => {
    const user = userEvent.setup();
    const { container } = render(<UploadForm />);

    expect(screen.getByRole("button", { name: "Фото" })).toHaveAttribute("aria-pressed", "true");
    const musicTab = screen.getByRole("button", { name: "Музыка" });
    expect(musicTab).toHaveAttribute("aria-pressed", "false");
    expect(fileInput(container).getAttribute("accept")).toContain(".jpg");

    await user.click(musicTab);

    expect(musicTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Фото" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Видео" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(fileInput(container).getAttribute("accept")).toContain(".mp3");
    expect(fileInput(container).getAttribute("accept")).toContain(".flac");
    expect(fileInput(container).getAttribute("accept")).toContain("audio/mpeg");
    expect(
      screen.getByText("MP3, M4A, AAC, OGG, WAV, FLAC или OPUS"),
    ).toBeInTheDocument();

    const track = new File([new Uint8Array([1, 2, 3])], "melody.mp3", {
      type: "audio/mpeg",
    });
    await user.upload(fileInput(container), track);
    expect(screen.getByText("melody.mp3")).toBeInTheDocument();

    vi.mocked(uploadMedia).mockResolvedValue(UPLOADED);
    await user.click(screen.getByRole("button", { name: "Загрузить" }));

    await waitFor(() => expect(uploadMedia).toHaveBeenCalledTimes(1));
    expect(uploadMedia).toHaveBeenCalledWith("music", track);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Файл «melody.mp3» загружен.",
    );
    expect(screen.getByText("Файл не выбран")).toBeInTheDocument();
  });

  it("сбрасывает выбранный файл при смене типа", async () => {
    const user = userEvent.setup();
    const { container } = render(<UploadForm />);

    const photo = new File([new Uint8Array([1])], "snow.jpg", { type: "image/jpeg" });
    await user.upload(fileInput(container), photo);
    expect(screen.getByText("snow.jpg")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Музыка" }));

    expect(screen.queryByText("snow.jpg")).not.toBeInTheDocument();
    expect(screen.getByText("Файл не выбран")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Загрузить" })).toBeDisabled();
  });
});
