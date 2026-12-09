import PDFDocument from 'pdfkit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommercialDocumentSnapshot } from './commercial-document.js';
import { eur, legalMentions, renderCommercialPdf, type PdfHeader } from './commercial-document.pdf.js';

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

const insured: CommercialDocumentSnapshot = {
  ...snapshot,
  organization: {
    ...snapshot.organization,
    decennialInsurer: 'Mutuelle Bâtiment Assurances',
    decennialPolicyNumber: 'DEC-2026-458712',
    decennialCoverageZone: 'France métropolitaine',
  },
};
const company = { ...insured, client: { ...insured.client, type: 'COMPANY' as const, siret: '41234567800021' } };
const invoice: PdfHeader = { kind: 'Facture', reference: 'FAC-2026-0001', date: new Date('2026-12-09'), dueDate: new Date('2027-01-08'), status: 'À payer', paymentLines: [] };
const quote: PdfHeader = { kind: 'Devis', reference: 'DEV-2026-ABCD1234', date: new Date('2026-12-09'), status: 'Envoyé', paymentLines: [] };

/** Texte réellement dessiné dans le PDF (le flux est compressé, on observe les appels à pdfkit). */
async function drawnText(s: CommercialDocumentSnapshot, h: PdfHeader) {
  const text = vi.spyOn(PDFDocument.prototype, 'text');
  await renderCommercialPdf(s, h);
  return text.mock.calls.map(([t]) => String(t)).join('\n');
}

describe('mentions légales', () => {
  afterEach(() => vi.restoreAllMocks());

  it("imprime l'assurance décennale sur le devis et la facture", async () => {
    for (const header of [quote, invoice]) {
      expect(await drawnText(insured, header)).toContain(
        'Assurance responsabilité civile décennale : Mutuelle Bâtiment Assurances, contrat n° DEC-2026-458712, couverture géographique : France métropolitaine.',
      );
    }
  });

  it("imprime sur la facture d'un professionnel l'échéance, l'escompte, les pénalités et l'indemnité de 40 €", async () => {
    const text = await drawnText(company, invoice);
    expect(text).toContain("Date d'échéance du règlement : 08/01/2027.");
    expect(text).toContain('Pas d’escompte pour règlement anticipé.');
    expect(text).toContain('pénalités sont exigibles dès le jour suivant la date d’échéance');
    expect(text).toContain('majoré de 10 points');
    expect(text).toContain('Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € (art. L441-10 du Code de commerce).');
  });

  it("réserve l'indemnité de 40 € aux professionnels et les conditions de règlement aux factures", () => {
    const individual = legalMentions(insured, invoice).join('\n');
    expect(individual).toContain('pénalités sont exigibles');
    expect(individual).toContain('taux de l’intérêt légal');
    expect(individual).not.toContain('40 €');
    expect(legalMentions(company, quote).join('\n')).not.toMatch(/escompte|pénalités|40 €/);
    // Snapshot antérieur au type de client : le SIRET désigne un professionnel.
    const legacy = { ...insured, client: { ...insured.client, siret: '41234567800021' } };
    expect(legalMentions(legacy, invoice).join('\n')).toContain('40 €');
  });

  it('mentionne la franchise en base seulement sans TVA facturée', () => {
    const exempt = { ...snapshot, organization: { ...snapshot.organization, vatExempt: true } };
    const noVat = { ...exempt, totals: { ...exempt.totals, totalVatCents: 0, vatBreakdown: [] } };
    expect(legalMentions(noVat, quote)).toContain('TVA non applicable, art. 293 B du CGI.');
    expect(legalMentions(exempt, quote)).not.toContain('TVA non applicable, art. 293 B du CGI.');
    expect(legalMentions(snapshot, quote)).toEqual([]);
  });

  it('place le pied de page dans la page, sans page vide, quelle que soit la longueur de la facture', async () => {
    for (const length of [1, 18, 22, 26, 30, 60]) {
      const items = Array.from({ length }, () => snapshot.items[0]);
      const addPage = vi.spyOn(PDFDocument.prototype, 'addPage');
      await renderCommercialPdf({ ...snapshot, items }, quote);
      const pagesWithout = addPage.mock.calls.length;
      addPage.mockClear();

      const text = vi.spyOn(PDFDocument.prototype, 'text');
      await renderCommercialPdf({ ...company, items }, invoice);
      const i = text.mock.calls.findIndex(([t]) => String(t).startsWith('Assurance responsabilité'));
      const doc = text.mock.contexts[i] as PDFKit.PDFDocument;
      const [mentions, , y] = text.mock.calls[i] as [string, number, number];
      expect(y + doc.heightOfString(mentions, { width: 495 })).toBeLessThanOrEqual(doc.page.maxY());
      expect(addPage.mock.calls.length - pagesWithout).toBeLessThanOrEqual(1);
      vi.restoreAllMocks();
    }
  });
});
