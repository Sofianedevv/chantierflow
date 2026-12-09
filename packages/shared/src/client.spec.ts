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
});
