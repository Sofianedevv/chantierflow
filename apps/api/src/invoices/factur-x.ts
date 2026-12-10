import type { InvoiceKind } from '@chantierflow/shared';
import { paymentTerms, type CommercialDocumentSnapshot } from '../common/pdf/commercial-document.js';

/** Profil EN 16931 (« COMFORT ») de Factur-X 1.0 : en-tête, lignes et ventilation de TVA complètes. */
export const FACTURX_PROFILE = 'urn:cen.eu:en16931:2017';
export const FACTURX_FILENAME = 'factur-x.xml';

export interface FacturXInvoice {
  kind: InvoiceKind;
  reference: string;
  issuedAt: Date;
  dueAt: Date | null;
  depositPaidCents: number;
  amountDueCents: number;
  snapshot: CommercialDocumentSnapshot;
  /** Avoir : référence de la facture annulée. */
  creditedReference?: string;
}

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
const amount = (cents: number) => (cents / 100).toFixed(2);
const percent = (bp: number) => String(bp / 100);
// Format 102 (AAAAMMJJ) au jour de Paris, comme les dates imprimées sur le PDF.
const date102 = (d: Date) =>
  `<udt:DateTimeString format="102">${d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }).replaceAll('-', '')}</udt:DateTimeString>`;
const el = (tag: string, value: string | null | undefined, attrs = '') => (value ? `<ram:${tag}${attrs}>${esc(value)}</ram:${tag}>` : '');

/** Catégorie de TVA EN 16931 : S (taux normal ou réduit), E (franchise en base), Z (taux zéro). */
// shortcut: le 0 % hors franchise est déclaré Z ; l'autoliquidation sous-traitance (AE) demandera un champ dédié sur la ligne.
const category = (rateBp: number, s: CommercialDocumentSnapshot) => (rateBp > 0 ? 'S' : s.organization.vatExempt ? 'E' : 'Z');
const EXEMPTION = 'TVA non applicable, art. 293 B du CGI';

function tax(rateBp: number, s: CommercialDocumentSnapshot, amounts?: { base: number; vat: number }) {
  const cat = category(rateBp, s);
  return [
    amounts && el('CalculatedAmount', amount(amounts.vat)),
    '<ram:TypeCode>VAT</ram:TypeCode>',
    amounts && cat === 'E' && el('ExemptionReason', EXEMPTION),
    amounts && el('BasisAmount', amount(amounts.base)),
    `<ram:CategoryCode>${cat}</ram:CategoryCode>`,
    `<ram:RateApplicablePercent>${percent(rateBp)}</ram:RateApplicablePercent>`,
  ].filter(Boolean).join('');
}

function party(
  tag: 'SellerTradeParty' | 'BuyerTradeParty',
  p: { name: string; siret?: string | null; eInvoiceAddress?: string | null; address?: string | null; vatNumber?: string | null },
) {
  // Adresse de facturation électronique de l'annuaire (BT-34 / BT-49, schemeID 0225) : celle saisie, sinon le SIREN seul.
  const endpoint = p.eInvoiceAddress || p.siret?.slice(0, 9);
  return [
    `<ram:${tag}>`,
    // 0009 : SIRET ; 0002 : SIREN (identifiant légal attendu par l'annuaire de la réforme).
    p.siret && el('GlobalID', p.siret, ' schemeID="0009"'),
    el('Name', p.name),
    p.siret && `<ram:SpecifiedLegalOrganization>${el('ID', p.siret.slice(0, 9), ' schemeID="0002"')}</ram:SpecifiedLegalOrganization>`,
    // Adresse saisie en texte libre : une seule ligne, pays obligatoire.
    `<ram:PostalTradeAddress>${el('LineOne', p.address)}<ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress>`,
    endpoint && `<ram:URIUniversalCommunication>${el('URIID', endpoint, ' schemeID="0225"')}</ram:URIUniversalCommunication>`,
    p.vatNumber && `<ram:SpecifiedTaxRegistration>${el('ID', p.vatNumber, ' schemeID="VA"')}</ram:SpecifiedTaxRegistration>`,
    `</ram:${tag}>`,
  ].filter(Boolean).join('');
}

