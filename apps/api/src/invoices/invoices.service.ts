import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  formatInvoiceNumber,
  InvalidQuoteTransitionError,
  transitionQuote,
  type InvoiceKind,
  type MarkInvoicePaidInput,
} from '@chantierflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../common/mail/mail.service.js';
import { buildSnapshot, snapshotQuoteInclude, type CommercialDocumentSnapshot } from '../common/pdf/commercial-document.js';
import { eur, renderCommercialPdf } from '../common/pdf/commercial-document.pdf.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';

const quoteSelect = { select: { id: true, title: true, client: { select: { id: true, name: true } } } };
const PAYMENT_TERM_DAYS = 30;

const withReference = <T extends { number: number; issuedAt: Date; kind: InvoiceKind }>(invoice: T) => ({
  ...invoice,
  reference: formatInvoiceNumber(invoice.number, invoice.issuedAt, invoice.kind),
});

const day = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const pdfStatus = { UNPAID: 'À payer', PAID: 'Payée', CANCELLED: 'Annulée par avoir' } as const;

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async list(organizationId: string) {
    const invoices = await this.prisma.invoice.findMany({
      where: { organizationId },
      include: { quote: quoteSelect },
      omit: { snapshot: true },
      orderBy: { number: 'desc' },
    });
    return invoices.map(withReference);
  }

  async get(organizationId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, organizationId }, include: { quote: quoteSelect }, omit: { snapshot: true } });
    if (!invoice) throw new NotFoundException();
    return withReference(invoice);
  }

  /**
   * Encaissement d'une facture : UNPAID -> PAID avec mode, date et référence, et devis INVOICED -> PAID.
   * Idempotent : une facture déjà payée est renvoyée telle quelle.
   */
  async markPaid(organizationId: string, id: string, { method, paidAt, reference }: MarkInvoicePaidInput) {
    await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({ where: { id, organizationId }, select: { kind: true, status: true, quoteId: true } });
      if (!invoice) throw new NotFoundException();
      if (invoice.kind === 'INVOICE' && invoice.status === 'PAID') return;
      if (invoice.kind !== 'INVOICE' || invoice.status !== 'UNPAID') throw new ConflictException('Seule une facture à encaisser peut être marquée payée');
      const { count } = await tx.invoice.updateMany({
        where: { id, organizationId, status: 'UNPAID' },
        data: { status: 'PAID', paidAt: paidAt ?? new Date(), paymentMethod: method, paymentReference: reference || null },
      });
      // Perdu contre un double clic : l'autre requête a encaissé (ou annulé) la facture.
      if (!count) throw new ConflictException('La facture a été modifiée entre-temps, rechargez la page');
      await tx.quote.updateMany({ where: { id: invoice.quoteId, organizationId, status: 'INVOICED' }, data: { status: 'PAID' } });
    });
    return this.get(organizationId, id);
  }

  /** Envoie une relance de paiement au client et la trace sur la facture (seulement si l'email est parti). */
  async remind(organizationId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, organizationId },
      select: {
        kind: true, status: true, number: true, issuedAt: true, dueAt: true, amountDueCents: true,
        organization: { select: { name: true } },
        quote: { select: { title: true, client: { select: { name: true, email: true } } } },
      },
    });
    if (!invoice) throw new NotFoundException();
    if (invoice.kind !== 'INVOICE' || invoice.status !== 'UNPAID') throw new ConflictException('Seule une facture à encaisser peut être relancée');
    const { client } = invoice.quote;
    if (!client.email) throw new ConflictException("Ce client n'a pas d'adresse email : ajoutez-la sur sa fiche");

    const reference = formatInvoiceNumber(invoice.number, invoice.issuedAt);
    const overdue = invoice.dueAt && invoice.dueAt < new Date();
    const sent = await this.mail.send({
      to: client.email,
      subject: `Relance : facture ${reference} - ${invoice.organization.name}`,
      text: [
        `Bonjour ${client.name},`,
        '',
        `Sauf erreur de notre part, la facture ${reference} (« ${invoice.quote.title} ») d'un montant de ${eur(invoice.amountDueCents)} ` +
          (invoice.dueAt ? `${overdue ? 'était' : 'est'} payable avant le ${day(invoice.dueAt)}` : 'reste à régler') +
          ' et nous n’avons pas encore reçu son règlement.',
        '',
        'Si le paiement a été effectué entre-temps, merci de ne pas tenir compte de ce message.',
        '',
        invoice.organization.name,
      ].join('\n'),
    });
    if (!sent) throw new ServiceUnavailableException("La relance n'a pas pu être envoyée, réessayez plus tard");
    await this.prisma.invoice.update({ where: { id }, data: { reminderCount: { increment: 1 }, lastReminderAt: new Date() } });
    return this.get(organizationId, id);
  }

  /**
   * Annule une facture non encaissée par un avoir (série AV-…) qui en reprend le contenu figé, en une transaction.
   * La facture passe à CANCELLED sans être supprimée, et le devis redevient facturable à l'étape où il était.
   */
  async createCreditNote(organizationId: string, id: string) {
    try {
      const creditNote = await this.prisma.$transaction(async (tx) => {
        const invoice = await tx.invoice.findFirst({ where: { id, organizationId } });
        if (!invoice) throw new NotFoundException();
        if (invoice.kind !== 'INVOICE' || invoice.status !== 'UNPAID') {
          throw new ConflictException('Seule une facture émise et non encaissée peut être annulée par un avoir');
        }
        const { count } = await tx.invoice.updateMany({ where: { id, organizationId, status: 'UNPAID' }, data: { status: 'CANCELLED' } });
        if (!count) throw new ConflictException('La facture a été modifiée entre-temps, rechargez la page');

        const quote = await tx.quote.findFirstOrThrow({ where: { id: invoice.quoteId, organizationId }, select: { depositPaidAt: true } });
        const started = await tx.intervention.count({ where: { quoteId: invoice.quoteId, organizationId } });
        await tx.quote.updateMany({
          where: { id: invoice.quoteId, organizationId, status: 'INVOICED' },
          data: { status: started ? 'IN_PROGRESS' : quote.depositPaidAt ? 'DEPOSIT_PAID' : 'SIGNED' },
        });

        const { creditNoteSequence } = await tx.organization.update({
          where: { id: organizationId },
          data: { creditNoteSequence: { increment: 1 } },
          select: { creditNoteSequence: true },
        });
        const issuedAt = new Date();
        return tx.invoice.create({
          data: {
            organizationId,
            quoteId: invoice.quoteId,
            kind: 'CREDIT_NOTE',
            creditedInvoiceId: invoice.id,
            number: creditNoteSequence,
            // Imputé en totalité sur la facture qu'il annule : soldé dès l'émission.
            status: 'PAID',
            paidAt: issuedAt,
            totalHtCents: invoice.totalHtCents,
            totalVatCents: invoice.totalVatCents,
            totalTtcCents: invoice.totalTtcCents,
            depositPaidCents: invoice.depositPaidCents,
            amountDueCents: invoice.amountDueCents,
            snapshot: invoice.snapshot as Prisma.InputJsonValue,
            issuedAt,
          },
          omit: { snapshot: true },
        });
      });
      return withReference(creditNote);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Cette facture a déjà un avoir');
      throw e;
    }
  }

  /**
   * Émet la facture d'un devis en une transaction : passage du devis à INVOICED, numéro séquentiel
   * de l'organisation et copie figée des montants et coordonnées. Tout ou rien.
   */
  async convertFromQuote(organizationId: string, quoteId: string) {
    try {
      const invoice = await this.prisma.$transaction(async (tx) => {
        const quote = await tx.quote.findFirst({ where: { id: quoteId, organizationId }, include: snapshotQuoteInclude });
        if (!quote) throw new NotFoundException();
        try {
          transitionQuote(quote.status, 'INVOICED', quote);
        } catch (e) {
          if (e instanceof InvalidQuoteTransitionError) throw new ConflictException(e.message);
          throw e;
        }
        // Verrouille le devis sur son statut lu : une conversion concurrente n'avance plus rien.
        const { count } = await tx.quote.updateMany({
          where: { id: quoteId, organizationId, status: quote.status },
          data: { status: 'INVOICED' },
        });
        if (!count) throw new ConflictException('Le devis a changé de statut entre-temps');

        // L'incrément verrouille la ligne de l'organisation jusqu'au commit : numérotation sans trou ni doublon.
        const { invoiceSequence } = await tx.organization.update({
          where: { id: organizationId },
          data: { invoiceSequence: { increment: 1 } },
          select: { invoiceSequence: true },
        });

        const snapshot = buildSnapshot(quote);
        const { totalHtCents, totalVatCents, totalTtcCents } = snapshot.totals;
        const depositPaidCents = quote.depositPaidAt ? quote.depositCents : 0;
        const issuedAt = new Date();
        return tx.invoice.create({
          data: {
            organizationId,
            quoteId,
            number: invoiceSequence,
            totalHtCents,
            totalVatCents,
            totalTtcCents,
            depositPaidCents,
            amountDueCents: totalTtcCents - depositPaidCents,
            snapshot: snapshot,
            issuedAt,
            dueAt: new Date(issuedAt.getTime() + PAYMENT_TERM_DAYS * 86_400_000),
          },
          omit: { snapshot: true },
        });
      });
      return withReference(invoice);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Conflit à l’émission de la facture (devis déjà facturé ou numéro pris), réessayez');
      throw e;
    }
  }

  async pdf(organizationId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, organizationId },
      include: { creditedInvoice: { select: { number: true, issuedAt: true } } },
    });
    if (!invoice) throw new NotFoundException();
    const reference = formatInvoiceNumber(invoice.number, invoice.issuedAt, invoice.kind);
    const credited = invoice.creditedInvoice;
    const header = credited
      ? {
          kind: 'Avoir' as const,
          status: 'Imputé',
          paymentLines: [
            `Annule intégralement la facture ${formatInvoiceNumber(credited.number, credited.issuedAt)} du ${day(credited.issuedAt)}.`,
            `Net à déduire : ${eur(invoice.amountDueCents)}.`,
          ],
        }
      : {
          kind: 'Facture' as const,
          status: pdfStatus[invoice.status],
          dueDate: invoice.dueAt,
          paymentLines: [
            ...(invoice.depositPaidCents ? [`Acompte déjà versé : ${eur(invoice.depositPaidCents)}.`] : []),
            `Net à payer : ${eur(invoice.amountDueCents)}${invoice.dueAt ? ` avant le ${day(invoice.dueAt)}` : ''}.`,
          ],
        };
    const buffer = await renderCommercialPdf(invoice.snapshot as unknown as CommercialDocumentSnapshot, {
      ...header,
      reference,
      date: invoice.issuedAt,
    });
    return { buffer, filename: `${reference}.pdf` };
  }
}
