export interface WorkspaceSettings {
  id: string;
  slug: string | null;
  name: string;
  plan: string;
  role: string;
  isActive: boolean;
  timezone: string;
  currency: string;
  locale: string;
  aiInteractionsUsed: number;
  aiInteractionsLimit: number;
  suspendedReason: string | null;
}
