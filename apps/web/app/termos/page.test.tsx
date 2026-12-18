// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import TermosPage from "./page";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("Página pública /termos — termos e privacidade", () => {
  it("mostra o termo vigente e liga toda menção a AxiosLab para axioslab.com.br", () => {
    render(<TermosPage />);

    expect(
      screen.getByRole("heading", { name: "Termos e privacidade" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Encarregado de proteção de dados/)).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: "AxiosLab" });
    expect(links.length).toBeGreaterThan(1);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "https://axioslab.com.br");
    }
  });
});
