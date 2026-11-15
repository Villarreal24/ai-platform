"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Scissors } from "lucide-react";
import type { ApiResponse } from "@/shared/api/client";
import type { Service } from "@/shared/types";
import {
  ServiceForm,
  buildInitialServiceForm,
  validateServiceForm,
  type ServiceFormState,
} from "./service-form";
import { ServiceListItem } from "./service-list-item";

type FilterMode = "active" | "retired" | "all";

interface Props {
  initialServices: Service[];
  defaultCurrency: string;
  userRole: string;
  workspaceErrorCode: string | null;
  catalogErrorCode?: string | null;
}

export function ServiceCatalogClient({
  initialServices,
  defaultCurrency,
  userRole,
  workspaceErrorCode,
  catalogErrorCode = null,
}: Props): React.ReactElement {
  const router = useRouter();
  const canManage = userRole === "owner" || userRole === "admin";

  const [prevInitialServices, setPrevInitialServices] = useState<Service[]>(initialServices);
  const [services, setServices] = useState<Service[]>(initialServices);
  if (prevInitialServices !== initialServices) {
    setPrevInitialServices(initialServices);
    setServices(initialServices);
  }
  const [filter, setFilter] = useState<FilterMode>("active");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<ServiceFormState>(() =>
    buildInitialServiceForm(defaultCurrency),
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
    setForm(buildInitialServiceForm(defaultCurrency));
    setErrorMessage(null);
    setIsFormOpen(true);
  }

  function openEditForm(service: Service): void {
    setEditingId(service.id);
    setForm(buildInitialServiceForm(defaultCurrency, service));
    setErrorMessage(null);
    setIsFormOpen(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const validationError = validateServiceForm(form);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      price: Number(form.price.trim()),
      currency: form.currency.trim().toUpperCase(),
      duration_minutes: Number(form.durationMinutes.trim()),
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
      const response = await fetch(`/api/services/${serviceId}/${action}`, { method: "POST" });
      const body = (await response.json()) as ApiResponse<Service>;
      if (!response.ok || !body.ok || !body.data) {
        setErrorMessage(body.error?.message ?? `Unable to ${action} service.`);
        return;
      }
      const updated = body.data;
      setServices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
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
      {catalogErrorCode && (
        <div role="alert" className="rounded-2xl border border-error-500/30 bg-error-500/10 p-4 text-sm text-error-400">
          Unable to load service catalog ({catalogErrorCode}). Refresh once the API is available.
        </div>
      )}
      {!canManage && (
        <div className="rounded-2xl border border-surface-border bg-surface-raised p-4 text-sm text-text-secondary">
          Read-only view: only workspace owners or admins can create, edit, or retire services.
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-2xl border border-error-500/30 bg-error-500/10 p-4 text-sm text-error-400">
          {errorMessage}
        </div>
      )}

      {isFormOpen && canManage && (
        <ServiceForm
          form={form}
          isEditing={editingId !== null}
          isSubmitting={isSubmitting}
          onChange={setForm}
          onSubmit={(e) => void handleSubmit(e)}
          onCancel={() => {
            setIsFormOpen(false);
            setEditingId(null);
          }}
        />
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
              {catalogErrorCode
                ? "Catalog unavailable while the upstream API is unreachable."
                : "No services match the current filter."}
            </p>
          </div>
        ) : (
          visibleServices.map((svc) => (
            <ServiceListItem
              key={svc.id}
              service={svc}
              canManage={canManage}
              isSubmitting={isSubmitting}
              onEdit={openEditForm}
              onLifecycleAction={(id, action) => void handleLifecycleAction(id, action)}
            />
          ))
        )}
      </div>
    </div>
  );
}
