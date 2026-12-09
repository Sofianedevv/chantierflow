import type { ClientType, DepositMethod, InterventionStatus, QuoteStatus } from "@chantierflow/shared";
import type { Invoice } from "@/lib/types";

export const quoteStatusLabels: Record<QuoteStatus, string> = {
  DRAFT: "Brouillon",
  SENT: "Envoyé",
  SIGNED: "Signé",
  DEPOSIT_PAID: "Acompte payé",
  IN_PROGRESS: "En cours",
  INVOICED: "Facturé",
  PAID: "Payé",
  DECLINED: "Refusé",
  CANCELLED: "Annulé",
};
export const interventionStatusLabels: Record<InterventionStatus, string> = { SCHEDULED: "Prévu", IN_PROGRESS: "En cours", DONE: "Terminé" };

/** Une couleur par étape du cycle de vie, de la rédaction à l'encaissement. */
export type Tone = "slate" | "sky" | "violet" | "indigo" | "amber" | "teal" | "emerald" | "red";
export const quoteStatusTones: Record<QuoteStatus, Tone> = {
  DRAFT: "slate",
  SENT: "sky",
  SIGNED: "violet",
  DEPOSIT_PAID: "indigo",
  IN_PROGRESS: "amber",
  INVOICED: "teal",
  PAID: "emerald",
  DECLINED: "red",
  CANCELLED: "slate",
};
export const interventionStatusTones: Record<InterventionStatus, Tone> = { SCHEDULED: "slate", IN_PROGRESS: "amber", DONE: "emerald" };
export const depositMethodLabels: Record<DepositMethod, string> = { STRIPE: "Paiement en ligne", TRANSFER: "Virement", CHECK: "Chèque", CASH: "Espèces" };
export const invoiceStatusLabels: Record<Invoice["status"], string> = { UNPAID: "À encaisser", PAID: "Payée", CANCELLED: "Annulée (avoir)" };
export const invoiceStatusTones: Record<Invoice["status"], Tone> = { UNPAID: "amber", PAID: "emerald", CANCELLED: "slate" };
/** Dépôt sur la Plateforme Agréée : B2B seulement, une facture à un particulier reste hors dépôt. */
export const eInvoiceStatusLabels: Record<Invoice["eInvoiceStatus"], string> = {
  NOT_APPLICABLE: "B2C · hors dépôt PA",
  READY: "B2B · à transmettre",
  SUBMITTED: "B2B · transmise à la PA",
  ACCEPTED: "B2B · déposée sur la PA",
  APPROVED: "B2B · approuvée par le client",
  DISPUTED: "B2B · en litige",
  REFUSED: "B2B · refusée par le client",
  ERROR: "B2B · erreur de transmission",
};
export const clientTypeLabels: Record<ClientType, string> = { INDIVIDUAL: "Particulier", COMPANY: "Professionnel" };

/** Facture à encaisser dont l'échéance (jour inclus) est passée. */
export const isOverdue = (i: Invoice) => i.kind === "INVOICE" && i.status === "UNPAID" && !!i.dueAt && new Date(i.dueAt).getTime() + 86_400_000 <= Date.now();

/** Badge d'une facture : « Avoir » pour un avoir, « En retard » prioritaire sur « À encaisser ». */
export const invoiceBadge = (i: Invoice): { tone: Tone; label: string } =>
  i.kind === "CREDIT_NOTE" ? { tone: "violet", label: "Avoir" }
  : isOverdue(i) ? { tone: "red", label: "En retard" }
  : { tone: invoiceStatusTones[i.status], label: invoiceStatusLabels[i.status] };
