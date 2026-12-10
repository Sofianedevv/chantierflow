import { inflateSync } from 'node:zlib';
import { computeQuoteTotals } from '@chantierflow/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommercialDocumentSnapshot } from '../common/pdf/commercial-document.js';
import { renderCommercialPdf } from '../common/pdf/commercial-document.pdf.js';
import { B2BrouterPlatformAdapter, MockApprovedPlatformAdapter, type EInvoiceUpdate } from './e-invoicing-platform.adapter.js';
import { InvoicesService } from './invoices.service.js';
import { buildFacturXml, FACTURX_FILENAME, facturXmp, type FacturXInvoice } from './factur-x.js';

// 8 h de pose à 45 € (10 %), 2 receveurs à 120 € remisés 10 % (20 %), 10 m² d'isolant à 30 € (5,5 %), remise globale 5 %.
const items = [
  { type: 'LABOR', label: 'Pose carrelage', quantityMilli: 8000, unitPriceCents: 4500, vatRateBp: 1000, discountBp: 0 },
  { type: 'MATERIAL', label: 'Receveur de douche', quantityMilli: 2000, unitPriceCents: 12_000, vatRateBp: 2000, discountBp: 1000 },
  { type: 'MATERIAL', label: 'Isolant <laine> & pare-vapeur', quantityMilli: 10_000, unitPriceCents: 3000, vatRateBp: 550, discountBp: 0 },
] as const;
 
const { lineTotalsHtCents, ...totals } = computeQuoteTotals({ items: [...items], globalDiscountBp: 500, depositRateBp: 3000 });

const snapshot: CommercialDocumentSnapshot = {
  organization: { name: 'Durand Plomberie', siret: '84512345600017', vatNumber: 'FR94845123456', address: '27 rue Paul Bert, 69003 Lyon' },
  client: { name: 'SCI Les Tilleuls', email: null, phone: null, address: '3 rue des Lilas, Lyon', type: 'COMPANY', siret: '41234567800021' },
  title: 'Rénovation salle de bain',
  items: items.map((it, i) => ({ ...it, totalHtCents: lineTotalsHtCents[i] })),
  depositRateBp: 3000,
  totals,
};
const invoice: FacturXInvoice = {
  kind: 'INVOICE',
  reference: 'FAC-2026-0001',
  issuedAt: new Date('2026-12-09T10:00:00Z'),
  dueAt: new Date('2027-01-08T10:00:00Z'),
  depositPaidCents: totals.depositCents,
  amountDueCents: totals.totalTtcCents - totals.depositCents,
  snapshot,
};

