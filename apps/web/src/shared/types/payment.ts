export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface Payment {
  id: string;
  bookingId: string;
  clientId: string;
  clientName: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  method: string;
  date: string;
}
