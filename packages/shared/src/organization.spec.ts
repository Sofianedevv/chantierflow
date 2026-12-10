import { describe, expect, it } from 'vitest';
import { isValidIban, organizationSettingsSchema } from './organization.js';

const base = { name: 'Durand Plomberie', vatExempt: false, vatNumber: 'FR94845123456', paymentTermDays: 30, recoveryFeeEuros: 40 };

describe('organizationSettingsSchema', () => {
  it('normalise le SIRET et le numéro de TVA saisis avec espaces', () => {
    expect(organizationSettingsSchema.parse({ ...base, siret: '845 123 456 00017', vatNumber: 'fr 94 845123456' })).toMatchObject({
      siret: '84512345600017',
      vatNumber: 'FR94845123456',
    });
  });

  it('exige le numéro de TVA hors franchise en base, pas en franchise', () => {
    expect(organizationSettingsSchema.safeParse({ ...base, vatNumber: '' }).success).toBe(false);
    expect(organizationSettingsSchema.safeParse({ ...base, vatNumber: '', vatExempt: true }).success).toBe(true);
    expect(organizationSettingsSchema.safeParse({ ...base, vatNumber: '12345' }).success).toBe(false);
  });

  it('normalise et vérifie IBAN et BIC, borne délai et indemnité', () => {
    expect(organizationSettingsSchema.parse({ ...base, iban: 'fr76 3000 6000 0112 3456 7890 189', bic: 'agrifrpp' })).toMatchObject({
      iban: 'FR7630006000011234567890189',
      bic: 'AGRIFRPP',
    });
    expect(organizationSettingsSchema.safeParse({ ...base, iban: 'FR7630006000011234567890188' }).success).toBe(false);
    expect(organizationSettingsSchema.safeParse({ ...base, iban: '', bic: '' }).success).toBe(true);
    expect(organizationSettingsSchema.safeParse({ ...base, paymentTermDays: 61 }).success).toBe(false);
    expect(organizationSettingsSchema.safeParse({ ...base, recoveryFeeEuros: 39 }).success).toBe(false);
  });

  it('isValidIban accepte un IBAN étranger valide', () => {
    expect(isValidIban('DE89370400440532013000')).toBe(true);
    expect(isValidIban('DE89370400440532013001')).toBe(false);
  });
});
