import { describe, expect, it } from "vitest";
import { validateProductForm } from "@/components/products/product-form";
import { prepareProductInput } from "./product-input";

const whitespace = [
  ...Array.from({ length: 5 }, (_, index) => 0x09 + index),
  ...Array.from({ length: 5 }, (_, index) => 0x1c + index),
  0x85, 0xa0, 0x1680,
  ...Array.from({ length: 11 }, (_, index) => 0x2000 + index),
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
];
const form = { name: "Oil", description: "", price: "0", currency: "MXN", isActive: true };

describe("canonical product input validation", () => {
  it.each(whitespace)("validates Python strip U+%s before checking boundaries", (codepoint) => {
    const padding = String.fromCodePoint(codepoint);
    expect(validateProductForm({
      ...form, name: `${padding}${"N".repeat(120)}${padding}`,
      description: `${padding}${"D".repeat(1000)}${padding}`,
      price: `${padding}99999999.99${padding}`, currency: `${padding}mxn${padding}`,
    })).toBeNull();
    expect(validateProductForm({ ...form, name: `${padding}A${padding}` }))
      .toBe("Name must contain 2 to 120 characters.");
    expect(prepareProductInput({
      ...form, name: `${padding}Oil${padding}`, description: padding,
      price: `${padding}12.50${padding}`, currency: `${padding}mxn${padding}`,
    })).toEqual({ error: null, input: { name: "Oil", description: null, price: 12.5, currency: "MXN", is_active: true } });
    expect(prepareProductInput({ ...form, description: `A${padding}B` }).input?.description).toBe(`A${padding}B`);
  });

  it.each(["\ufeff", "\u200b"])("preserves non-strip invisibles %s during validation", (invisible) => {
    expect(validateProductForm({ ...form, name: `${invisible}A` })).toBeNull();
    expect(prepareProductInput({ ...form, name: `${invisible}A`, description: invisible, isActive: false })).toEqual({
      error: null, input: { name: `${invisible}A`, description: invisible, price: 0, currency: "MXN", is_active: false },
    });
    expect(validateProductForm({ ...form, currency: `${invisible}MXN` }))
      .toBe("Currency must be a three-letter code.");
    expect(validateProductForm({ ...form, price: `${invisible}1` }))
      .toBe("Price must be non-negative with at most two decimal places.");
    expect(validateProductForm({ ...form, description: `${invisible}${"D".repeat(1000)}` }))
      .toBe("Description is too long.");
  });

  it("counts Unicode code points at API name and description boundaries", () => {
    const emoji = "😀";
    expect(validateProductForm({ ...form, name: emoji })).toBe("Name must contain 2 to 120 characters.");
    expect(validateProductForm({ ...form, name: emoji.repeat(2) })).toBeNull();
    expect(validateProductForm({ ...form, name: emoji.repeat(120), description: emoji.repeat(1000) })).toBeNull();
    expect(validateProductForm({ ...form, name: emoji.repeat(121) })).toBe("Name must contain 2 to 120 characters.");
    expect(validateProductForm({ ...form, description: emoji.repeat(1001) })).toBe("Description is too long.");
  });

  it("preserves ordinary validation and numeric syntax", () => {
    expect(validateProductForm(form)).toBeNull();
    expect(validateProductForm({ ...form, name: "AB" })).toBeNull();
    for (const price of ["0", "01.20", "99999999.99"]) {
      expect(validateProductForm({ ...form, price })).toBeNull();
    }
    for (const price of ["", "-0.01", "1.234", "100000000", "1e2", "+1", "NaN", "Infinity", "1 2"]) {
      expect(validateProductForm({ ...form, price }))
        .toBe("Price must be non-negative with at most two decimal places.");
    }
    expect(validateProductForm({ ...form, name: "N".repeat(121) }))
      .toBe("Name must contain 2 to 120 characters.");
    expect(validateProductForm({ ...form, description: "D".repeat(1001) }))
      .toBe("Description is too long.");
  });
});
