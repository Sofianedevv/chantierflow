import { StreamableFile } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { CommercialDocumentSnapshot } from './commercial-document.js';

export interface PdfHeader {
  kind: 'Devis' | 'Facture' | 'Avoir';
  reference: string;
  date: Date;
  status: string;
  /** Mentions de paiement (acompte, reste dû…), affichées sous le récapitulatif. */
  paymentLines: string[];
  /** Facture : date d'échéance du règlement. */
  dueDate?: Date | null;
}

// Les polices standard PDF sont en WinAnsi : Intl insère des espaces fines insécables (U+202F) absentes de ce jeu.
export const winAnsi = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');
const eurFormat = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
export const eur = (cents: number) => winAnsi(eurFormat.format(cents / 100));
const pct = (bp: number) => `${winAnsi((bp / 100).toLocaleString('fr-FR'))} %`;
const qty = (milli: number) => winAnsi((milli / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 3 }));
const day = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });

/** Mentions légales du pied de page : TVA en franchise, assurance décennale, et pour une facture les conditions de règlement. */
export function legalMentions(s: CommercialDocumentSnapshot, h: Pick<PdfHeader, 'kind' | 'dueDate'>): string[] {
  const o = s.organization;
  const lines: string[] = [];
  if (o.vatExempt && s.totals.totalVatCents === 0) lines.push('TVA non applicable, art. 293 B du CGI.');
  if (o.decennialInsurer && o.decennialPolicyNumber) {
    lines.push(
      `Assurance responsabilité civile décennale : ${o.decennialInsurer}, contrat n° ${o.decennialPolicyNumber}` +
        (o.decennialCoverageZone ? `, couverture géographique : ${o.decennialCoverageZone}.` : '.'),
    );
  }
  if (h.kind === 'Facture') {
    // Snapshots antérieurs sans type : le SIRET n'est conservé que pour un professionnel.
    const professional = (s.client.type ?? (s.client.siret ? 'COMPANY' : 'INDIVIDUAL')) === 'COMPANY';
    if (h.dueDate) lines.push(`Date d'échéance du règlement : ${day(h.dueDate)}.`);
    lines.push('Pas d’escompte pour règlement anticipé.');
    lines.push(
      'En cas de retard de paiement, des pénalités sont exigibles dès le jour suivant la date d’échéance, ' +
        (professional
          ? 'au taux d’intérêt appliqué par la BCE à son opération de refinancement la plus récente majoré de 10 points.'
          : 'au taux de l’intérêt légal en vigueur.'),
    );
    if (professional) {
      lines.push('Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € (art. L441-10 du Code de commerce).');
    }
  }
  return lines;
}

const bold = (text: string) => ({ text, font: { src: 'Helvetica-Bold' } });
const right = (text: string, isBold = false) => ({ text, align: { x: 'right' as const }, ...(isBold && { font: { src: 'Helvetica-Bold' } }) });

