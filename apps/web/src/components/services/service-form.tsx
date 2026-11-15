"use client";

import type { Service } from "@/shared/types";

export interface ServiceFormState {
  name: string;
  description: string;
  price: string;
  currency: string;
  durationMinutes: string;
  isActive: boolean;
}

const MAX_DECIMAL_PRICE_REGEX = /^\d+(\.\d{1,2})?$/;

export function buildInitialServiceForm(
  defaultCurrency: string,
  service?: Service,
): ServiceFormState {
  if (!service) {
    return {
      name: "",
      description: "",
      price: "0",
      currency: defaultCurrency,
      durationMinutes: "30",
      isActive: true,
    };
  }
  return {
    name: service.name,
    description: service.description ?? "",
    price: String(service.price),
    currency: service.currency,
    durationMinutes: String(service.durationMinutes),
    isActive: service.isActive,
  };
}

export function validateServiceForm(form: ServiceFormState): string | null {
  if (form.name.trim().length < 2) {
    return "Service name must be at least 2 characters.";
  }
  const trimmedPrice = form.price.trim();
  if (trimmedPrice === "") {
    return "Price is required.";
  }
  const price = Number(trimmedPrice);
  if (!Number.isFinite(price) || price < 0) {
    return "Price must be 0 or greater.";
  }
  if (!MAX_DECIMAL_PRICE_REGEX.test(trimmedPrice)) {
    return "Price must have at most 2 decimal places.";
  }
  const trimmedDuration = form.durationMinutes.trim();
  const duration = Number(trimmedDuration);
  if (
    trimmedDuration === "" ||
    !Number.isInteger(duration) ||
    duration <= 0 ||
    duration > 1440
  ) {
    return "Duration must be a whole number between 1 and 1440 minutes.";
  }
  if (!/^[A-Z]{3}$/.test(form.currency.trim().toUpperCase())) {
    return "Currency must be a 3-letter ISO code (e.g. MXN).";
  }
  return null;
}

interface ServiceFormProps {
  form: ServiceFormState;
  isEditing: boolean;
  isSubmitting: boolean;
  onChange: (next: ServiceFormState) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function ServiceForm({
  form,
  isEditing,
  isSubmitting,
  onChange,
  onSubmit,
  onCancel,
}: ServiceFormProps): React.ReactElement {
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="bg-surface-raised border border-surface-border rounded-2xl p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-text-primary">
          {isEditing ? "Edit Service" : "New Service"}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-text-muted hover:text-text-primary cursor-pointer"
        >
          Cancel
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="service-name" className="block text-xs text-text-muted mb-1">
            Name
          </label>
          <input
            id="service-name"
            type="text"
            value={form.name}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
            placeholder="Classic Haircut"
            className="w-full rounded-lg border border-surface-border bg-surface-overlay px-3 py-2 text-sm text-text-primary"
          />
        </div>

        <div>
          <label htmlFor="service-duration" className="block text-xs text-text-muted mb-1">
            Duration (minutes)
          </label>
          <input
            id="service-duration"
            type="number"
            min={1}
            max={1440}
            step={1}
            value={form.durationMinutes}
            onChange={(e) => onChange({ ...form, durationMinutes: e.target.value })}
            className="w-full rounded-lg border border-surface-border bg-surface-overlay px-3 py-2 text-sm text-text-primary"
          />
        </div>

        <div>
          <label htmlFor="service-price" className="block text-xs text-text-muted mb-1">
            Price
          </label>
          <input
            id="service-price"
            type="number"
            min={0}
            step="0.01"
            value={form.price}
            onChange={(e) => onChange({ ...form, price: e.target.value })}
            className="w-full rounded-lg border border-surface-border bg-surface-overlay px-3 py-2 text-sm text-text-primary"
          />
        </div>

        <div>
          <label htmlFor="service-currency" className="block text-xs text-text-muted mb-1">
            Currency (ISO 4217)
          </label>
          <input
            id="service-currency"
            type="text"
            maxLength={3}
            value={form.currency}
            onChange={(e) => onChange({ ...form, currency: e.target.value.toUpperCase() })}
            className="w-full rounded-lg border border-surface-border bg-surface-overlay px-3 py-2 text-sm text-text-primary"
          />
        </div>
      </div>

      <div>
        <label htmlFor="service-description" className="block text-xs text-text-muted mb-1">
          Description
        </label>
        <textarea
          id="service-description"
          rows={2}
          value={form.description}
          onChange={(e) => onChange({ ...form, description: e.target.value })}
          placeholder="Optional description used on dashboard and AI answers"
          className="w-full rounded-lg border border-surface-border bg-surface-overlay px-3 py-2 text-sm text-text-primary"
        />
      </div>

      <div className="flex items-center justify-between pt-2">
        <label className="inline-flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => onChange({ ...form, isActive: e.target.checked })}
          />
          <span>Active for scheduling</span>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-medium hover:bg-brand-600 disabled:opacity-50 cursor-pointer"
        >
          {isSubmitting ? "Saving..." : isEditing ? "Save Changes" : "Create Service"}
        </button>
      </div>
    </form>
  );
}
