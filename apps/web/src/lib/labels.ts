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
