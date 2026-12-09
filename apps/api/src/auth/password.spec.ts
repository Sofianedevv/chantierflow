import { hashPassword, verifyPassword } from './password.js';

describe('password', () => {
  it('vérifie le bon mot de passe et rejette les autres', async () => {
    const stored = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('wrong horse', stored)).toBe(false);
  });

  it('rejette un hash mal formé', async () => {
    expect(await verifyPassword('x', 'bcrypt$abc$def')).toBe(false);
    expect(await verifyPassword('x', '')).toBe(false);
  });
});
