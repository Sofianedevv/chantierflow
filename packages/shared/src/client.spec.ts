import { describe, expect, it } from 'vitest';
import { clientInputSchema } from './client.js';

describe('clientInputSchema', () => {
  it('exige un SIRET de 14 chiffres pour un professionnel, espaces tolérés', () => {
    expect(clientInputSchema.safeParse({ type: 'COMPANY', name: 'SCI' }).success).toBe(false);
    expect(clientInputSchema.safeParse({ type: 'COMPANY', name: 'SCI', siret: '123' }).success).toBe(false);
    expect(clientInputSchema.parse({ type: 'COMPANY', name: 'SCI', siret: '845 123 456 00017' })).toMatchObject({ siret: '84512345600017' });
  });

  it('accepte un particulier sans SIRET et des champs vides', () => {
    expect(clientInputSchema.parse({ type: 'INDIVIDUAL', name: ' Sophie ', email: '', siret: '' })).toEqual({
      type: 'INDIVIDUAL',
      name: 'Sophie',
      email: '',
      siret: '',
    });
    expect(clientInputSchema.safeParse({ type: 'INDIVIDUAL', name: 'X', email: 'pas-un-email' }).success).toBe(false);
  });

  it("valide l'adresse de facturation électronique d'un professionnel : préfixée par son SIREN, caractères BR-FR-23", () => {
    const company = { type: 'COMPANY' as const, name: 'SCI', siret: '84512345600017' };
    for (const eInvoiceAddress of ['845123456', '845123456_84512345600017', '845123456_84512345600017_SERVICE-COMPTA', '']) {
      expect(clientInputSchema.safeParse({ ...company, eInvoiceAddress }).success).toBe(true);
    }
    for (const eInvoiceAddress of ['412345678', '845123456.compta', '845123456 001', 'compta@sci.fr', '84512']) {
      expect(clientInputSchema.safeParse({ ...company, eInvoiceAddress }).success).toBe(false);
    }
  });
});
