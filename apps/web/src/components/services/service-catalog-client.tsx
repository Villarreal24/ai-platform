"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, Pencil, Plus, RotateCcw, Scissors } from "lucide-react";
import type { ApiResponse } from "@/shared/api/client";
import type { Service } from "@/shared/types";
import { formatCurrency, formatDate, formatDuration } from "@/shared/utils/formatters";

type FilterMode = "active" | "retired" | "all";

interface ServiceFormState {
  name: string;
  description: string;
  price: string;
  currency: string;
  durationMinutes: string;
  isActive: boolean;
}

interface Props {
  initialServices: Service[];
  defaultCurrency: string;
  userRole: string;
  workspaceErrorCode: string | null;
}

function buildInitialForm(defaultCurrency: string, service?: Service): ServiceFormState {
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

function validateForm(form: ServiceFormState): string | null {
  if (form.name.trim().length < 2) {
    return "Service name must be at least 2 characters.";
  }
  const price = Number(form.price);
  if (!Number.isFinite(price) || price < 0) {
    return "Price must be 0 or greater.";
  }
  const duration = Number(form.durationMinutes);
  if (!Number.isInteger(duration) || duration <= 0 || duration > 1440) {
    return "Duration must be a whole number between 1 and 1440 minutes.";
  }
  if (!/^[A-Z]{3}$/.test(form.currency.trim().toUpperCase())) {
    return "Currency must be a 3-letter ISO code (e.g. MXN).";
  }
  return null;
}

export function ServiceCatalogClient({
  initialServices,
  defaultCurrency,
  userRole,
  workspaceErrorCode,
}: Props): React.ReactElement {
  const router = useRouter();
  const canManage = userRole === "owner" || userRole === "admin";

  const [services, setServices] = useState<Service[]>(initialServices);
  const [filter, setFilter] = useState<FilterMode>("active");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<ServiceFormState>(() =>
    buildInitialForm(defaultCurrency),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const visibleServices = services.filter((svc) => {
    if (filter === "active") return svc.deletedAt === null;
    if (filter === "retired") return svc.deletedAt !== null;
    return true;
  });

  const activeCount = services.filter((s) => s.deletedAt === null && s.isActive).length;
  const retiredCount = services.filter((s) => s.deletedAt !== null).length;

  function openCreateForm(): void {
    setEditingId(null);
    setForm(buildInitialForm(defaultCurrency));
    setErrorMessage(null);
    setIsFormOpen(true);
  }

  function openEditForm(service: Service): void {
    setEditingId(service.id);
    setForm(buildInitialForm(defaultCurrency, service));
    setErrorMessage(null);
    setIsFormOpen(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const validationError = validateForm(form);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      price: Number(form.price),
      currency: form.currency.trim().toUpperCase(),
      duration_minutes: Number(form.durationMinutes),
      is_active: form.isActive,
    };

    try {
      const targetUrl = editingId ? `/api/services/${editingId}` : "/api/services";
      const response = await fetch(targetUrl, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as ApiResponse<Service>;
      if (!response.ok || !body.ok || !body.data) {
        setErrorMessage(body.error?.message ?? "Unable to save service.");
        return;
      }

      const saved = body.data;
      setServices((prev) =>
        editingId
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [...prev, saved].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setIsFormOpen(false);
      setEditingId(null);
      router.refresh();
    } catch {
      setErrorMessage("Network error while saving service.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLifecycleAction(
    serviceId: string,
    action: "retire" | "reactivate",
  ): Promise<void> {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/services/${serviceId}/${action}`, {
        method: "POST",
      });
      const body = (await response.json()) as ApiResponse<Service>;
      if (!response.ok || !body.ok || !body.data) {
        setErrorMessage(body.error?.message ?? `Unable to ${action} service.`);
        return;
      }
      const updated = body.data;
      setServices((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      router.refresh();
    } catch {
      setErrorMessage(`Network error while trying to ${action} service.`);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text-primary">
            Service Catalog
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            {activeCount} active · {retiredCount} retired — booking snapshots remain preserved
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-medium hover:bg-brand-600 transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Service</span>
          </button>
        )}
      </div>

      {workspaceErrorCode && (
        <div className="rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm text-text-primary">
          Unable to verify workspace configuration ({workspaceErrorCode}).
        </div>
      )}

      {!canManage && (
        <div className="rounded-2xl border border-surface-border bg-surface-raised p-4 text-sm text-text-secondary">
          Read-only view: only workspace owners or admins can create, edit, or retire services.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-error-500/30 bg-error-500/10 p-4 text-sm text-error-400"
        >
          {errorMessage}
        </div>
      )}

      {isFormOpen && canManage && (
        <form
          onSubmit={handleSubmit}
          className="bg-surface-raised border border-surface-border rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-text-primary">
              {editingId ? "Edit Service" : "New Service"}
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false);
                setEditingId(null);
              }}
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
                onChange={(e) => setForm({ ...form, name: e.target.value })}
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
                onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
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
                onChange={(e) => setForm({ ...form, price: e.target.value })}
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
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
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
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional description used on dashboard and AI answers"
              className="w-full rounded-lg border border-surface-border bg-surface-overlay px-3 py-2 text-sm text-text-primary"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              <span>Active for scheduling</span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-medium hover:bg-brand-600 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? "Saving..." : editingId ? "Save Changes" : "Create Service"}
            </button>
          </div>
        </form>
      )}

      <div className="flex gap-2">
        {(["active", "retired", "all"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
              filter === tab
                ? "bg-surface-overlay text-text-primary border border-surface-border"
                : "text-text-muted hover:text-text-primary"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="bg-surface-raised border border-surface-border rounded-2xl overflow-hidden">
        {visibleServices.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
            <Scissors size={20} className="text-text-muted" />
            <p className="text-sm text-text-muted">
              No services match the current filter.
            </p>
          </div>
        ) : (
          visibleServices.map((svc) => {
            const isRetired = svc.deletedAt !== null;
            return (
              <div
                key={svc.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-surface-border last:border-b-0"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-text-primary">
                      {svc.name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                        isRetired
                          ? "bg-error-500/15 text-error-400"
                          : svc.isActive
                            ? "bg-success-500/15 text-success-400"
                            : "bg-warning-500/15 text-warning-400"
                      }`}
                    >
                      <CheckCircle2 size={11} />
                      {isRetired
                        ? `Retired ${formatDate(svc.deletedAt ?? undefined)}`
                        : svc.isActive
                          ? "Active"
                          : "Paused"}
                    </span>
                  </div>
                  {svc.description && (
                    <p className="text-xs text-text-muted">{svc.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <p className="text-sm font-semibold text-text-primary">
                      {formatCurrency(svc.price, svc.currency)}
                    </p>
                    <p className="text-xs text-text-muted">
                      {formatDuration(svc.durationMinutes)}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-2">
                      {!isRetired ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(svc)}
                            disabled={isSubmitting}
                            aria-label={`Edit ${svc.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-surface-border text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                          >
                            <Pencil size={12} />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleLifecycleAction(svc.id, "retire")}
                            disabled={isSubmitting}
                            aria-label={`Retire ${svc.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-error-500/30 text-xs text-error-400 hover:bg-error-500/10 cursor-pointer"
                          >
                            <Archive size={12} />
                            <span>Retire</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleLifecycleAction(svc.id, "reactivate")}
                          disabled={isSubmitting}
                          aria-label={`Reactivate ${svc.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-surface-border text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Reactivate</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
