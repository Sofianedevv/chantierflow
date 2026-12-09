import { computeQuoteTotals, type ClientType, type QuoteTotals } from '@chantierflow/shared';
import type { Prisma } from '../../generated/prisma/client.js';

/** Tout ce qu'un devis ou une facture affiche ; figé tel quel dans Invoice.snapshot à l'émission. */
// `type` et non `interface` : assignable tel quel au champ Json de Prisma (signature d'index implicite).
export type CommercialDocumentSnapshot = {
  // Champs optionnels : absents des snapshots émis avant leur ajout.
  organization: {
    name: string;
    siret: string | null;
    address?: string | null;
    legalForm?: string | null;
    vatNumber?: string | null;
    vatExempt?: boolean;
    decennialInsurer?: string | null;
    decennialPolicyNumber?: string | null;
    decennialCoverageZone?: string | null;
  };
  client: { name: string; email: string | null; phone: string | null; address: string | null; siret?: string | null; type?: ClientType };
  title: string;
  items: { type: string; label: string; quantityMilli: number; unitPriceCents: number; vatRateBp: number; discountBp: number; totalHtCents: number }[];
  depositRateBp: number;
  // Littéraux plutôt que QuoteTotals / VatBreakdown (interfaces) pour la compatibilité Json.
  totals: { [K in Exclude<keyof QuoteTotals, 'lineTotalsHtCents' | 'vatBreakdown'>]: number } & {
    vatBreakdown: { vatRateBp: number; baseCents: number; vatCents: number }[];
  };
};

export const snapshotQuoteInclude = {
  organization: {
    select: {
      name: true, siret: true, address: true, legalForm: true, vatNumber: true, vatExempt: true,
      decennialInsurer: true, decennialPolicyNumber: true, decennialCoverageZone: true,
    },
  },
  client: { select: { name: true, email: true, phone: true, address: true, siret: true, type: true } },
  items: { orderBy: { position: 'asc' } },
} satisfies Prisma.QuoteInclude;

type QuoteForSnapshot = Prisma.QuoteGetPayload<{ include: typeof snapshotQuoteInclude }>;

export function buildSnapshot(quote: QuoteForSnapshot): CommercialDocumentSnapshot {
  const items = quote.items.map(({ type, label, quantityMilli, unitPriceCents, vatRateBp, discountBp, totalHtCents }) => ({
    type, label, quantityMilli, unitPriceCents, vatRateBp, discountBp, totalHtCents,
  }));
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { lineTotalsHtCents, ...totals } = computeQuoteTotals({
    items,
    globalDiscountBp: quote.globalDiscountBp,
    depositRateBp: quote.depositRateBp,
  });
  return { organization: quote.organization, client: quote.client, title: quote.title, items, depositRateBp: quote.depositRateBp, totals };
}
