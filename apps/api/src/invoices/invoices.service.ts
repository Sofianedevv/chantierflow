import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { formatInvoiceNumber, InvalidQuoteTransitionError, transitionQuote } from '@chantierflow/shared';
import { buildSnapshot, snapshotQuoteInclude, type CommercialDocumentSnapshot } from '../common/pdf/commercial-document.js';
import { eur, renderCommercialPdf } from '../common/pdf/commercial-document.pdf.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';

const quoteSelect = { select: { id: true, title: true, client: { select: { id: true, name: true } } } };
const PAYMENT_TERM_DAYS = 30;

const withReference = <T extends { number: number; issuedAt: Date }>(invoice: T) => ({
  ...invoice,
  reference: formatInvoiceNumber(invoice.number, invoice.issuedAt),
});

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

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
    const invoice = await this.prisma.invoice.findFirst({ where: { id, organizationId }, include: { quote: quoteSelect } });
    if (!invoice) throw new NotFoundException();
    return withReference(invoice);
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
    const invoice = await this.prisma.invoice.findFirst({ where: { id, organizationId } });
    if (!invoice) throw new NotFoundException();
    const reference = formatInvoiceNumber(invoice.number, invoice.issuedAt);
    const paymentLines = [
      ...(invoice.depositPaidCents ? [`Acompte déjà versé : ${eur(invoice.depositPaidCents)}.`] : []),
      `Net à payer : ${eur(invoice.amountDueCents)}${invoice.dueAt ? ` avant le ${invoice.dueAt.toLocaleDateString('fr-FR')}` : ''}.`,
    ];
    const buffer = await renderCommercialPdf(invoice.snapshot as unknown as CommercialDocumentSnapshot, {
      kind: 'Facture',
      reference,
      date: invoice.issuedAt,
      status: invoice.status === 'PAID' ? 'Payée' : 'À payer',
      paymentLines,
    });
    return { buffer, filename: `${reference}.pdf` };
  }
}
