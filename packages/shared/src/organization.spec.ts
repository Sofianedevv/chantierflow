import { describe, expect, it } from 'vitest';
import { organizationSettingsSchema } from './organization.js';

const base = { name: 'Durand Plomberie', vatExempt: false, vatNumber: 'FR94845123456' };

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
});
