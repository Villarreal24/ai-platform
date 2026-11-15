import { Sparkles } from "lucide-react";
import { getBookings } from "@/shared/services/data-service";
import {
  formatCurrency,
  formatDate,
  formatDuration,
  formatTime,
} from "@/shared/utils/formatters";

export const dynamic = "force-dynamic";

type StatusChip = { bg: string; color: string; label: string };

const statusStyleByKey = new Map<string, StatusChip>([
  ["confirmed", { bg: "bg-success-500/15", color: "text-success-400", label: "Confirmed" }],
  ["pending", { bg: "bg-warning-500/15", color: "text-warning-400", label: "Pending" }],
  ["completed", { bg: "bg-brand-500/15", color: "text-brand-400", label: "Completed" }],
  ["cancelled", { bg: "bg-error-500/15", color: "text-error-400", label: "Cancelled" }],
]);

const fallbackStatusStyle: StatusChip = {
  bg: "bg-neutral-500/15",
  color: "text-neutral-400",
  label: "Unknown",
};

function labelForStatus(status: string | undefined): string {
  if (!status?.trim()) return "Unknown";
  return status
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function getStatusStyle(status: string | undefined): StatusChip {
  const key = String(status ?? "").toLowerCase();
  const mapped = statusStyleByKey.get(key);
  if (mapped) return mapped;
  return { ...fallbackStatusStyle, label: labelForStatus(status) };
}

export default async function BookingsPage(): Promise<React.ReactElement> {
  const bookings = await getBookings();

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <p className="font-display text-2xl font-bold text-text-primary">
            Bookings
          </p>
          <p className="text-sm text-text-secondary mt-1">
            Manage all scheduled and past appointments
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface-raised border border-surface-border rounded-2xl overflow-hidden">
        {/* Header */}
        <div className="flex px-5 py-3 bg-surface-overlay border-b border-surface-border gap-4">
          <span className="flex-[1.5] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Client
          </span>
          <span className="flex-[1.5] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Service
          </span>
          <span className="flex-1 text-xs font-semibold text-text-muted uppercase tracking-wider">
            Date & Time
          </span>
          <span className="flex-[0.8] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Status
          </span>
          <span className="flex-[0.5] text-xs font-semibold text-text-muted uppercase tracking-wider text-center">
            AI
          </span>
        </div>

        {/* Rows */}
        {bookings.length === 0 ? (
          <div className="flex px-5 py-10 justify-center items-center">
            <p className="text-sm text-text-muted">
              No bookings yet — data loads from the API when available.
            </p>
          </div>
        ) : (
          bookings.map((b) => {
            const style = getStatusStyle(b.status);
            return (
              <div
                key={b.id}
                className="flex px-5 py-3.5 items-center gap-4 border-b border-surface-border hover:bg-surface-overlay transition-colors duration-100 cursor-pointer"
              >
                <div className="flex-[1.5]">
                  <p className="text-sm font-medium text-text-primary">
                    {b.clientName ?? "—"}
                  </p>
                </div>
                <div className="flex-[1.5]">
                  <p className="text-sm text-text-secondary">
                    {b.service ?? "—"}
                  </p>
                  {(b.servicePriceSnapshot != null ||
                    b.serviceDurationMinutesSnapshot != null) && (
                    <p className="text-xs text-text-muted">
                      {b.servicePriceSnapshot != null
                        ? formatCurrency(
                            b.servicePriceSnapshot,
                            b.serviceCurrencySnapshot ?? "MXN",
                          )
                        : ""}
                      {b.servicePriceSnapshot != null &&
                      b.serviceDurationMinutesSnapshot != null
                        ? " · "
                        : ""}
                      {b.serviceDurationMinutesSnapshot != null
                        ? formatDuration(b.serviceDurationMinutesSnapshot)
                        : ""}
                    </p>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-sm text-text-secondary">
                    {formatDate(b.date)}
                  </p>
                  <p className="text-xs text-text-muted">
                    {formatTime(b.time)}
                  </p>
                </div>
                <div className="flex-[0.8]">
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full ${style.bg} items-center`}
                  >
                    <span className={`text-xs font-medium ${style.color}`}>
                      {style.label}
                    </span>
                  </span>
                </div>
                <div className="flex flex-[0.5] justify-center">
                  {b.aiAssisted && (
                    <Sparkles size={14} className="text-brand-400" />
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
