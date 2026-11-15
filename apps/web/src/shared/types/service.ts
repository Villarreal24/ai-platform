export interface Service {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  durationMinutes: number;
  isActive: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
