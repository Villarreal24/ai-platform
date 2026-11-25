import type { FormEvent } from "react";
import type { Product } from "@/shared/types/product";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProductForm, type ProductFormState } from "./product-form";

interface Props {
  products: Product[];
  canManage: boolean;
  error: string | null;
  message: string | null;
  open: boolean;
  editing: boolean;
  form: ProductFormState;
  pending: boolean;
  recoveryRequired: boolean;
  onRecover: () => void;
  onStartSeparate?: () => void;
  onOpen: (product?: Product) => void;
  onChange: (form: ProductFormState) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  onToggle: (product: Product) => void;
}

export function ProductCatalogView({
  products, canManage, error, message, open, editing, form, pending,
  recoveryRequired, onRecover, onStartSeparate, onOpen, onChange, onSubmit, onCancel, onToggle,
}: Props): React.ReactElement {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text-primary">Product Catalog</h1>
          <p className="mt-1 text-sm text-text-secondary">Informational products only; stock and sales are not managed here.</p>
        </div>
        {canManage && <Button disabled={pending} onClick={() => onOpen()}>Add product</Button>}
      </div>
      {error && <p role="alert" className="rounded-lg border border-error-500/30 p-4 text-error-400">{error}</p>}
      {message && <p role="alert" className="rounded-lg border border-error-500/30 p-4 text-error-400">{message}</p>}
      {!canManage && <p className="text-sm text-text-secondary">Read-only view: only owners and admins can manage products.</p>}
      {open && canManage && <ProductForm form={form} editing={editing} pending={pending} recoveryRequired={recoveryRequired} onRecover={onRecover} onStartSeparate={onStartSeparate} onChange={onChange} onSubmit={onSubmit} onCancel={onCancel} />}
      <div className="overflow-hidden rounded-2xl border border-surface-border bg-surface-raised">
        {products.length === 0 ? (
          <p className="p-5 text-sm text-text-secondary">{error ? "Catalog unavailable." : "No products yet."}</p>
        ) : products.map((product) => (
          <div key={product.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-surface-border p-5 last:border-b-0">
            <div>
              <h2 className="font-medium text-text-primary">{product.name}</h2>
              {product.description && <p className="text-sm text-text-secondary">{product.description}</p>}
              <p className="text-sm text-text-secondary">{product.price.toFixed(2)} {product.currency} · {product.is_active ? "Active" : "Inactive"}</p>
            </div>
            {canManage && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild disabled={pending}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    aria-label={`Actions for ${product.name}`}
                    className="px-3 py-2 text-sm"
                  >
                    Actions
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onOpen(product)}>Edit</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onToggle(product)}>
                    {product.is_active ? "Deactivate" : "Reactivate"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
