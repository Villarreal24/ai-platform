import { Users, Mail, Phone, Tag } from "lucide-react";
import { getClients } from "@/shared/services/data-service";
import { formatCurrency, formatDate } from "@/shared/utils/formatters";

const tagColors: Record<string, { bg: string; color: string }> = {
  vip: { bg: "bg-warning-500/15", color: "text-warning-400" },
  recurring: { bg: "bg-brand-500/15", color: "text-brand-400" },
  new: { bg: "bg-success-500/15", color: "text-success-400" },
};

export default async function ClientsPage() {
  const clients = await getClients();

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <p className="font-display text-2xl font-bold text-text-primary">
            Clients
          </p>
          <p className="text-sm text-text-secondary mt-1">
            Your client directory — {clients.length} total
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-500 text-white text-sm font-medium cursor-pointer hover:bg-brand-600 transition-all duration-150">
          <Users size={16} />
          <span>Add Client</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {clients.map((c) => (
          <div
            key={c.id}
            className="bg-surface-raised border border-surface-border rounded-2xl p-5 hover:border-brand-500/30 hover:-translate-y-px transition-all duration-200 cursor-pointer"
          >
            <div className="flex justify-between items-start mb-3">
              <div>
                <p className="text-base font-semibold text-text-primary">
                  {c.name}
                </p>
                <div className="flex items-center gap-1.5 mt-1">
                  <Mail size={12} className="text-text-muted" />
                  <p className="text-xs text-text-muted">{c.email}</p>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <Phone size={12} className="text-text-muted" />
                  <p className="text-xs text-text-muted">{c.phone}</p>
                </div>
              </div>
              <div className="flex items-center justify-center w-10 h-10 rounded-full bg-brand-600">
                <span className="text-sm font-semibold text-white">
                  {c.name
                    .split(" ")
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join("")}
                </span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-surface-border flex justify-between items-center">
              <div className="flex gap-3">
                <div>
                  <p className="text-xs text-text-muted">Bookings</p>
                  <p className="text-sm font-semibold text-text-primary">
                    {c.bookingsCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Spent</p>
                  <p className="text-sm font-semibold text-text-primary">
                    {formatCurrency(c.totalSpent)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Last Visit</p>
                  <p className="text-sm font-semibold text-text-primary">
                    {c.lastVisit ? formatDate(c.lastVisit) : "—"}
                  </p>
                </div>
              </div>
              <div className="flex gap-1.5">
                {c.tags.map((tag) => {
                  const tc = tagColors[tag] ?? {
                    bg: "bg-surface-overlay",
                    color: "text-text-muted",
                  };
                  return (
                    <div
                      key={tag}
                      className={`px-2 py-0.5 rounded-full ${tc.bg} flex items-center gap-1`}
                    >
                      <Tag size={10} className={tc.color} />
                      <span
                        className={`text-xs font-medium ${tc.color} capitalize`}
                      >
                        {tag}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
