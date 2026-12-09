import { describe, expect, it } from 'vitest';
import { healthSchema } from './health.js';

describe('healthSchema', () => {
  it('accepts ok and rejects anything else', () => {
    expect(healthSchema.safeParse({ status: 'ok' }).success).toBe(true);
    expect(healthSchema.safeParse({ status: 'ko' }).success).toBe(false);
  });
});
