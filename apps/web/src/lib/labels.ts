import type { DepositMethod, InterventionStatus, QuoteStatus } from "@chantierflow/shared";
import type { Invoice } from "@/lib/types";

export const quoteStatusLabels: Record<QuoteStatus, string> = {
  DRAFT: "Brouillon",
  SENT: "Envoyé",
  SIGNED: "Signé",
  DEPOSIT_PAID: "Acompte payé",
  IN_PROGRESS: "En cours",
  INVOICED: "Facturé",
  PAID: "Payé",
};
export const interventionStatusLabels: Record<InterventionStatus, string> = { SCHEDULED: "Prévu", IN_PROGRESS: "En cours", DONE: "Terminé" };

/** Une couleur par étape du cycle de vie, de la rédaction à l'encaissement. */
export type Tone = "slate" | "sky" | "violet" | "indigo" | "amber" | "teal" | "emerald";
export const quoteStatusTones: Record<QuoteStatus, Tone> = {
  DRAFT: "slate",
  SENT: "sky",
  SIGNED: "violet",
  DEPOSIT_PAID: "indigo",
  IN_PROGRESS: "amber",
  INVOICED: "teal",
  PAID: "emerald",
};
export const interventionStatusTones: Record<InterventionStatus, Tone> = { SCHEDULED: "slate", IN_PROGRESS: "amber", DONE: "emerald" };
export const depositMethodLabels: Record<DepositMethod, string> = { STRIPE: "Paiement en ligne", TRANSFER: "Virement", CHECK: "Chèque", CASH: "Espèces" };
export const invoiceStatusLabels: Record<Invoice["status"], string> = { UNPAID: "À encaisser", PAID: "Payée" };
export const invoiceStatusTones: Record<Invoice["status"], Tone> = { UNPAID: "amber", PAID: "emerald" };
