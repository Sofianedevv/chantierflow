import { z } from 'zod';

export const quoteStatusSchema = z.enum([
  'DRAFT',
  'SENT',
  'SIGNED',
  'DEPOSIT_PAID',
  'IN_PROGRESS',
  'INVOICED',
  'PAID',
  'DECLINED',
  'CANCELLED',
]);
export type QuoteStatus = z.infer<typeof quoteStatusSchema>;

// Un brouillon se supprime, il ne s'annule pas ; une fois facturé, on corrige par un avoir.
const transitions: Record<QuoteStatus, readonly QuoteStatus[]> = {
  DRAFT: ['SENT'],
  SENT: ['SIGNED', 'DECLINED', 'CANCELLED'],
  // INVOICED dès la signature : un petit chantier peut être facturé sans passer par « démarré ».
  SIGNED: ['DEPOSIT_PAID', 'IN_PROGRESS', 'INVOICED', 'CANCELLED'],
  DEPOSIT_PAID: ['IN_PROGRESS', 'INVOICED', 'CANCELLED'],
  IN_PROGRESS: ['INVOICED', 'CANCELLED'],
  INVOICED: ['PAID'],
  PAID: [],
  DECLINED: [],
  CANCELLED: [],
};

export class InvalidQuoteTransitionError extends Error {
  constructor(
    readonly from: QuoteStatus,
    readonly to: QuoteStatus,
    reason: string,
  ) {
    super(`Transition de devis interdite ${from} -> ${to} : ${reason}`);
    this.name = 'InvalidQuoteTransitionError';
  }
}

/**
 * Valide le passage `from` -> `to` et renvoie le nouveau statut.
 * Un devis avec acompte (depositCents > 0) doit passer par DEPOSIT_PAID (Stripe ou encaissement manuel)
 * avant IN_PROGRESS ou INVOICED ; un devis sans acompte ne peut pas y passer.
 */
export function transitionQuote(
  from: QuoteStatus,
  to: QuoteStatus,
  { depositCents }: { depositCents: number },
): QuoteStatus {
  if (!transitions[from].includes(to)) {
    throw new InvalidQuoteTransitionError(from, to, `autorisées depuis ${from} : ${transitions[from].join(', ') || 'aucune'}`);
  }
  if (from === 'SIGNED' && (to === 'IN_PROGRESS' || to === 'INVOICED') && depositCents > 0) {
    throw new InvalidQuoteTransitionError(from, to, "l'acompte doit être payé avant le démarrage du chantier ou la facturation");
  }
  if (to === 'DEPOSIT_PAID' && depositCents <= 0) {
    throw new InvalidQuoteTransitionError(from, to, "ce devis ne prévoit pas d'acompte");
  }
  return to;
}

export function canTransitionQuote(from: QuoteStatus, to: QuoteStatus, ctx: { depositCents: number }): boolean {
  try {
    transitionQuote(from, to, ctx);
    return true;
  } catch {
    return false;
  }
}
