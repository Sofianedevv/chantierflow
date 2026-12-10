import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  eInvoiceOperation,
  formatInvoiceNumber,
  InvalidQuoteTransitionError,
  transitionQuote,
  type InvoiceKind,
  type MarkInvoicePaidInput,
} from '@telio/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { renderTelioEmail } from '../common/mail/mail-template.js';
import { MailService } from '../common/mail/mail.service.js';
import { buildSnapshot, snapshotQuoteInclude, type CommercialDocumentSnapshot } from '../common/pdf/commercial-document.js';
import { eur, loadLogo, renderCommercialPdf } from '../common/pdf/commercial-document.pdf.js';
import { StorageDisk } from '@nestjs/storage';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { EInvoicingPlatformAdapter } from './e-invoicing-platform.adapter.js';
import { buildFacturXml, FACTURX_FILENAME, facturXmp } from './factur-x.js';

const quoteSelect = { select: { id: true, title: true, client: { select: { id: true, name: true } } } };

const withReference = <T extends { number: number; issuedAt: Date; kind: InvoiceKind }>(invoice: T) => ({
  ...invoice,
  reference: formatInvoiceNumber(invoice.number, invoice.issuedAt, invoice.kind),
});

const day = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const pdfStatus = { UNPAID: 'À payer', PAID: 'Payée', CANCELLED: 'Annulée par avoir' } as const;

