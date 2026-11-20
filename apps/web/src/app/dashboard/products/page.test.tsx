import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProductsPage from "./page";
import { apiFetch } from "@/shared/api/client";
import { getWorkspaceSettings } from "@/shared/services/data-service";

vi.mock("@/shared/api/client", () => ({ apiFetch: vi.fn() }));
vi.mock("@/shared/services/data-service", () => ({ getWorkspaceSettings: vi.fn() }));
vi.mock("@/components/products/product-catalog-client", () => ({
  ProductCatalogClient: ({ products, error }: { products: unknown[]; error: string | null }) => (
    <div><span data-testid="count">{products.length}</span><span>{error}</span></div>
  ),
}));

describe("product catalog page", () => {
  beforeEach(() => {
    vi.mocked(getWorkspaceSettings).mockResolvedValue({
      workspace: null, errorCode: null,
    });
  });

  it.each([
    ["not an array", { items: [] }],
    ["invalid product", [{ id: "bad", price: "3" }]],
  ])("surfaces malformed catalog data: %s", async (_, data) => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true, data });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(await ProductsPage());
    expect(screen.getByTestId("count")).toHaveTextContent("0");
    expect(screen.getByText("Catalog unavailable")).toBeInTheDocument();
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });

  it("renders a valid catalog", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: true,
      data: [{ id: "p", workspace_id: "w", name: "Oil", description: null, price: 3, currency: "MXN", is_active: true }],
    });
    render(await ProductsPage());
    expect(screen.getByTestId("count")).toHaveTextContent("1");
  });

  it.each(["created_at", "updated_at"])("rejects invalid %s types", async (field) => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true, data: [{
      id: "p", workspace_id: "w", name: "Oil", description: null,
      price: 3, currency: "MXN", is_active: true, [field]: { invalid: true },
    }] });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(await ProductsPage());
    expect(screen.getByTestId("count")).toHaveTextContent("0");
    expect(screen.getByText("Catalog unavailable")).toBeInTheDocument();
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });

  it.each(["created_at", "updated_at"])("accepts valid and null %s timestamps", async (field) => {
    for (const value of ["2026-01-02T03:04:05Z", null]) {
      vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true, data: [{
        id: "p", workspace_id: "w", name: "Oil", description: null,
        price: 3, currency: "MXN", is_active: true, [field]: value,
      }] });
      const view = render(await ProductsPage());
      expect(screen.getByTestId("count")).toHaveTextContent("1");
      view.unmount();
    }
  });
});
