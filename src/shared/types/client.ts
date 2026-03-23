export interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  bookingsCount: number;
  totalSpent: number;
  lastVisit: string | null;
  tags: string[];
}
