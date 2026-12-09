import type { AuthUser, DepositMethod, QuoteItemType, QuoteStatus } from "@chantierflow/shared";

export type Client = { id: string; name: string; email?: string | null; phone?: string | null; address?: string | null };
export type QuoteItem = { type: QuoteItemType; label: string; quantityMilli: number; unitPriceCents: number; vatRateBp: number; discountBp: number; totalHtCents?: number };
export type Quote = {
  id: string;
  title: string;
  status: QuoteStatus;
  clientId: string;
  client: Pick<Client, "id" | "name">;
  validUntil: string | null;
  globalDiscountBp: number;
  depositRateBp: number;
  totalTtcCents: number;
  depositCents: number;
  depositPaidAt?: string | null;
  depositMethod?: DepositMethod | null;
  depositReference?: string | null;
  items?: QuoteItem[];
};
export type Invoice = {
  id: string;
  quoteId: string;
  reference: string;
  status: "UNPAID" | "PAID";
  totalTtcCents: number;
  amountDueCents: number;
  issuedAt: string;
  dueAt: string | null;
  quote: { title: string; client: Pick<Client, "id" | "name"> };
};
export type Photo = { id: string; type: "BEFORE" | "AFTER"; caption: string | null; takenAt: string; url: string };
export type Intervention = {
  id: string;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  notes: string | null;
  client: Client;
  /** Montants absents pour un COLLABORATOR (masqués par l'API). */
  quote: { id: string; title: string; totalTtcCents?: number; depositCents?: number; depositPaidAt?: string | null } | null;
  photos?: Photo[];
};
export type { AuthUser };
