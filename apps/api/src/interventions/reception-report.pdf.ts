import PDFDocument from 'pdfkit';
import { winAnsi } from '../common/pdf/commercial-document.pdf.js';

export interface ReceptionPdfData {
  organization: { name: string; siret: string | null };
  client: { name: string; address: string | null };
  quote: { title: string } | null;
  startedAt: Date | null;
  completedAt: Date | null;
  photos: { type: 'BEFORE' | 'AFTER' }[];
  reception: { reserves: string | null; clientSignerName: string; artisanName: string; signedAt: Date };
}

const stamp = (d: Date) => winAnsi(d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' }));
const day = (d: Date | null) => (d ? d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) : '-');

/** Procès-verbal de réception des travaux, A4 (pdfkit, polices standard). */
export function renderReceptionPdf(d: ReceptionPdfData): Promise<Buffer> {
  const r = d.reception;
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: 'Procès-verbal de réception', Author: d.organization.name } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  doc.font('Helvetica-Bold').fontSize(16).text(d.organization.name);
  if (d.organization.siret) doc.font('Helvetica').fontSize(9).fillColor('#555555').text(`SIRET ${d.organization.siret}`).fillColor('black');
  doc.moveDown(1.5).font('Helvetica-Bold').fontSize(18).text('Procès-verbal de réception des travaux', { align: 'center' });
  doc.moveDown(1.5).fontSize(10);

  const field = (label: string, value: string) => doc.font('Helvetica-Bold').text(`${label} : `, { continued: true }).font('Helvetica').text(winAnsi(value));
  field('Maître d’ouvrage (client)', d.client.name);
  if (d.client.address) field('Adresse du chantier', d.client.address);
  field('Travaux', d.quote?.title ?? 'Intervention');
  field('Début des travaux', day(d.startedAt));
  field('Fin des travaux', day(d.completedAt));
  field('Photos jointes au dossier', `${d.photos.filter((p) => p.type === 'BEFORE').length} avant, ${d.photos.filter((p) => p.type === 'AFTER').length} après`);

  doc.moveDown().font('Helvetica-Bold').fontSize(12).text('Décision du maître d’ouvrage').moveDown(0.3).font('Helvetica').fontSize(10);
  if (r.reserves) {
    doc.text('La réception est prononcée avec les réserves suivantes, que l’entreprise s’engage à lever :').moveDown(0.3);
    doc.text(winAnsi(r.reserves), { indent: 15 });
  } else {
    doc.text('La réception est prononcée sans réserve.');
  }

  doc.moveDown(2).font('Helvetica-Bold').fontSize(12).text('Signatures').moveDown(0.5).fontSize(10);
  const top = doc.y;
  doc.text('Pour le client', 50, top, { width: 230 }).font('Helvetica').text(winAnsi(r.clientSignerName), { width: 230 });
  doc.font('Helvetica-Bold').text(`Pour ${winAnsi(d.organization.name)}`, 310, top, { width: 235 }).font('Helvetica').text(winAnsi(r.artisanName), { width: 235 });
  doc.x = 50;
  doc.moveDown(1.5).fontSize(9).fillColor('#555555').text(`Signé électroniquement par les deux parties sur place, le ${stamp(r.signedAt)} (heure de Paris).`);
  doc.end();
  return done;
}
