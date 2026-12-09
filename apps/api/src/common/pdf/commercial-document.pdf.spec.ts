import { describe, expect, it } from 'vitest';
import type { CommercialDocumentSnapshot } from './commercial-document.js';
import { eur, renderCommercialPdf } from './commercial-document.pdf.js';

const snapshot: CommercialDocumentSnapshot = {
  organization: { name: 'Durand Plomberie', siret: '84512345600017' },
  client: { name: 'Mme Martin', email: null, phone: '06 00 00 00 00', address: '3 rue des Lilas, Lyon' },
  title: 'Rénovation salle de bain',
  items: [
    { type: 'LABOR', label: 'Pose', quantityMilli: 8000, unitPriceCents: 4500, vatRateBp: 1000, discountBp: 0, totalHtCents: 36_000 },
    { type: 'MATERIAL', label: 'Receveur', quantityMilli: 1000, unitPriceCents: 30_000, vatRateBp: 2000, discountBp: 500, totalHtCents: 28_500 },
  ],
  depositRateBp: 3000,
  totals: {
    subtotalHtCents: 64_500, globalDiscountCents: 0, totalHtCents: 64_500, totalVatCents: 9300, totalTtcCents: 73_800,
    depositCents: 22_140, balanceCents: 51_660,
    vatBreakdown: [{ vatRateBp: 1000, baseCents: 36_000, vatCents: 3600 }, { vatRateBp: 2000, baseCents: 28_500, vatCents: 5700 }],
  },
};

describe('renderCommercialPdf', () => {
  it('produit un PDF complet', async () => {
    const pdf = await renderCommercialPdf(snapshot, { kind: 'Facture', reference: 'FAC-2026-0001', date: new Date('2026-12-09'), status: 'À payer', paymentLines: ['Net à payer : 516,60 €.'] });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-6).toString()).toContain('%%EOF');
    expect(pdf.length).toBeGreaterThan(1500);
  });

  it('formate les euros sans espace hors WinAnsi (police standard)', () => {
    expect(eur(123_456_78)).toBe('123 456,78 €');
  });
});
