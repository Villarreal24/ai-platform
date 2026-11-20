import type { ProductInput } from "@/shared/types/product";

export interface ProductFormState {
  name: string;
  description: string;
  price: string;
  currency: string;
  isActive: boolean;
}

type PreparedProductInput =
  | { input: ProductInput; error: null }
  | { input: null; error: string };

function stripProductWhitespace(value: string): string {
  // Python str.strip differs from JS trim: C0 separators/NEL are whitespace,
  // but BOM (U+FEFF) is not. Keep this explicit set aligned with the API/SQL.
  return value.replace(/^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g, "");
}

export function prepareProductInput(form: ProductFormState): PreparedProductInput {
  const name = stripProductWhitespace(form.name);
  const description = stripProductWhitespace(form.description) || null;
  const price = stripProductWhitespace(form.price);
  const currency = stripProductWhitespace(form.currency).toUpperCase();

  const nameLength = Array.from(name).length;
  if (nameLength < 2 || nameLength > 120)
    return { input: null, error: "Name must contain 2 to 120 characters." };
  if (description !== null && Array.from(description).length > 1000)
    return { input: null, error: "Description is too long." };
  if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) > 99_999_999.99)
    return { input: null, error: "Price must be non-negative with at most two decimal places." };
  if (!/^[A-Z]{3}$/.test(currency))
    return { input: null, error: "Currency must be a three-letter code." };

  return {
    input: { name, description, price: Number(price), currency, is_active: form.isActive },
    error: null,
  };
}
