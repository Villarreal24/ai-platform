import type { FormEvent } from "react";
import type { Product } from "@/shared/types/product";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { prepareProductInput, type ProductFormState } from "@/shared/services/product-input";

export type { ProductFormState } from "@/shared/services/product-input";

export function initialProductForm(currency: string, product?: Product): ProductFormState {
  return {
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price) : "0",
    currency: product?.currency ?? currency,
    isActive: product?.is_active ?? true,
  };
}

export function validateProductForm(form: ProductFormState): string | null {
  return prepareProductInput(form).error;
}

interface Props {
  form: ProductFormState;
  editing: boolean;
  pending: boolean;
  recoveryRequired: boolean;
  onRecover: () => void;
  onStartSeparate?: () => void;
  onChange: (form: ProductFormState) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function ProductForm({ form, editing, pending, recoveryRequired, onRecover, onStartSeparate, onChange, onSubmit, onCancel }: Props): React.ReactElement {
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-surface-border bg-surface-raised p-5">
      <fieldset disabled={pending} className="space-y-4">
        <h2 className="font-semibold text-text-primary">{editing ? "Edit product" : "Add product"}</h2>
        <fieldset disabled={!!onStartSeparate} className="space-y-4">
          <Label>
            Name
            <Input value={form.name} maxLength={240} onChange={(e) => onChange({ ...form, name: e.target.value })} />
          </Label>
          <Label>
            Description
            <Textarea value={form.description} maxLength={2000} onChange={(e) => onChange({ ...form, description: e.target.value })} />
          </Label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Label>
              Price
              <Input inputMode="decimal" value={form.price} onChange={(e) => onChange({ ...form, price: e.target.value })} />
            </Label>
            <Label>
              Currency
              <Input value={form.currency} maxLength={3} onChange={(e) => onChange({ ...form, currency: e.target.value })} />
            </Label>
          </div>
          <Label className="flex items-center gap-2">
            <Input type="checkbox" checked={form.isActive} onChange={(e) => onChange({ ...form, isActive: e.target.checked })} />
            Active
          </Label>
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <Button disabled={pending || recoveryRequired} type="submit">
            {editing ? "Save product" : "Create product"}
          </Button>
          {recoveryRequired && <Button type="button" disabled={pending} onClick={onRecover}>Recover previous creation</Button>}
          {onStartSeparate && <Button type="button" variant="outline" onClick={onStartSeparate}>Start a separate creation</Button>}
          <Button type="button" disabled={pending} variant="outline" onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
