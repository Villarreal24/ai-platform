"use client";

import { Archive, CheckCircle2, Pencil, RotateCcw } from "lucide-react";
import type { Service } from "@/shared/types";
import { formatCurrency, formatDate, formatDuration } from "@/shared/utils/formatters";

interface ServiceListItemProps {
  service: Service;
  canManage: boolean;
  isSubmitting: boolean;
  onEdit: (service: Service) => void;
  onLifecycleAction: (serviceId: string, action: "retire" | "reactivate") => void;
}

export function ServiceListItem({
  service,
  canManage,
  isSubmitting,
  onEdit,
  onLifecycleAction,
}: ServiceListItemProps): React.ReactElement {
  const isRetired = service.deletedAt !== null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-surface-border last:border-b-0">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-text-primary">
            {service.name}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
              isRetired
                ? "bg-error-500/15 text-error-400"
                : service.isActive
                  ? "bg-success-500/15 text-success-400"
                  : "bg-warning-500/15 text-warning-400"
            }`}
          >
            <CheckCircle2 size={11} />
            {isRetired
              ? `Retired ${formatDate(service.deletedAt ?? undefined)}`
              : service.isActive
                ? "Active"
                : "Paused"}
          </span>
        </div>
        {service.description && (
          <p className="text-xs text-text-muted">{service.description}</p>
        )}
      </div>

      <div className="flex items-center gap-6">
        <div className="text-right">
          <p className="text-sm font-semibold text-text-primary">
            {formatCurrency(service.price, service.currency)}
          </p>
          <p className="text-xs text-text-muted">
            {formatDuration(service.durationMinutes)}
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            {!isRetired ? (
              <>
                <button
                  type="button"
                  onClick={() => onEdit(service)}
                  disabled={isSubmitting}
                  aria-label={`Edit ${service.name}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-surface-border text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                >
                  <Pencil size={12} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLifecycleAction(service.id, "retire")}
                  disabled={isSubmitting}
                  aria-label={`Retire ${service.name}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-error-500/30 text-xs text-error-400 hover:bg-error-500/10 cursor-pointer"
                >
                  <Archive size={12} />
                  <span>Retire</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onLifecycleAction(service.id, "reactivate")}
                disabled={isSubmitting}
                aria-label={`Reactivate ${service.name}`}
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
}
