export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";

export interface Booking {
  id: string;
  clientId: string;
  clientName: string;
  serviceId?: string | null;
  service: string;
  servicePriceSnapshot?: number | null;
  serviceCurrencySnapshot?: string | null;
  serviceDurationMinutesSnapshot?: number | null;
  date: string;
  time: string;
  status: BookingStatus;
  notes?: string;
  createdAt: string;
  aiAssisted: boolean;
}