@Injectable()
export class InvoicesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvoicesService.name);
  private syncTimer?: NodeJS.Timeout;
  private syncing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly platform: EInvoicingPlatformAdapter,
    private readonly disk: StorageDisk,
  ) {}

  // shortcut: relevé périodique des statuts (un appel par facture en cours, chaque minute) ; passer aux webhooks B2Brouter quand l'API sera exposée publiquement.
  onModuleInit() {
    if (this.platform.status) this.syncTimer = setInterval(() => void this.syncEInvoiceStatuses(), 60_000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.syncTimer);
  }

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
      ...renderTelioEmail({
        badge: 'Relance de paiement',
        title: `Facture ${reference}`,
        greeting: `Bonjour ${client.name},`,
        paragraphs: [
          `Sauf erreur de notre part, la facture ${reference} (« ${invoice.quote.title} ») d'un montant de ${eur(invoice.amountDueCents)} ` +
            (invoice.dueAt ? `${overdue ? 'était' : 'est'} payable avant le ${day(invoice.dueAt)}` : 'reste à régler') +
            ' et nous n’avons pas encore reçu son règlement.',
        ],
        notes: ['Si le paiement a été effectué entre-temps, merci de ne pas tenir compte de ce message.'],
        signature: invoice.organization.name,
      }),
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
            // Un avoir B2B se dépose sur la PA comme la facture qu'il annule.
            eInvoiceStatus: invoice.eInvoiceStatus === 'NOT_APPLICABLE' ? 'NOT_APPLICABLE' : 'READY',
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
        // Facture B2B déposée sur la Plateforme Agréée : le SIREN du vendeur y est obligatoire (BR-FR-10) et le snapshot est figé.
        if (eInvoiceOperation(quote.client.type) === 'B2B' && !quote.organization.siret) {
          throw new ConflictException("Renseignez le SIRET de votre entreprise dans les paramètres avant de facturer un professionnel (obligatoire en facturation électronique)");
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
            dueAt: new Date(issuedAt.getTime() + quote.organization.paymentTermDays * 86_400_000),
            eInvoiceStatus: eInvoiceOperation(quote.client.type) === 'B2B' ? 'READY' : 'NOT_APPLICABLE',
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

  /** Facture, référence affichée et XML Factur-X (CII EN 16931) construits depuis le snapshot figé. */
  private async loadFacturX(organizationId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, organizationId },
      include: { creditedInvoice: { select: { number: true, issuedAt: true } } },
    });
    if (!invoice) throw new NotFoundException();
    const snapshot = invoice.snapshot as unknown as CommercialDocumentSnapshot;
    const reference = formatInvoiceNumber(invoice.number, invoice.issuedAt, invoice.kind);
    const credited = invoice.creditedInvoice;
    const creditedReference = credited ? formatInvoiceNumber(credited.number, credited.issuedAt) : undefined;
    const xml = buildFacturXml({ ...invoice, snapshot, reference, creditedReference });
    return { invoice, snapshot, reference, creditedReference, xml };
  }

  async facturXml(organizationId: string, id: string) {
    const { xml, reference } = await this.loadFacturX(organizationId, id);
    return { xml, filename: `${reference}-${FACTURX_FILENAME}` };
  }

  /** PDF/A-3 Factur-X : le rendu lisible, avec factur-x.xml en pièce jointe (relation Alternative, profil EN 16931). */
  async pdf(organizationId: string, id: string) {
    const { invoice, snapshot, reference, creditedReference, xml } = await this.loadFacturX(organizationId, id);
    const credited = invoice.creditedInvoice;
    const header = credited
      ? {
          kind: 'Avoir' as const,
          status: 'Imputé',
          paymentLines: [
            `Annule intégralement la facture ${creditedReference} du ${day(credited.issuedAt)}.`,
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
    const buffer = await renderCommercialPdf(
      snapshot,
      { ...header, reference, date: invoice.issuedAt, logo: await loadLogo(this.disk, snapshot.organization.logoKey) },
      { name: FACTURX_FILENAME, content: xml, relationship: 'Alternative', xmp: facturXmp() },
    );
    return { buffer, filename: `${reference}.pdf`, invoice, snapshot, reference };
  }

  /** Dépose la facture B2B (PDF Factur-X) sur la Plateforme Agréée et trace l'identifiant de flux renvoyé. */
  async submitToPlatform(organizationId: string, id: string) {
    const { buffer, invoice, snapshot, reference } = await this.pdf(organizationId, id);
    if (invoice.eInvoiceStatus === 'NOT_APPLICABLE') throw new ConflictException('Facture à un particulier (B2C) : pas de dépôt sur la Plateforme Agréée');
    if (invoice.eInvoiceStatus !== 'READY') throw new ConflictException('Facture déjà transmise à la Plateforme Agréée');
    const receipt = await this.platform.submit({
      reference,
      operation: 'B2B',
      sellerSiret: snapshot.organization.siret,
      buyerSiret: snapshot.client.siret ?? null,
      pdf: buffer,
    });
    const { count } = await this.prisma.invoice.updateMany({
      where: { id, organizationId, eInvoiceStatus: 'READY' },
      data: { eInvoiceStatus: receipt.status, eInvoiceFlowId: receipt.flowId, eInvoiceSubmittedAt: new Date() },
    });
    // Double clic : l'autre requête a déjà enregistré son dépôt.
    if (!count) throw new ConflictException('La facture a été transmise entre-temps, rechargez la page');
    return this.get(organizationId, id);
  }

  /** Reporte sur les factures en cours (déposées, en litige) les statuts que la PA reçoit du client : approuvée, refusée, erreur… */
  async syncEInvoiceStatuses() {
    if (!this.platform.status || this.syncing) return;
    this.syncing = true;
    try {
      const pending = await this.prisma.invoice.findMany({
        where: { eInvoiceStatus: { in: ['SUBMITTED', 'ACCEPTED', 'DISPUTED'] }, eInvoiceFlowId: { not: null } },
        select: { id: true, eInvoiceFlowId: true, eInvoiceStatus: true, eInvoiceStatusReason: true },
      });
      for (const invoice of pending) {
        const update = await this.platform.status(invoice.eInvoiceFlowId!);
        if (!update || (update.status === invoice.eInvoiceStatus && update.reason === invoice.eInvoiceStatusReason)) continue;
        await this.prisma.invoice.update({ where: { id: invoice.id }, data: { eInvoiceStatus: update.status, eInvoiceStatusReason: update.reason } });
      }
    } catch (error) {
      this.logger.error('Relevé des statuts de la Plateforme Agréée impossible', error);
    } finally {
      this.syncing = false;
    }
  }
}
