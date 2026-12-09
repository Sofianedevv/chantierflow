import type { InterventionStatus, QuoteStatus } from "@chantierflow/shared";

export const quoteStatusLabels: Record<QuoteStatus, string> = {
  DRAFT: "Brouillon",
  SENT: "Envoyé",
  SIGNED: "Signé",
  DEPOSIT_PAID: "Acompte payé",
  IN_PROGRESS: "En chantier",
  INVOICED: "Facturé",
  PAID: "Payé",
};
export const interventionStatusLabels: Record<InterventionStatus, string> = { SCHEDULED: "Prévu", IN_PROGRESS: "En cours", DONE: "Terminé" };

/** Couleur du point de statut : à faire, en cours, soldé. */
export type Tone = "neutral" | "active" | "done";
export const quoteStatusTones: Record<QuoteStatus, Tone> = {
  DRAFT: "neutral",
  SENT: "active",
  SIGNED: "active",
  DEPOSIT_PAID: "active",
  IN_PROGRESS: "active",
  INVOICED: "done",
  PAID: "done",
};
export const interventionStatusTones: Record<InterventionStatus, Tone> = { SCHEDULED: "neutral", IN_PROGRESS: "active", DONE: "done" };
