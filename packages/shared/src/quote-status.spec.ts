import { describe, expect, it } from 'vitest';
import {
  canTransitionQuote,
  InvalidQuoteTransitionError,
  quoteStatusSchema,
  transitionQuote,
  type QuoteStatus,
} from './quote-status.js';

const withDeposit = { depositCents: 5000 };
const noDeposit = { depositCents: 0 };

describe('transitionQuote', () => {
  it.each<[QuoteStatus, QuoteStatus, { depositCents: number }]>([
    ['DRAFT', 'SENT', withDeposit],
    ['SENT', 'SIGNED', withDeposit],
    ['SIGNED', 'DEPOSIT_PAID', withDeposit],
    ['DEPOSIT_PAID', 'IN_PROGRESS', withDeposit],
    ['SIGNED', 'IN_PROGRESS', noDeposit],
    ['IN_PROGRESS', 'INVOICED', withDeposit],
    ['SIGNED', 'INVOICED', noDeposit],
    ['DEPOSIT_PAID', 'INVOICED', withDeposit],
    ['INVOICED', 'PAID', withDeposit],
    ['SENT', 'DECLINED', withDeposit],
    ['SENT', 'CANCELLED', withDeposit],
    ['SIGNED', 'CANCELLED', withDeposit],
    ['DEPOSIT_PAID', 'CANCELLED', withDeposit],
    ['IN_PROGRESS', 'CANCELLED', noDeposit],
  ])('autorise %s -> %s', (from, to, ctx) => {
    expect(transitionQuote(from, to, ctx)).toBe(to);
  });

  it("refuse le démarrage d'un chantier dont l'acompte n'est pas payé", () => {
    expect(() => transitionQuote('SIGNED', 'IN_PROGRESS', withDeposit)).toThrow(/acompte doit être payé/);
  });

  it("refuse la facturation d'un devis signé dont l'acompte n'est pas payé", () => {
    expect(() => transitionQuote('SIGNED', 'INVOICED', withDeposit)).toThrow(/acompte doit être payé/);
  });

  it("refuse DEPOSIT_PAID sur un devis sans acompte", () => {
    expect(() => transitionQuote('SIGNED', 'DEPOSIT_PAID', noDeposit)).toThrow(/ne prévoit pas d'acompte/);
  });

  it('expose from/to sur une erreur métier typée', () => {
    try {
      transitionQuote('DRAFT', 'PAID', noDeposit);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidQuoteTransitionError);
      expect(e).toMatchObject({ from: 'DRAFT', to: 'PAID', name: 'InvalidQuoteTransitionError' });
    }
  });

  const allowed = new Set([
    'DRAFT>SENT',
    'SENT>SIGNED',
    'SIGNED>DEPOSIT_PAID',
    'SIGNED>IN_PROGRESS',
    'SIGNED>INVOICED',
    'DEPOSIT_PAID>IN_PROGRESS',
    'DEPOSIT_PAID>INVOICED',
    'IN_PROGRESS>INVOICED',
    'INVOICED>PAID',
    'SENT>DECLINED',
    'SENT>CANCELLED',
    'SIGNED>CANCELLED',
    'DEPOSIT_PAID>CANCELLED',
    'IN_PROGRESS>CANCELLED',
  ]);
  const pairs = quoteStatusSchema.options.flatMap((from) => quoteStatusSchema.options.map((to) => [from, to] as const));

  it.each(pairs.filter(([f, t]) => !allowed.has(`${f}>${t}`)))('refuse %s -> %s', (from, to) => {
    expect(() => transitionQuote(from, to, withDeposit)).toThrow(InvalidQuoteTransitionError);
    expect(() => transitionQuote(from, to, noDeposit)).toThrow(InvalidQuoteTransitionError);
  });

  it('canTransitionQuote reflète transitionQuote', () => {
    expect(canTransitionQuote('DRAFT', 'SENT', noDeposit)).toBe(true);
    expect(canTransitionQuote('PAID', 'DRAFT', noDeposit)).toBe(false);
  });
});
