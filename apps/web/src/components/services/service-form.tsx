"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="service-name" className="text-xs text-text-muted mb-1">
            Name
          </Label>
          <Input
            id="service-name"
            type="text"
            value={form.name}
            disabled={isSubmitting}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
            placeholder="Classic Haircut"
          />
        </div>

        <div>
          <Label htmlFor="service-duration" className="text-xs text-text-muted mb-1">
            Duration (minutes)
          </Label>
          <Input
            id="service-duration"
            type="number"
            min={1}
            max={1440}
            step={1}
            value={form.durationMinutes}
            disabled={isSubmitting}
            onChange={(e) => onChange({ ...form, durationMinutes: e.target.value })}
          />
        </div>

        <div>
          <Label htmlFor="service-price" className="text-xs text-text-muted mb-1">
            Price
          </Label>
          <Input
            id="service-price"
            type="number"
            min={0}
            step="0.01"
            value={form.price}
            disabled={isSubmitting}
            onChange={(e) => onChange({ ...form, price: e.target.value })}
          />
        </div>

        <div>
          <Label htmlFor="service-currency" className="text-xs text-text-muted mb-1">
            Currency (ISO 4217)
          </Label>
          <Input
            id="service-currency"
            type="text"
            maxLength={3}
            value={form.currency}
            disabled={isSubmitting}
            onChange={(e) => onChange({ ...form, currency: e.target.value.toUpperCase() })}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="service-description" className="text-xs text-text-muted mb-1">
          Description
        </Label>
        <Textarea
          id="service-description"
          rows={2}
          value={form.description}
          disabled={isSubmitting}
          onChange={(e) => onChange({ ...form, description: e.target.value })}
          placeholder="Optional description used on dashboard and AI answers"
        />
      </div>

      <div className="flex items-center justify-between pt-2">
        <Label className="inline-flex items-center gap-2 text-sm text-text-secondary">
          <Input
            type="checkbox"
            checked={form.isActive}
            disabled={isSubmitting}
            onChange={(e) => onChange({ ...form, isActive: e.target.checked })}
          />
          <span>Active for scheduling</span>
        </Label>

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : isEditing ? "Save Changes" : "Create Service"}
        </Button>
      </div>
    </form>
  );
}