/** Rend un devis ou une facture en PDF A4 (pdfkit, polices standard, sans fichier externe). */
export function renderCommercialPdf(s: CommercialDocumentSnapshot, h: PdfHeader): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${h.kind} ${h.reference}`, Author: s.organization.name } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const top = doc.y;
  const o = s.organization;
  doc.font('Helvetica-Bold').fontSize(18).text(o.name, { width: 240 });
  doc.font('Helvetica').fontSize(9).fillColor('#555555');
  for (const line of [o.legalForm, o.address, o.siret && `SIRET ${o.siret}`, o.vatNumber && `TVA intracommunautaire ${o.vatNumber}`]) {
    if (line) doc.text(line, { width: 240 });
  }
  const headerBottom = doc.y;
  doc.fillColor('black');

  doc.font('Helvetica-Bold').fontSize(16).text(`${h.kind} ${h.reference}`, 300, top, { width: 245, align: 'right' });
  doc.font('Helvetica').fontSize(10)
    .text(`Date : ${day(h.date)}`, { width: 245, align: 'right' })
    .text(`Statut : ${h.status}`, { width: 245, align: 'right' });

  doc.x = 300;
  doc.y = Math.max(doc.y, top + 60) + 10;
  const clientTop = doc.y;
  doc.font('Helvetica-Bold').text('Client', { width: 245 }).font('Helvetica');
  for (const line of [s.client.name, s.client.siret && `SIRET ${s.client.siret}`, s.client.address, s.client.email, s.client.phone]) if (line) doc.text(line, { width: 245 });

  doc.x = 50;
  // Bloc entreprise plus haut que le bloc client : l'objet passe dessous.
  if (headerBottom > clientTop) doc.y = Math.max(doc.y, headerBottom);
  doc.moveDown(1.5).font('Helvetica-Bold').fontSize(11).text(`Objet : ${s.title}`).moveDown(0.5);
  doc.font('Helvetica').fontSize(9);

  const header = ['Désignation', 'Qté', 'PU HT', 'Remise', 'TVA', 'Total HT'].map((t, i) => (i ? right(t, true) : bold(t)));
  doc.table({
    columnStyles: ['*', 45, 70, 45, 45, 75],
    defaultStyle: { border: { bottom: 0.5 }, borderColor: '#bbbbbb', padding: 4 },
    rowStyles: (i) => (i === 0 ? { backgroundColor: '#eeeeee' } : undefined),
    data: [
      header,
      ...s.items.map((it) => [
        `${it.label}${it.type === 'LABOR' ? ' (main-d’œuvre)' : ''}`,
        right(qty(it.quantityMilli)),
        right(eur(it.unitPriceCents)),
        right(it.discountBp ? pct(it.discountBp) : '-'),
        right(pct(it.vatRateBp)),
        right(eur(it.totalHtCents)),
      ]),
    ],
  });

  const t = s.totals;
  const summary: [string, string][] = [['Sous-total HT', eur(t.subtotalHtCents)]];
  if (t.globalDiscountCents) summary.push(['Remise globale', `- ${eur(t.globalDiscountCents)}`]);
  summary.push(['Total HT', eur(t.totalHtCents)]);
  for (const v of t.vatBreakdown) summary.push([`TVA ${pct(v.vatRateBp)} sur ${eur(v.baseCents)}`, eur(v.vatCents)]);
  // Espace insécable : pdfkit coupe un libellé gras aligné à gauche au premier espace (mesuré en police normale).
  summary.push(['Total' + String.fromCharCode(0xa0) + 'TTC', eur(t.totalTtcCents)]);

  doc.moveDown();
  doc.table({
    position: { x: 300 },
    maxWidth: 245,
    columnStyles: ['*', 90],
    defaultStyle: { border: 0, padding: 3 },
    data: summary.map(([label, value], i) => (i === summary.length - 1 ? [bold(label), right(value, true)] : [label, right(value)])),
  });

  doc.x = 50;
  doc.moveDown().fontSize(10);
  for (const line of h.paymentLines) doc.text(winAnsi(line));

  // Pied de page du dernier feuillet, sur une nouvelle page s'il ne tient pas sous le contenu.
  const mentions = winAnsi(legalMentions(s, h).join('\n'));
  if (mentions) {
    doc.fontSize(8).fillColor('#555555');
    const height = doc.heightOfString(mentions, { width: 495 });
    if (doc.y + 24 + height > doc.page.maxY()) doc.addPage();
    // Marge de 2 pt : pdfkit change de page si la dernière ligne touche maxY.
    const y = doc.page.maxY() - height - 2;
    doc.moveTo(50, y - 8).lineTo(545, y - 8).lineWidth(0.5).strokeColor('#bbbbbb').stroke();
    doc.text(mentions, 50, y, { width: 495 });
  }
  doc.end();
  return done;
}

export const pdfFile = ({ buffer, filename }: { buffer: Buffer; filename: string }) =>
  new StreamableFile(buffer, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