/** Bien formé : chaque balise ouverte est refermée dans l'ordre. */
function assertWellFormed(xml: string) {
  const stack: string[] = [];
  for (const [, close, name, selfClosing] of xml.replace(/<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
    if (close) expect(stack.pop()).toBe(name);
    else if (!selfClosing) stack.push(name);
  }
  expect(stack).toEqual([]);
}
const values = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<ram:${tag}[^>]*>([^<]*)</ram:${tag}>`, 'g'))].map((m) => m[1]);

/** Flux du PDF décompressés (pdfkit compresse le fichier embarqué). */
const streams = (pdf: Buffer) =>
  [...pdf.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map(([, raw]) => {
    const bytes = Buffer.from(raw, 'latin1');
    try {
      return inflateSync(bytes).toString('utf8');
    } catch {
      return bytes.toString('utf8');
    }
  });

describe('buildFacturXml', () => {
  const xml = buildFacturXml(invoice);

  it('produit un CII EN 16931 bien formé', () => {
    assertWellFormed(xml);
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<rsm:CrossIndustryInvoice /);
    for (const tag of ['rsm:ExchangedDocumentContext', 'rsm:ExchangedDocument', 'rsm:SupplyChainTradeTransaction', 'ram:ApplicableHeaderTradeAgreement', 'ram:ApplicableHeaderTradeSettlement']) {
      expect(xml).toContain(`<${tag}>`);
    }
    expect(values(xml, 'ID')[1]).toBe('urn:cen.eu:en16931:2017');
  });

  it('indique le mode de facturation BT-23 (BR-FR-08) selon la nature des lignes et l’acompte', () => {
    const mode = (inv: FacturXInvoice) => values(buildFacturXml(inv), 'ID')[0];
    const only = (type: string) => ({ ...snapshot, items: snapshot.items.map((i) => ({ ...i, type })) });
    expect(mode({ ...invoice, depositPaidCents: 0 })).toBe('M1');
    expect(mode({ ...invoice, depositPaidCents: 5000 })).toBe('M4');
    expect(mode({ ...invoice, depositPaidCents: 0, snapshot: only('LABOR') })).toBe('S1');
    expect(mode({ ...invoice, depositPaidCents: 0, snapshot: only('MATERIAL') })).toBe('B1');
    expect(xml).toMatch(/<ram:ID>FAC-2026-0001<\/ram:ID>\s*<ram:TypeCode>380<\/ram:TypeCode>/);
    expect(xml).toContain('<udt:DateTimeString format="102">20261209</udt:DateTimeString>');
    expect(xml).toContain('<ram:DueDateDateTime><udt:DateTimeString format="102">20270108</udt:DateTimeString></ram:DueDateDateTime>');
    expect(xml).toContain('Isolant &#60;laine&#62; &#38; pare-vapeur');
  });

  it('identifie vendeur et acheteur professionnel par SIRET, SIREN et numéro de TVA', () => {
    expect(xml).toContain(
      '<ram:SellerTradeParty><ram:GlobalID schemeID="0009">84512345600017</ram:GlobalID><ram:Name>Durand Plomberie</ram:Name>' +
        '<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">845123456</ram:ID></ram:SpecifiedLegalOrganization>',
    );
    expect(xml).toContain('<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">FR94845123456</ram:ID></ram:SpecifiedTaxRegistration>');
    expect(xml).toContain('<ram:BuyerTradeParty><ram:GlobalID schemeID="0009">41234567800021</ram:GlobalID><ram:Name>SCI Les Tilleuls</ram:Name>');

    const individual = buildFacturXml({ ...invoice, snapshot: { ...snapshot, client: { ...snapshot.client, type: 'INDIVIDUAL', siret: null } } });
    expect(individual).toMatch(/<ram:BuyerTradeParty><ram:Name>SCI Les Tilleuls<\/ram:Name><ram:PostalTradeAddress>/);
  });

  it("déclare les adresses de l'annuaire (schemeID 0225) : celle saisie, sinon le SIREN, jamais pour un particulier", () => {
    const endpoint = (party: string, out: string) => out.match(new RegExp(`<ram:${party}>.*?<ram:URIID schemeID="0225">([^<]*)</ram:URIID>.*?</ram:${party}>`))?.[1];
    expect(endpoint('SellerTradeParty', xml)).toBe('845123456');
    expect(endpoint('BuyerTradeParty', xml)).toBe('412345678');
    expect(xml).toContain('<ram:IncludedNote><ram:Content>B2B</ram:Content><ram:SubjectCode>BAR</ram:SubjectCode></ram:IncludedNote>');

    const routed = buildFacturXml({
      ...invoice,
      snapshot: {
        ...snapshot,
        organization: { ...snapshot.organization, eInvoiceAddress: '845123456_84512345600017' },
        client: { ...snapshot.client, eInvoiceAddress: '412345678_41234567800021_COMPTA' },
      },
    });
    expect(endpoint('SellerTradeParty', routed)).toBe('845123456_84512345600017');
    expect(endpoint('BuyerTradeParty', routed)).toBe('412345678_41234567800021_COMPTA');

    // Adresse restée sur la fiche d'un client repassé en particulier : ignorée.
    const individual = buildFacturXml({ ...invoice, snapshot: { ...snapshot, client: { ...snapshot.client, type: 'INDIVIDUAL', siret: null, eInvoiceAddress: '412345678' } } });
    expect(endpoint('BuyerTradeParty', individual)).toBeUndefined();
    expect(individual).toContain('<ram:Content>B2C</ram:Content><ram:SubjectCode>BAR</ram:SubjectCode>');
  });

  it('déclare le virement vers l’IBAN / BIC du vendeur et reprend ses conditions de règlement', () => {
    expect(xml).not.toContain('SpecifiedTradeSettlementPaymentMeans');
    const organization = { ...snapshot.organization, iban: 'FR7630006000011234567890189', bic: 'AGRIFRPP', earlyPaymentDiscount: '2 % sous 8 jours.', latePenaltyRate: '12 % l’an', recoveryFeeEuros: 60 };
    const paid = buildFacturXml({ ...invoice, snapshot: { ...snapshot, organization } });
    assertWellFormed(paid);
    expect(paid).toContain(
      '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>\n<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode>' +
        '<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>FR7630006000011234567890189</ram:IBANID></ram:PayeePartyCreditorFinancialAccount>' +
        '<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>AGRIFRPP</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution></ram:SpecifiedTradeSettlementPaymentMeans>',
    );
    expect(values(paid, 'Content')).toEqual(expect.arrayContaining([
      'Escompte pour règlement anticipé : 2 % sous 8 jours.',
      'En cas de retard de paiement, des pénalités sont exigibles dès le jour suivant la date d’échéance, au taux de 12 % l’an.',
      'Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 60 € (art. L441-10 du Code de commerce).',
    ]));
    expect(buildFacturXml({ ...invoice, kind: 'CREDIT_NOTE', snapshot: { ...snapshot, organization } })).not.toContain('IBANID');
  });

  it('ventile la TVA à 20 %, 10 % et 5,5 % avec la remise globale répartie par taux', () => {
    const breakdown = [...xml.matchAll(/<ram:ApplicableTradeTax><ram:CalculatedAmount>([\d.]+)<\/ram:CalculatedAmount><ram:TypeCode>VAT<\/ram:TypeCode><ram:BasisAmount>([\d.]+)<\/ram:BasisAmount><ram:CategoryCode>S<\/ram:CategoryCode><ram:RateApplicablePercent>([\d.]+)</g)]
      .map(([, vat, base, rate]) => [rate, base, vat]);
    // 360 - 5 % = 342 (34,20) ; 216 - 5 % = 205,20 (41,04) ; 300 - 5 % = 285 (15,675 arrondi à 15,68).
    expect(breakdown).toEqual(expect.arrayContaining([['10', '342.00', '34.20'], ['20', '205.20', '41.04'], ['5.5', '285.00', '15.68']]));
    expect(breakdown).toHaveLength(3);
    expect(values(xml, 'Reason')).toHaveLength(3);
    expect(values(xml, 'LineTotalAmount').slice(0, 3)).toEqual(['360.00', '216.00', '300.00']);
    expect(xml).toContain('<ram:GrossPriceProductTradePrice><ram:ChargeAmount>120.00</ram:ChargeAmount></ram:GrossPriceProductTradePrice><ram:NetPriceProductTradePrice><ram:ChargeAmount>108.0000</ram:ChargeAmount>');
  });

  it('respecte les règles de calcul EN 16931 au centime (BR-CO-10, 13, 15, 16)', () => {
    expect({
      lines: values(xml, 'LineTotalAmount').at(-1),
      allowance: values(xml, 'AllowanceTotalAmount')[0],
      basis: values(xml, 'TaxBasisTotalAmount')[0],
      vat: values(xml, 'TaxTotalAmount')[0],
      grand: values(xml, 'GrandTotalAmount')[0],
      prepaid: values(xml, 'TotalPrepaidAmount')[0],
      due: values(xml, 'DuePayableAmount')[0],
    }).toEqual({ lines: '876.00', allowance: '43.80', basis: '832.20', vat: '90.92', grand: '923.12', prepaid: '276.94', due: '646.18' });
    const header = (tag: string) => Math.round(Number(values(xml, tag).at(-1)) * 100);
    expect(header('LineTotalAmount') - header('AllowanceTotalAmount')).toBe(header('TaxBasisTotalAmount'));
    expect(header('TaxBasisTotalAmount') + header('TaxTotalAmount')).toBe(header('GrandTotalAmount'));
    expect(header('GrandTotalAmount') - header('TotalPrepaidAmount')).toBe(header('DuePayableAmount'));
  });

  it('reprend les mentions de règlement codées AAB, PMD et PMT (BR-FR-05), sans indemnité de 40 € pour un particulier', () => {
    const notes = [...xml.matchAll(/<ram:IncludedNote><ram:Content>([^<]*)<\/ram:Content><ram:SubjectCode>(\w+)<\/ram:SubjectCode>/g)].map(([, text, code]) => [code, text]);
    expect(notes.map(([code]) => code)).toEqual(['BAR', 'AAB', 'PMD', 'PMT']);
    expect(notes[3][1]).toContain('40 €');
    expect(notes[2][1]).toContain('majoré de 10 points');
    const individual = buildFacturXml({ ...invoice, snapshot: { ...snapshot, client: { ...snapshot.client, type: 'INDIVIDUAL', siret: null } } });
    expect(individual).toContain('<ram:SubjectCode>PMD</ram:SubjectCode>');
    expect(individual).not.toContain('PMT');
  });

  it("déclare la franchise en base (catégorie E) et référence la facture d'un avoir", () => {
    const exempt = { ...snapshot, organization: { ...snapshot.organization, vatExempt: true }, items: [{ ...snapshot.items[0], vatRateBp: 0 }], totals: { ...totals, vatBreakdown: [{ vatRateBp: 0, baseCents: 36_000, vatCents: 0 }] } };
    expect(buildFacturXml({ ...invoice, snapshot: exempt })).toContain('<ram:ExemptionReason>TVA non applicable, art. 293 B du CGI</ram:ExemptionReason>');
    const credit = buildFacturXml({ ...invoice, kind: 'CREDIT_NOTE', reference: 'AV-2026-0001', creditedReference: 'FAC-2026-0001' });
    expect(credit).toContain('<ram:TypeCode>381</ram:TypeCode>');
    expect(credit).toContain('<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>FAC-2026-0001</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>');
  });
});

describe('PDF Factur-X', () => {
  it('embarque factur-x.xml (relation Alternative) avec les métadonnées XMP PDF/A-3 et Factur-X', async () => {
    const xml = buildFacturXml(invoice);
    const pdf = await renderCommercialPdf(
      snapshot,
      { kind: 'Facture', reference: 'FAC-2026-0001', date: invoice.issuedAt, status: 'À payer', paymentLines: [] },
      { name: FACTURX_FILENAME, content: xml, relationship: 'Alternative', xmp: facturXmp() },
    );
    const raw = pdf.toString('latin1');
    expect(raw).toMatch(/^%PDF-1\.7/);
    expect(raw).toContain('/AFRelationship /Alternative');
    expect(raw).toContain('/Subtype /text#2Fxml');
    expect(raw).toContain('(factur-x.xml)');
    expect(raw).toMatch(/\/AF \[\d+ 0 R\]/);
    const all = streams(pdf);
    expect(all).toContain(xml);
    const xmp = all.find((s) => s.includes('<x:xmpmeta'));
    expect(xmp).toContain('<pdfaid:part>3</pdfaid:part>');
    expect(xmp).toContain('<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>');
    expect(xmp).toContain('<fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>');
  });
});

describe('MockApprovedPlatformAdapter', () => {
  const adapter = new MockApprovedPlatformAdapter();
  const submission = { reference: 'FAC-2026-0001', operation: 'B2B' as const, sellerSiret: '84512345600017', pdf: Buffer.from('%PDF-') };

  it('refuse un dépôt B2B sans SIRET client', async () => {
    await expect(adapter.submit({ ...submission, buyerSiret: null })).rejects.toThrow(/SIRET du client manquant/);
  });

  it('refuse une facture émise sans SIRET vendeur', async () => {
    await expect(adapter.submit({ ...submission, sellerSiret: null, buyerSiret: '41234567800021' })).rejects.toThrow(/SIRET de votre entreprise absent/);
  });

  it("accuse le dépôt avec un identifiant de flux", async () => {
    const receipt = await adapter.submit({ ...submission, buyerSiret: '41234567800021' });
    expect(receipt.status).toBe('ACCEPTED');
    expect(receipt.flowId).toMatch(/^DEMO-[0-9a-f-]{36}$/);
  });
});

describe('B2BrouterPlatformAdapter', () => {
  const adapter = new B2BrouterPlatformAdapter();
  const submission = { reference: 'FAC-2026-0003', operation: 'B2B' as const, sellerSiret: '94845252500018', buyerSiret: '41234567800021', pdf: Buffer.from('%PDF-') };
  const reply = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it('importe le PDF Factur-X sur le compte et renvoie l’identifiant B2Brouter comme flux', async () => {
    vi.stubEnv('B2BROUTER_ACCOUNT_ID', '275268');
    reply(201, { invoice: { id: 851629, state: 'sending', errors: [] } });
    await expect(adapter.submit(submission)).resolves.toEqual({ flowId: '851629', status: 'SUBMITTED' });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api-staging.b2brouter.net/accounts/275268/invoices/import?send_after_import=true');
    expect(init.body).toBe('data:application/pdf;name=FAC-2026-0003.pdf;base64,JVBERi0=');
    vi.unstubAllEnvs();
  });

  it('remonte le motif de refus de la plateforme, et 503 si elle est injoignable', async () => {
    reply(422, { error: { message: 'Companies X of the invoice do not belong to your companies' } });
    await expect(adapter.submit(submission)).rejects.toThrow(/refusée par la Plateforme Agréée : Companies X/);
    // Réponse réelle du bac à sable pour un acheteur absent de l'annuaire : même erreur répétée.
    const blank = { error: 'Cannot send invoice FAC-2026-0003: Validation échouée: Contact Email can’t be blank' };
    reply(201, { invoice: { id: 1, state: 'error', errors: [blank, blank] } });
    await expect(adapter.submit(submission)).rejects.toThrow('Facture refusée par la Plateforme Agréée : Cannot send invoice FAC-2026-0003: Validation échouée: Contact Email can’t be blank');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(adapter.submit(submission)).rejects.toThrow(/injoignable/);
  });

  it('relève le cycle de vie : refus du client avec son motif, état inconnu ou facture introuvable ignorés', async () => {
    reply(200, { invoice: { id: 851632, state: 'refused', refuse_reason: 'Montant erroné' } });
    await expect(adapter.status('851632')).resolves.toEqual({ status: 'REFUSED', reason: 'Montant erroné' });
    reply(200, { invoice: { id: 851632, state: 'registered', refuse_reason: null } });
    await expect(adapter.status('851632')).resolves.toEqual({ status: 'ACCEPTED', reason: null });
    reply(200, { invoice: { id: 851632, state: 'draft' } });
    await expect(adapter.status('851632')).resolves.toBeNull();
    reply(404, { error: { message: 'Not found' } });
    await expect(adapter.status('DEMO-1')).resolves.toBeNull();
  });
});

describe('InvoicesService.syncEInvoiceStatuses', () => {
  const pending = [
    { id: 'a', eInvoiceFlowId: '1', eInvoiceStatus: 'ACCEPTED', eInvoiceStatusReason: null },
    { id: 'b', eInvoiceFlowId: '2', eInvoiceStatus: 'ACCEPTED', eInvoiceStatusReason: null },
    { id: 'c', eInvoiceFlowId: '3', eInvoiceStatus: 'SUBMITTED', eInvoiceStatusReason: null },
  ];
  const updates: Record<string, EInvoiceUpdate | null> = { '1': { status: 'REFUSED', reason: 'Doublon' }, '2': { status: 'ACCEPTED', reason: null }, '3': null };

  it('ne met à jour que les factures dont la PA signale un changement', async () => {
    const prisma = { invoice: { findMany: vi.fn().mockResolvedValue(pending), update: vi.fn() } };
    const platform = { submit: vi.fn(), status: (flowId: string) => Promise.resolve(updates[flowId]) };
    await new InvoicesService(prisma as never, {} as never, platform, {} as never).syncEInvoiceStatuses();
    expect(prisma.invoice.update).toHaveBeenCalledExactlyOnceWith({ where: { id: 'a' }, data: { eInvoiceStatus: 'REFUSED', eInvoiceStatusReason: 'Doublon' } });
  });
});
