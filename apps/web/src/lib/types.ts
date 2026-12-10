import type { AuthUser, ClientType, DepositMethod, EInvoiceStatus, InvoiceKind, QuoteItemType, QuoteStatus } from "@chantierflow/shared";

export type Client = { id: string; name: string; type?: ClientType; siret?: string | null; eInvoiceAddress?: string | null; email?: string | null; phone?: string | null; address?: string | null };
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
  declinedAt?: string | null;
  declineReason?: string | null;
  items?: QuoteItem[];
};
export type Invoice = {
  id: string;
  quoteId: string;
  kind: InvoiceKind;
  /** Avoir : la facture qu'il annule. */
  creditedInvoiceId: string | null;
  reference: string;
  status: "UNPAID" | "PAID" | "CANCELLED";
  totalTtcCents: number;
  amountDueCents: number;
  issuedAt: string;
  dueAt: string | null;
  paidAt: string | null;
  paymentMethod: DepositMethod | null;
  paymentReference: string | null;
  reminderCount: number;
  lastReminderAt: string | null;
  eInvoiceStatus: EInvoiceStatus;
  eInvoiceFlowId: string | null;
  eInvoiceStatusReason: string | null;
  quote: { title: string; client: Pick<Client, "id" | "name"> };
};
export type Organization = {
  name: string;
  legalForm: string | null;
  siret: string | null;
  eInvoiceAddress: string | null;
  vatNumber: string | null;
  vatExempt: boolean;
  phone: string | null;
  email: string | null;
  address: string | null;
  decennialInsurer: string | null;
  decennialPolicyNumber: string | null;
  decennialCoverageZone: string | null;
  iban: string | null;
  bic: string | null;
  paymentTermDays: number;
  earlyPaymentDiscount: string | null;
  latePenaltyRate: string | null;
  recoveryFeeEuros: number;
  /** URL de lecture signée (1 h), null sans logo. */
  logoUrl: string | null;
};
export type CatalogItem = { id: string; type: QuoteItemType; label: string; unitPriceCents: number; vatRateBp: number };
export type ClientDetail = Required<Client> & { quotes: Quote[]; invoices: Invoice[] };
export type Photo = { id: string; type: "BEFORE" | "AFTER"; caption: string | null; takenAt: string; url: string };
export type Intervention = {
  id: string;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  /** Journal, du plus récent au plus ancien ; auteur null si le membre a été retiré. */
  notes: { id: string; content: string; createdAt: string; author: { name: string } | null }[];
  reception: { reserves: string | null; clientSignerName: string; artisanName: string; signedAt: string } | null;
  client: Client;
  /** Montants absents pour un COLLABORATOR (masqués par l'API). */
  quote: { id: string; title: string; totalTtcCents?: number; depositCents?: number; depositPaidAt?: string | null } | null;
  photos?: Photo[];
};
export type Invitation = { id: string; email: string; role: AuthUser["role"]; expiresAt: string };
export type { AuthUser };
