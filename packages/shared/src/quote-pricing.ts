import { z } from 'zod';

/** Points de base : 10000 = 100 %, 2000 = 20 %, 1000 = 10 %. */
const basisPointsSchema = z.int().min(0).max(10_000);
const centsSchema = z.int().min(0).max(Number.MAX_SAFE_INTEGER);

/** Taux de TVA du bâtiment : 20 % normal, 10 % rénovation, 5,5 % rénovation énergétique, 0 % autoliquidation / franchise en base. */
export const VAT_RATES_BP = [2000, 1000, 550, 0] as const;
// refine plutôt que z.literal([...]) : le type reste number, comme les taux relus en base.
const vatRateBpSchema = z.int().refine((v) => (VAT_RATES_BP as readonly number[]).includes(v), {
  error: 'Taux de TVA non pris en charge (20 %, 10 %, 5,5 % ou 0 %)',
});

export const quoteItemTypeSchema = z.enum(['LABOR', 'MATERIAL']);
export type QuoteItemType = z.infer<typeof quoteItemTypeSchema>;

export const quoteItemInputSchema = z.object({
  type: quoteItemTypeSchema,
  label: z.string().trim().min(1).max(500),
  /** Quantité en millièmes (2500 = 2,5 m²) pour rester en entiers. */
  quantityMilli: z.int().min(1).max(1_000_000_000),
  unitPriceCents: centsSchema,
  vatRateBp: vatRateBpSchema,
  discountBp: basisPointsSchema.default(0),
});
export type QuoteItemInput = z.input<typeof quoteItemInputSchema>;

export const quotePricingInputSchema = z.object({
  items: z.array(quoteItemInputSchema).min(1),
  globalDiscountBp: basisPointsSchema.default(0),
  depositRateBp: basisPointsSchema.default(0),
});
export type QuotePricingInput = z.input<typeof quotePricingInputSchema>;

export interface VatBreakdown {
  vatRateBp: number;
  /** Base HT après remises (ligne puis globale). */
  baseCents: number;
  vatCents: number;
}

export interface QuoteTotals {
  /** HT net de chaque ligne (après remise ligne, avant remise globale), dans l'ordre d'entrée. */
  lineTotalsHtCents: number[];
  subtotalHtCents: number;
  globalDiscountCents: number;
  totalHtCents: number;
  vatBreakdown: VatBreakdown[];
  totalVatCents: number;
  totalTtcCents: number;
  depositCents: number;
  balanceCents: number;
}

/** round(a * b / d), arrondi au demi supérieur, calculé en BigInt : exact pour des entiers positifs. */
export function mulDivRound(a: number, b: number, d: number): number {
  const result = (BigInt(a) * BigInt(b) * 2n + BigInt(d)) / (2n * BigInt(d));
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Montant hors limites');
  return Number(result);
}

const applyRate = (cents: number, bp: number) => mulDivRound(cents, bp, 10_000);

/**
 * Calcule les totaux d'un devis en centimes entiers.
 * Ordre : HT ligne = arrondi(qté × PU) - remise ligne ; remise globale répartie par taux de TVA
 * (la base de chaque taux est réduite, comme l'exige une facture multi-taux) ;
 * TVA arrondie par taux ; acompte = arrondi(TTC × taux).
 */
export function computeQuoteTotals(input: QuotePricingInput): QuoteTotals {
  const { items, globalDiscountBp, depositRateBp } = quotePricingInputSchema.parse(input);

  const lineTotalsHtCents = items.map((item) => {
    const gross = mulDivRound(item.quantityMilli, item.unitPriceCents, 1000);
    return gross - applyRate(gross, item.discountBp);
  });

  const baseByRate = new Map<number, number>();
  items.forEach((item, i) => {
    baseByRate.set(item.vatRateBp, (baseByRate.get(item.vatRateBp) ?? 0) + lineTotalsHtCents[i]!);
  });

  let globalDiscountCents = 0;
  const vatBreakdown = [...baseByRate]
    .sort(([a], [b]) => a - b)
    .map(([vatRateBp, grossBase]) => {
      const discount = applyRate(grossBase, globalDiscountBp);
      globalDiscountCents += discount;
      const baseCents = grossBase - discount;
      return { vatRateBp, baseCents, vatCents: applyRate(baseCents, vatRateBp) };
    });

  const subtotalHtCents = lineTotalsHtCents.reduce((sum, c) => sum + c, 0);
  const totalHtCents = subtotalHtCents - globalDiscountCents;
  const totalVatCents = vatBreakdown.reduce((sum, v) => sum + v.vatCents, 0);
  const totalTtcCents = totalHtCents + totalVatCents;
  const depositCents = applyRate(totalTtcCents, depositRateBp);

  return {
    lineTotalsHtCents,
    subtotalHtCents,
    globalDiscountCents,
    totalHtCents,
    vatBreakdown,
    totalVatCents,
    totalTtcCents,
    depositCents,
    balanceCents: totalTtcCents - depositCents,
  };
}
