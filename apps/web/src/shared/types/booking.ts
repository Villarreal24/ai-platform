export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";

export interface Booking {
  id: string;
  clientId: string;
  clientName: string;
  service: string;
  date: string;
  time: string;
  status: BookingStatus;
  notes?: string;
  createdAt: string;
  aiAssisted: boolean;
}
