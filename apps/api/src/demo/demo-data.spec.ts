import { describe, expect, it } from 'vitest';
import { demoSiret, luhnValid } from './demo-data.js';

describe('demoSiret', () => {
  it('reconnaît la clé de Luhn des SIREN réels', () => {
    expect(luhnValid('356000000')).toBe(true);
    expect(luhnValid('356000001')).toBe(false);
  });

  it('génère 14 chiffres dont le SIREN ne peut pas être celui d’une entreprise réelle', () => {
    for (let i = 0; i < 200; i++) {
      const siret = demoSiret();
      expect(siret).toMatch(/^\d{14}$/);
      expect(luhnValid(siret.slice(0, 9))).toBe(false);
    }
  });
});
