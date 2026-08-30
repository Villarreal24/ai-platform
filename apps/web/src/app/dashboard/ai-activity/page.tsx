import {
  BotMessageSquare,
  CalendarCheck,
  Bell,
  UserCheck,
  CreditCard,
  Workflow,
  Webhook,
  MessageCircle,
} from "lucide-react";
import { RelativeTime } from "@/components/ui/relative-time";
import { getAIEvents } from "@/shared/services/data-service";
import type { AIEventType } from "@/shared/types";

const eventConfig: Record<AIEventType, { icon: React.ElementType; color: string; label: string }> = {
  "booking.created": { icon: CalendarCheck, color: "text-brand-400", label: "Booking Created" },
  "booking.confirmed": { icon: CalendarCheck, color: "text-success", label: "Booking Confirmed" },
  "booking.reminder": { icon: Bell, color: "text-warning", label: "Reminder Sent" },
  "client.followup": { icon: UserCheck, color: "text-brand-400", label: "Client Follow-up" },
  "payment.processed": { icon: CreditCard, color: "text-success", label: "Payment Processed" },
  "workflow.triggered": { icon: Workflow, color: "text-brand-400", label: "Workflow Triggered" },
  "webhook.received": { icon: Webhook, color: "text-text-secondary", label: "Webhook Received" },
  "agent.response": { icon: MessageCircle, color: "text-brand-400", label: "Agent Response" },
};

export default async function AIActivityPage() {
  const events = await getAIEvents();

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <p className="font-display text-2xl font-bold text-text-primary">
            AI Activity
          </p>
          <p className="text-sm text-text-secondary mt-1">
            Real-time feed of AI agent actions and workflow events
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/20">
          <span className="w-2 h-2 rounded-full bg-brand-400" />
          <span className="text-xs font-medium text-brand-400">Live</span>
        </div>
      </div>

      {/* Timeline */}
      <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
        <div className="flex flex-col gap-1">
          {events.length === 0 ? (
            <p className="text-text-muted text-sm text-center py-6">
              No se tiene ningún registro.
            </p>
          ) : (
            events.map((ev, i) => {
              const config = eventConfig[ev.type] ?? {
                icon: BotMessageSquare,
                color: "text-text-secondary",
                label: "Unknown AI event",
              };
              const Icon = config.icon;

              return (
                <div key={ev.id} className="flex gap-4 py-3 relative">
                  {/* Timeline line */}
                  {i < events.length - 1 && (
                    <div className="absolute left-[18px] top-[46px] bottom-[-12px] w-px bg-surface-border" />
                  )}

                  {/* Icon */}
                  <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-surface-overlay border border-surface-border shrink-0 z-[1]">
                    <Icon size={16} className={config.color} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="px-2 py-0.5 rounded-full bg-surface-overlay border border-surface-border">
                        <span className="text-xs text-text-muted">
                          {config.label}
                        </span>
                      </div>
                      <span className="text-xs text-text-muted">
                        <RelativeTime timestamp={ev.timestamp} />
                      </span>
                    </div>
                    <p className="text-sm text-text-primary">{ev.message}</p>
                    {ev.workflowId && (
                      <p className="text-xs text-text-muted mt-1 font-mono">
                        workflow: {ev.workflowId}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
