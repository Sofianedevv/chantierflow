import { computeQuoteTotals, type ClientType, type QuoteTotals } from '@chantierflow/shared';
import type { Prisma } from '../../generated/prisma/client.js';

/** Tout ce qu'un devis ou une facture affiche ; figé tel quel dans Invoice.snapshot à l'émission. */
// `type` et non `interface` : assignable tel quel au champ Json de Prisma (signature d'index implicite).
export type CommercialDocumentSnapshot = {
  // Champs optionnels : absents des snapshots émis avant leur ajout.
  organization: {
    name: string;
    siret: string | null;
    eInvoiceAddress?: string | null;
    address?: string | null;
    legalForm?: string | null;
    vatNumber?: string | null;
    vatExempt?: boolean;
    decennialInsurer?: string | null;
    decennialPolicyNumber?: string | null;
    decennialCoverageZone?: string | null;
    iban?: string | null;
    bic?: string | null;
    paymentTermDays?: number;
    earlyPaymentDiscount?: string | null;
    latePenaltyRate?: string | null;
    recoveryFeeEuros?: number;
    logoKey?: string | null;
  };
  client: { name: string; email: string | null; phone: string | null; address: string | null; siret?: string | null; eInvoiceAddress?: string | null; type?: ClientType };
  title: string;
  items: { type: string; label: string; quantityMilli: number; unitPriceCents: number; vatRateBp: number; discountBp: number; totalHtCents: number }[];
  depositRateBp: number;
  // Littéraux plutôt que QuoteTotals / VatBreakdown (interfaces) pour la compatibilité Json.
  totals: { [K in Exclude<keyof QuoteTotals, 'lineTotalsHtCents' | 'vatBreakdown'>]: number } & {
    vatBreakdown: { vatRateBp: number; baseCents: number; vatCents: number }[];
  };
};

/**
 * Conditions de règlement obligatoires d'une facture, avec leur code de note (UNTDID 4451) repris dans le XML Factur-X (BR-FR-05) :
 * AAB escompte, PMD pénalités de retard, PMT indemnité de recouvrement (professionnels seulement).
 */
export function paymentTerms(s: CommercialDocumentSnapshot): { code: 'AAB' | 'PMD' | 'PMT'; text: string }[] {
  // Snapshots antérieurs sans type : le SIRET n'est conservé que pour un professionnel.
  const professional = (s.client.type ?? (s.client.siret ? 'COMPANY' : 'INDIVIDUAL')) === 'COMPANY';
  // Conditions saisies dans les paramètres de l'entreprise, sinon les mentions légales par défaut.
  const { earlyPaymentDiscount: discount, latePenaltyRate: rate, recoveryFeeEuros = 40 } = s.organization;
  const sentence = (t: string) => t.replace(/\.$/, '');
  return [
    { code: 'AAB', text: discount ? `Escompte pour règlement anticipé : ${sentence(discount)}.` : 'Pas d’escompte pour règlement anticipé.' },
    {
      code: 'PMD',
      text:
        'En cas de retard de paiement, des pénalités sont exigibles dès le jour suivant la date d’échéance, ' +
        (rate
          ? `au taux de ${sentence(rate)}.`
          : professional
            ? 'au taux d’intérêt appliqué par la BCE à son opération de refinancement la plus récente majoré de 10 points.'
            : 'au taux de l’intérêt légal en vigueur.'),
    },
    ...(professional
      ? [{ code: 'PMT' as const, text: `Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : ${recoveryFeeEuros} € (art. L441-10 du Code de commerce).` }]
      : []),
  ];
}

export const snapshotQuoteInclude = {
  organization: {
    select: {
      name: true, siret: true, eInvoiceAddress: true, address: true, legalForm: true, vatNumber: true, vatExempt: true,
      decennialInsurer: true, decennialPolicyNumber: true, decennialCoverageZone: true,
      iban: true, bic: true, paymentTermDays: true, earlyPaymentDiscount: true, latePenaltyRate: true, recoveryFeeEuros: true, logoKey: true,
    },
  },
  client: { select: { name: true, email: true, phone: true, address: true, siret: true, eInvoiceAddress: true, type: true } },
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
