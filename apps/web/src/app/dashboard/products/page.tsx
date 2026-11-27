import { unstable_rethrow } from "next/navigation";
import { ProductCatalogClient } from "@/components/products/product-catalog-client";
import { apiFetch } from "@/shared/api/client";
import { getWorkspaceSettings } from "@/shared/services/data-service";
import { isProductList } from "@/shared/services/product-mutation";

export const dynamic = "force-dynamic";

export default async function ProductsPage(): Promise<React.ReactElement> {
  const [catalog, settings] = await Promise.all([
    apiFetch<unknown>("/products/").catch((error: unknown) => {
      unstable_rethrow(error);
      console.warn("[products] Catalog request failed", error);
      return { ok: false, data: undefined, error: { code: "upstream_unavailable", message: "Catalog unavailable" } };
    }),
    getWorkspaceSettings(),
  ]);

  const validCatalog = catalog.ok && isProductList(catalog.data);
  const products = catalog.ok && isProductList(catalog.data) ? catalog.data : [];
  if (catalog.ok && !validCatalog) {
    console.warn("[products] Catalog returned invalid product data");
  }

  return (
    <ProductCatalogClient
      products={products}
      workspaceId={settings.workspace?.id ?? null}
      role={settings.workspace?.role ?? "member"}
      defaultCurrency={settings.workspace?.currency ?? "MXN"}
      error={catalog.error?.message ?? (catalog.ok && !validCatalog ? "Catalog unavailable" : null) ?? (settings.errorCode ? "Workspace settings unavailable" : null)}
    />
  );
}
