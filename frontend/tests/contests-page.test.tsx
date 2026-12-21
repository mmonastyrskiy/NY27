import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ContestsPage from "@/app/contests/page";

describe("Страница «Конкурсы»", () => {
  it("показывает заготовку сезона и тему «Год Козы 2027»", () => {
    const { container } = render(<ContestsPage />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Год Козы");
    expect(heading).toHaveTextContent("время зимних чудес");
    expect(screen.getByText("2027 · Год Козы")).toBeInTheDocument();
    expect(screen.getByText("Год Козы по восточному календарю")).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 2, name: "Первый сезон уже готовится" }),
    ).toBeInTheDocument();
    expect(screen.getByText("В подготовке")).toBeInTheDocument();
    expect(container.querySelector(".hero-art__goat")).not.toBeNull();
  });

  it("ведёт в медиатеку и не содержит пунктов меню", () => {
    render(<ContestsPage />);

    expect(screen.getByRole("link", { name: /Открыть медиатеку/ })).toHaveAttribute(
      "href",
      "/media",
    );
    expect(screen.getByRole("link", { name: "Медиатеку" })).toHaveAttribute("href", "/media");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});