/** XML Cross Industry Invoice (UN/CEFACT D16B) embarqué dans le PDF Factur-X. Montants issus du snapshot figé, jamais recalculés. */
/** Mode de facturation BT-23 (BR-FR-08) : B biens, S services, M mixte ; 1 dépôt simple, 4 facture définitive après acompte. */
function billingMode(inv: FacturXInvoice): string {
  const types = new Set(inv.snapshot.items.map((i) => i.type));
  const nature = types.has('MATERIAL') ? (types.has('LABOR') ? 'M' : 'B') : 'S';
  return nature + (inv.depositPaidCents ? '4' : '1');
}

export function buildFacturXml(inv: FacturXInvoice): string {
  const s = inv.snapshot;
  const t = s.totals;
  const professional = (s.client.type ?? (s.client.siret ? 'COMPANY' : 'INDIVIDUAL')) === 'COMPANY';

  const lines = s.items.map((it, i) =>
    [
      '<ram:IncludedSupplyChainTradeLineItem>',
      `<ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>`,
      `<ram:SpecifiedTradeProduct>${el('Name', it.label)}</ram:SpecifiedTradeProduct>`,
      '<ram:SpecifiedLineTradeAgreement>',
      `<ram:GrossPriceProductTradePrice>${el('ChargeAmount', amount(it.unitPriceCents))}</ram:GrossPriceProductTradePrice>`,
      // Prix net après remise ligne, à 4 décimales (entrée entière : pas d'erreur flottante à cette précision).
      `<ram:NetPriceProductTradePrice><ram:ChargeAmount>${((it.unitPriceCents * (10_000 - it.discountBp)) / 1_000_000).toFixed(4)}</ram:ChargeAmount></ram:NetPriceProductTradePrice>`,
      '</ram:SpecifiedLineTradeAgreement>',
      // C62 : « unité », l'application ne gère pas d'unité de mesure.
      `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="C62">${it.quantityMilli / 1000}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>`,
      '<ram:SpecifiedLineTradeSettlement>',
      `<ram:ApplicableTradeTax>${tax(it.vatRateBp, s)}</ram:ApplicableTradeTax>`,
      `<ram:SpecifiedTradeSettlementLineMonetarySummation>${el('LineTotalAmount', amount(it.totalHtCents))}</ram:SpecifiedTradeSettlementLineMonetarySummation>`,
      '</ram:SpecifiedLineTradeSettlement>',
      '</ram:IncludedSupplyChainTradeLineItem>',
    ].join(''),
  );

  // Remise globale ventilée par taux : écart entre la somme des lignes d'un taux et sa base taxable.
  const allowances = t.vatBreakdown.flatMap((v) => {
    const lineSum = s.items.filter((it) => it.vatRateBp === v.vatRateBp).reduce((sum, it) => sum + it.totalHtCents, 0);
    const discount = lineSum - v.baseCents;
    return discount > 0
      ? [
          '<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>' +
            `${el('ActualAmount', amount(discount))}<ram:Reason>Remise globale</ram:Reason>` +
            `<ram:CategoryTradeTax>${tax(v.vatRateBp, s)}</ram:CategoryTradeTax></ram:SpecifiedTradeAllowanceCharge>`,
        ]
      : [];
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"',
    ' xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"',
    ' xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"',
    ' xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">',
    `<rsm:ExchangedDocumentContext><ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>${billingMode(inv)}</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${FACTURX_PROFILE}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>`,
    '<rsm:ExchangedDocument>',
    el('ID', inv.reference),
    // 380 : facture commerciale ; 381 : avoir.
    `<ram:TypeCode>${inv.kind === 'CREDIT_NOTE' ? 381 : 380}</ram:TypeCode>`,
    `<ram:IssueDateTime>${date102(inv.issuedAt)}</ram:IssueDateTime>`,
    `<ram:IncludedNote>${el('Content', s.title)}</ram:IncludedNote>`,
    // Cadre de l'opération (BR-FR-20) : B2B impose le SIREN et l'adresse 0225 de l'acheteur (BR-FR-11, BR-FR-21).
    `<ram:IncludedNote><ram:Content>${professional ? 'B2B' : 'B2C'}</ram:Content><ram:SubjectCode>BAR</ram:SubjectCode></ram:IncludedNote>`,
    // Mentions de règlement codées (BR-FR-05), mêmes textes que le pied de page du PDF ; reprises sur l'avoir.
    ...paymentTerms(s).map((t) => `<ram:IncludedNote>${el('Content', t.text)}<ram:SubjectCode>${t.code}</ram:SubjectCode></ram:IncludedNote>`),
    '</rsm:ExchangedDocument>',
    '<rsm:SupplyChainTradeTransaction>',
    ...lines,
    '<ram:ApplicableHeaderTradeAgreement>',
    party('SellerTradeParty', s.organization),
    party('BuyerTradeParty', professional ? s.client : { name: s.client.name, address: s.client.address }),
    '</ram:ApplicableHeaderTradeAgreement>',
    '<ram:ApplicableHeaderTradeDelivery/>',
    '<ram:ApplicableHeaderTradeSettlement>',
    '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>',
    // Virement SEPA (58) vers le compte du vendeur : IBAN BT-84, BIC BT-86. Sans objet sur un avoir.
    s.organization.iban && inv.kind !== 'CREDIT_NOTE'
      ? `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount>${el('IBANID', s.organization.iban)}</ram:PayeePartyCreditorFinancialAccount>` +
        (s.organization.bic ? `<ram:PayeeSpecifiedCreditorFinancialInstitution>${el('BICID', s.organization.bic)}</ram:PayeeSpecifiedCreditorFinancialInstitution>` : '') +
        '</ram:SpecifiedTradeSettlementPaymentMeans>'
      : '',
    ...t.vatBreakdown.map((v) => `<ram:ApplicableTradeTax>${tax(v.vatRateBp, s, { base: v.baseCents, vat: v.vatCents })}</ram:ApplicableTradeTax>`),
    ...allowances,
    inv.dueAt ? `<ram:SpecifiedTradePaymentTerms><ram:DueDateDateTime>${date102(inv.dueAt)}</ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>` : '',
    '<ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
    el('LineTotalAmount', amount(t.subtotalHtCents)),
    t.globalDiscountCents ? el('AllowanceTotalAmount', amount(t.globalDiscountCents)) : '',
    el('TaxBasisTotalAmount', amount(t.totalHtCents)),
    `<ram:TaxTotalAmount currencyID="EUR">${amount(t.totalVatCents)}</ram:TaxTotalAmount>`,
    el('GrandTotalAmount', amount(t.totalTtcCents)),
    inv.depositPaidCents ? el('TotalPrepaidAmount', amount(inv.depositPaidCents)) : '',
    el('DuePayableAmount', amount(inv.amountDueCents)),
    '</ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
    inv.creditedReference ? `<ram:InvoiceReferencedDocument>${el('IssuerAssignedID', inv.creditedReference)}</ram:InvoiceReferencedDocument>` : '',
    '</ram:ApplicableHeaderTradeSettlement>',
    '</rsm:SupplyChainTradeTransaction>',
    '</rsm:CrossIndustryInvoice>',
  ].join('\n');
}

/** Schéma d'extension XMP Factur-X exigé par PDF/A-3 pour déclarer la pièce jointe (Factur-X 1.0, annexe A). */
export const facturXmp = () => `
<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
  <fx:DocumentType>INVOICE</fx:DocumentType>
  <fx:DocumentFileName>${FACTURX_FILENAME}</fx:DocumentFileName>
  <fx:Version>1.0</fx:Version>
  <fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>
</rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
  <pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">
    <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
    <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
    <pdfaSchema:prefix>fx</pdfaSchema:prefix>
    <pdfaSchema:property><rdf:Seq>
${['DocumentFileName:The name of the embedded XML document', 'DocumentType:The type of the hybrid document in capital letters, e.g. INVOICE or ORDER', 'Version:The actual version of the standard applying to the embedded XML document', 'ConformanceLevel:The conformance level of the embedded XML document']
  .map((p) => {
    const [name, description] = p.split(':');
    return `      <rdf:li rdf:parseType="Resource"><pdfaProperty:name>${name}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${description}</pdfaProperty:description></rdf:li>`;
  })
  .join('\n')}
    </rdf:Seq></pdfaSchema:property>
  </rdf:li></rdf:Bag></pdfaExtension:schemas>
</rdf:Description>`;
