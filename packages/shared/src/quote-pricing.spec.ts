import { describe, expect, it } from 'vitest';
import { computeQuoteTotals, mulDivRound, type QuoteItemInput } from './quote-pricing.js';

const item = (over: Partial<QuoteItemInput>): QuoteItemInput => ({
  type: 'LABOR',
  label: 'Ligne',
  quantityMilli: 1000,
  unitPriceCents: 10_000,
  vatRateBp: 2000,
  ...over,
});

describe('mulDivRound', () => {
  it('arrondit au demi supérieur', () => {
    expect(mulDivRound(1, 1, 2)).toBe(1); // 0,5 -> 1
    expect(mulDivRound(1, 1, 3)).toBe(0); // 0,33 -> 0
    expect(mulDivRound(2, 1, 3)).toBe(1); // 0,67 -> 1
  });

  it('reste exact là où les flottants se trompent', () => {
    // 0,1 + 0,2 en flottant ; 1,005 € × 100 donne 100,49999… en flottant
    expect(mulDivRound(1005, 100, 1000)).toBe(101);
    expect(mulDivRound(Number.MAX_SAFE_INTEGER, 1, 1)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('refuse un résultat hors des entiers sûrs', () => {
    expect(() => mulDivRound(Number.MAX_SAFE_INTEGER, 2, 1)).toThrow(RangeError);
  });
});

describe('computeQuoteTotals', () => {
  it('ligne unique à 20 %', () => {
    const t = computeQuoteTotals({ items: [item({})] });
    expect(t).toMatchObject({
      subtotalHtCents: 10_000,
      globalDiscountCents: 0,
      totalHtCents: 10_000,
      totalVatCents: 2000,
      totalTtcCents: 12_000,
      depositCents: 0,
      balanceCents: 12_000,
    });
  });

  it('TVA 5,5 % (rénovation énergétique) arrondie par taux, et 0 % (autoliquidation) sans TVA', () => {
    const t = computeQuoteTotals({
      items: [
        // 3 × 333,33 € = 999,99 € ; 5,5 % = 54,99945 € -> 55,00 €
        item({ type: 'MATERIAL', label: 'Isolant', quantityMilli: 3000, unitPriceCents: 33_333, vatRateBp: 550 }),
        item({ label: 'Pose en sous-traitance', unitPriceCents: 50_000, vatRateBp: 0 }),
      ],
      depositRateBp: 3000,
    });
    expect(t.vatBreakdown).toEqual([
      { vatRateBp: 0, baseCents: 50_000, vatCents: 0 },
      { vatRateBp: 550, baseCents: 99_999, vatCents: 5500 },
    ]);
    expect(t).toMatchObject({ totalHtCents: 149_999, totalVatCents: 5500, totalTtcCents: 155_499, depositCents: 46_650 });
  });

  it('5,5 % avec remise globale : la base réduite est arrondie avant la TVA', () => {
    const t = computeQuoteTotals({ items: [item({ unitPriceCents: 10_001, vatRateBp: 550 })], globalDiscountBp: 500 });
    // 100,01 € - 5 % (5,0005 -> 5,00) = 95,01 € ; TVA 5,5 % = 5,22555 -> 5,23 €
    expect(t.vatBreakdown).toEqual([{ vatRateBp: 550, baseCents: 9501, vatCents: 523 }]);
    expect(t.totalTtcCents).toBe(10_024);
  });

  it('multi-TVA 10 % / 20 % avec ventilation triée par taux', () => {
    const t = computeQuoteTotals({
      items: [
        item({ vatRateBp: 2000, unitPriceCents: 15_000 }),
        item({ vatRateBp: 1000, unitPriceCents: 40_000, type: 'MATERIAL' }),
        item({ vatRateBp: 1000, unitPriceCents: 5_000 }),
      ],
    });
    expect(t.vatBreakdown).toEqual([
      { vatRateBp: 1000, baseCents: 45_000, vatCents: 4500 },
      { vatRateBp: 2000, baseCents: 15_000, vatCents: 3000 },
    ]);
    expect(t.totalHtCents).toBe(60_000);
    expect(t.totalVatCents).toBe(7500);
    expect(t.totalTtcCents).toBe(67_500);
  });

  it('quantité décimale et arrondi du HT ligne', () => {
    // 2,5 m² × 33,33 € = 83,325 € -> 83,33 €
    const t = computeQuoteTotals({ items: [item({ quantityMilli: 2500, unitPriceCents: 3333 })] });
    expect(t.lineTotalsHtCents).toEqual([8333]);
    // TVA 20 % de 83,33 = 16,666 -> 16,67
    expect(t.totalVatCents).toBe(1667);
    expect(t.totalTtcCents).toBe(10_000);
  });

  it('remise ligne appliquée avant la TVA', () => {
    const t = computeQuoteTotals({ items: [item({ unitPriceCents: 9999, discountBp: 1500 })] });
    // 99,99 - 15 % (14,9985 -> 15,00) = 84,99
    expect(t.lineTotalsHtCents).toEqual([8499]);
    expect(t.totalVatCents).toBe(1700); // 16,998 -> 17,00
  });

  it('remise globale répartie sur chaque taux de TVA', () => {
    const t = computeQuoteTotals({
      items: [item({ vatRateBp: 1000, unitPriceCents: 10_001 }), item({ vatRateBp: 2000, unitPriceCents: 20_001 })],
      globalDiscountBp: 500,
    });
    // 5 % de 100,01 = 5,0005 -> 5,00 ; 5 % de 200,01 = 10,0005 -> 10,00
    expect(t.vatBreakdown).toEqual([
      { vatRateBp: 1000, baseCents: 9501, vatCents: 950 },
      { vatRateBp: 2000, baseCents: 19_001, vatCents: 3800 },
    ]);
    expect(t.subtotalHtCents).toBe(30_002);
    expect(t.globalDiscountCents).toBe(1500);
    expect(t.totalHtCents).toBe(28_502);
    expect(t.totalTtcCents).toBe(28_502 + 950 + 3800);
  });

  it('cumule remise ligne et remise globale', () => {
    const t = computeQuoteTotals({ items: [item({ discountBp: 1000 })], globalDiscountBp: 1000 });
    expect(t.lineTotalsHtCents).toEqual([9000]);
    expect(t.totalHtCents).toBe(8100);
    expect(t.totalTtcCents).toBe(9720);
  });

  it('acompte 30 % et solde, la somme retombe sur le TTC', () => {
    const t = computeQuoteTotals({ items: [item({ unitPriceCents: 12_345 })], depositRateBp: 3000 });
    // TTC = 123,45 + 24,69 = 148,14 ; 30 % = 44,442 -> 44,44
    expect(t.totalTtcCents).toBe(14_814);
    expect(t.depositCents).toBe(4444);
    expect(t.balanceCents).toBe(10_370);
    expect(t.depositCents + t.balanceCents).toBe(t.totalTtcCents);
  });

  it('remise 100 % donne un devis à zéro', () => {
    const t = computeQuoteTotals({ items: [item({})], globalDiscountBp: 10_000, depositRateBp: 3000 });
    expect(t.totalTtcCents).toBe(0);
    expect(t.depositCents).toBe(0);
  });

  it('cas complet : chantier salle de bain', () => {
    const t = computeQuoteTotals({
      items: [
        item({ label: 'Dépose ancienne baignoire', unitPriceCents: 18_000, vatRateBp: 1000 }),
        item({ type: 'MATERIAL', label: 'Receveur 90x120', unitPriceCents: 32_990, vatRateBp: 1000 }),
        item({ type: 'MATERIAL', label: 'Carrelage mural', quantityMilli: 12_750, unitPriceCents: 3_890, vatRateBp: 1000, discountBp: 1000 }),
        item({ label: 'Pose carrelage', quantityMilli: 12_750, unitPriceCents: 4_500, vatRateBp: 1000 }),
        item({ type: 'MATERIAL', label: 'Sèche-serviettes', unitPriceCents: 24_900, vatRateBp: 2000 }),
      ],
      globalDiscountBp: 300,
      depositRateBp: 3000,
    });
    // carrelage : 12,75 × 38,90 = 495,975 -> 495,98 ; -10 % (49,598 -> 49,60) = 446,38
    // pose : 12,75 × 45,00 = 573,75
    expect(t.lineTotalsHtCents).toEqual([18_000, 32_990, 44_638, 57_375, 24_900]);
    // base 10 % : 153 003, remise 3 % = 4590,09 -> 4590 ; base 20 % : 24 900, remise 747
    expect(t.vatBreakdown).toEqual([
      { vatRateBp: 1000, baseCents: 148_413, vatCents: 14_841 },
      { vatRateBp: 2000, baseCents: 24_153, vatCents: 4831 },
    ]);
    expect(t.totalHtCents).toBe(172_566);
    expect(t.totalTtcCents).toBe(192_238);
    expect(t.depositCents).toBe(57_671);
    expect(t.balanceCents).toBe(134_567);
  });

  it.each([
    ['aucune ligne', { items: [] }],
    ['quantité nulle', { items: [item({ quantityMilli: 0 })] }],
    ['prix décimal', { items: [item({ unitPriceCents: 10.5 })] }],
    ['prix négatif', { items: [item({ unitPriceCents: -1 })] }],
    ['TVA > 100 %', { items: [item({ vatRateBp: 10_001 })] }],
    ['TVA hors barème (7 %)', { items: [item({ vatRateBp: 700 })] }],
    ['remise > 100 %', { items: [item({})], globalDiscountBp: 10_001 }],
    ['libellé vide', { items: [item({ label: '  ' })] }],
  ])('refuse une entrée invalide : %s', (_, input) => {
    expect(() => computeQuoteTotals(input)).toThrow();
  });
});
