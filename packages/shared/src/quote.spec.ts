import { describe, expect, it } from 'vitest';
import { changeQuoteStatusSchema, createQuoteSchema, formatInvoiceNumber, updateQuoteSchema } from './quote.js';

const item = { type: 'LABOR', label: 'Pose', quantityMilli: 1000, unitPriceCents: 10_000, vatRateBp: 1000 } as const;
const clientId = '0b8f3c1e-2d4a-4f6b-9c8d-7e6f5a4b3c2d';

describe('schémas devis', () => {
  it('applique les défauts à la création (acompte 30 %, sans remise)', () => {
    expect(createQuoteSchema.parse({ clientId, title: 'T', items: [item] })).toMatchObject({ globalDiscountBp: 0, depositRateBp: 3000 });
  });

  it("n'injecte aucun défaut en mise à jour partielle", () => {
    expect(updateQuoteSchema.parse({ title: 'Nouveau' })).toEqual({ title: 'Nouveau' });
    expect(updateQuoteSchema.safeParse({}).success).toBe(false);
  });

  it('refuse les montants fournis par le client et INVOICED via le changement de statut', () => {
    expect(createQuoteSchema.parse({ clientId, title: 'T', items: [item], totalTtcCents: 1 })).not.toHaveProperty('totalTtcCents');
    expect(changeQuoteStatusSchema.safeParse({ status: 'INVOICED' }).success).toBe(false);
  });

  it('formate le numéro de facture', () => {
    expect(formatInvoiceNumber(1, new Date('2026-03-01'))).toBe('FAC-2026-0001');
    expect(formatInvoiceNumber(12345, new Date('2027-01-15'))).toBe('FAC-2027-12345');
  });
});
