import {
  Users,
  CalendarCheck,
  BookOpen,
  BotMessageSquare,
  TrendingUp,
  Clock,
  Sparkles,
} from "lucide-react";
import {
  getDashboardStats,
  getRecentBookings,
  getRecentAIEvents,
} from "@/shared/services/data-service";
import { RelativeTime } from "@/components/ui/relative-time";
import { formatDate, formatTime } from "@/shared/utils/formatters";

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
}) {
  return (
    <div className="bg-surface-raised border border-surface-border rounded-2xl p-5 transition-all duration-200 hover:border-surface-borderSubtle hover:-translate-y-px">
      <div className="flex justify-between items-start mb-3">
        <p className="text-sm text-text-secondary">{label}</p>
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-brand-400/10">
          <Icon size={18} className="text-brand-400" />
        </div>
      </div>
      <p className="font-display text-2xl font-bold text-text-primary">{value}</p>
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    confirmed: "bg-success",
    pending: "bg-warning",
    completed: "bg-brand-400",
    cancelled: "bg-error",
  };
  return (
    <span
      className={`w-2 h-2 rounded-full ${colorMap[status] ?? "bg-text-muted"}`}
    />
  );
}

export default async function DashboardPage() {
  const [stats, recentBookings, recentAI] = await Promise.all([
    getDashboardStats(),
    getRecentBookings(5),
    getRecentAIEvents(5),
  ]);

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <p className="font-display text-2xl font-bold text-text-primary">
          Dashboard
        </p>
        <p className="text-sm text-text-secondary mt-1">
          Overview of your AI-powered business operations
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Total Clients"
          value={stats.totalClients}
          icon={Users}
        />
        <StatCard
          label="Upcoming Bookings"
          value={stats.upcomingBookings}
          icon={CalendarCheck}
        />
        <StatCard
          label="Total Bookings"
          value={stats.totalBookings}
          icon={BookOpen}
        />
        <StatCard
          label="Completion Rate"
          value={`${stats.completionRate}%`}
          icon={TrendingUp}
        />
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-2 gap-6">
        {/* Recent Bookings */}
        <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Clock size={16} className="text-text-secondary" />
            <span className="font-semibold text-text-primary">
              Recent Bookings
            </span>
          </div>
          <div className="flex flex-col gap-3">
            {recentBookings.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-surface-overlay border border-surface-border"
              >
                <div className="flex items-center gap-3">
                  <StatusDot status={b.status} />
                  <div>
                    <p className="text-sm font-medium text-text-primary">
                      {b.clientName}
                    </p>
                    <p className="text-xs text-text-muted">{b.service}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-text-secondary">
                    {formatDate(b.date)}
                  </p>
                  <p className="text-xs text-text-muted">
                    {formatTime(b.time)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* AI Activity Feed */}
        <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles size={16} className="text-brand-400" />
            <span className="font-semibold text-text-primary">AI Activity</span>
          </div>
          <div className="flex flex-col gap-3">
            {recentAI.map((ev) => (
              <div
                key={ev.id}
                className="flex gap-3 py-2.5 px-3 rounded-lg bg-surface-overlay border border-surface-border"
              >
                <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-brand-500/10 shrink-0 mt-0.5">
                  <BotMessageSquare size={14} className="text-brand-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-text-primary line-clamp-2">
                    {ev.message}
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">
                    <RelativeTime timestamp={ev.timestamp} />
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
