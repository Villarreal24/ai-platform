export type AIEventType =
  | "booking.created"
  | "booking.confirmed"
  | "booking.reminder"
  | "client.followup"
  | "payment.processed"
  | "workflow.triggered"
  | "webhook.received"
  | "agent.response";

export interface AIEvent {
  id: string;
  type: AIEventType;
  message: string;
  timestamp: string;
  workflowId?: string;
  metadata?: Record<string, unknown>;
}
