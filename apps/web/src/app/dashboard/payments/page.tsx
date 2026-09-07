import { DollarSign, TrendingUp, Clock } from "lucide-react";
import { getPayments, getTotalRevenue, getPendingRevenue } from "@/shared/services/data-service";
import { formatCurrency, formatDate } from "@/shared/utils/formatters";

const statusStyles: Record<string, { bg: string; color: string; label: string }> = {
  paid: { bg: "bg-success-500/15", color: "text-success-400", label: "Paid" },
  pending: { bg: "bg-warning-500/15", color: "text-warning-400", label: "Pending" },
  failed: { bg: "bg-error-500/15", color: "text-error-400", label: "Failed" },
  refunded: { bg: "bg-neutral-500/15", color: "text-neutral-400", label: "Refunded" },
};

export default async function PaymentsPage() {
  const [payments, totalRevenue, pendingRevenue] = await Promise.all([
    getPayments(),
    getTotalRevenue(),
    getPendingRevenue(),
  ]);

  return (
    <div>
      <div className="mb-6">
        <p className="font-display text-2xl font-bold text-text-primary">
          Payments
        </p>
        <p className="text-sm text-text-secondary mt-1">
          Transaction history and revenue tracking
        </p>
      </div>

      {/* Summary cards */}
      <div className="flex gap-4 mb-6">
        <div className="flex-1 bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp size={16} className="text-success" />
            <p className="text-sm text-text-secondary">Total Revenue</p>
          </div>
          <p className="font-display text-2xl font-bold text-text-primary">
            {formatCurrency(totalRevenue)}
          </p>
        </div>
        <div className="flex-1 bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <Clock size={16} className="text-warning" />
            <p className="text-sm text-text-secondary">Pending</p>
          </div>
          <p className="font-display text-2xl font-bold text-text-primary">
            {formatCurrency(pendingRevenue)}
          </p>
        </div>
        <div className="flex-1 bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <DollarSign size={16} className="text-brand-400" />
            <p className="text-sm text-text-secondary">Transactions</p>
          </div>
          <p className="font-display text-2xl font-bold text-text-primary">
            {payments.length}
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface-raised border border-surface-border rounded-2xl overflow-hidden">
        <div className="flex px-5 py-3 bg-surface-overlay border-b border-surface-border gap-4">
          <span className="flex-[0.6] text-xs font-semibold text-text-muted uppercase tracking-wider">
            ID
          </span>
          <span className="flex-[1.2] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Client
          </span>
          <span className="flex-[0.8] text-xs font-semibold text-text-muted uppercase tracking-wider text-right">
            Amount
          </span>
          <span className="flex-[0.6] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Method
          </span>
          <span className="flex-[0.6] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Date
          </span>
          <span className="flex-[0.6] text-xs font-semibold text-text-muted uppercase tracking-wider">
            Status
          </span>
        </div>

        {payments.map((p) => {
          const style = statusStyles[p.status];
          return (
            <div
              key={p.id}
              className="flex px-5 py-3.5 items-center gap-4 border-b border-surface-border hover:bg-surface-overlay transition-colors duration-100"
            >
              <p className="flex-[0.6] text-xs text-text-muted font-mono">
                {p.id}
              </p>
              <p className="flex-[1.2] text-sm text-text-primary font-medium">
                {p.clientName}
              </p>
              <p className="flex-[0.8] text-sm text-text-primary font-semibold text-right">
                {formatCurrency(p.amount)}
              </p>
              <p className="flex-[0.6] text-sm text-text-secondary">
                {p.method}
              </p>
              <p className="flex-[0.6] text-sm text-text-secondary">
                {formatDate(p.date)}
              </p>
              <div className="flex-[0.6]">
                <span
                  className={`inline-flex px-2.5 py-0.5 rounded-full ${style.bg}`}
                >
                  <span className={`text-xs font-medium ${style.color}`}>
                    {style.label}
                  </span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
