import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  computeQuoteTotals,
  InvalidQuoteTransitionError,
  transitionQuote,
  type ChangeQuoteStatusInput,
  type CreateQuoteInput,
  type QuoteItemInput,
  type QuoteStatus,
  type RecordDepositInput,
  type UpdateQuoteInput,
} from '@chantierflow/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { buildSnapshot, snapshotQuoteInclude } from '../common/pdf/commercial-document.js';
import { eur, loadLogo, renderCommercialPdf } from '../common/pdf/commercial-document.pdf.js';
import { StorageDisk } from '@nestjs/storage';
import { PrismaService } from '../prisma/prisma.service.js';

const clientSelect = { select: { id: true, name: true } };

export const quoteStatusLabels: Record<QuoteStatus, string> = {
  DRAFT: 'Brouillon',
  SENT: 'Envoyé',
  SIGNED: 'Signé',
  DEPOSIT_PAID: 'Acompte payé',
  IN_PROGRESS: 'Chantier en cours',
  INVOICED: 'Facturé',
  PAID: 'Payé',
  DECLINED: 'Refusé',
  CANCELLED: 'Annulé',
};

const statusTimestamps: Partial<Record<QuoteStatus, 'sentAt' | 'signedAt' | 'declinedAt'>> = {
  SENT: 'sentAt',
  SIGNED: 'signedAt',
  DECLINED: 'declinedAt',
};

const asConflict = (e: unknown): never => {
  if (e instanceof InvalidQuoteTransitionError) throw new ConflictException(e.message);
  throw e;
};

/** Montants recalculés serveur + lignes prêtes à insérer ; les montants envoyés par le client sont ignorés. */
function priceQuote(items: QuoteItemInput[], globalDiscountBp: number, depositRateBp: number) {
  const totals = computeQuoteTotals({ items, globalDiscountBp, depositRateBp });
  return {
    amounts: {
      subtotalHtCents: totals.subtotalHtCents,
      totalHtCents: totals.totalHtCents,
      totalVatCents: totals.totalVatCents,
      totalTtcCents: totals.totalTtcCents,
      depositCents: totals.depositCents,
    },
    items: items.map((item, position) => ({
      type: item.type,
      label: item.label,
      quantityMilli: item.quantityMilli,
      unitPriceCents: item.unitPriceCents,
      vatRateBp: item.vatRateBp,
      discountBp: item.discountBp ?? 0,
      totalHtCents: totals.lineTotalsHtCents[position],
      position,
    })),
  };
}

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disk: StorageDisk,
  ) {}

  list(organizationId: string) {
    return this.prisma.quote.findMany({ where: { organizationId }, include: { client: clientSelect }, orderBy: { createdAt: 'desc' } });
  }

  async get(organizationId: string, id: string) {
    const quote = await this.prisma.quote.findFirst({
      where: { id, organizationId },
      include: { client: clientSelect, items: { orderBy: { position: 'asc' } } },
    });
    if (!quote) throw new NotFoundException();
    return quote;
  }

  async create(organizationId: string, input: CreateQuoteInput) {
    await this.assertClient(organizationId, input.clientId);
    const { globalDiscountBp, depositRateBp } = input;
    const { amounts, items } = priceQuote(input.items, globalDiscountBp, depositRateBp);
    const quote = await this.prisma.quote.create({
      data: {
        organizationId,
        clientId: input.clientId,
        title: input.title,
        validUntil: input.validUntil,
        globalDiscountBp,
        depositRateBp,
        ...amounts,
        items: { create: items },
      },
    });
    return this.get(organizationId, quote.id);
  }

  async update(organizationId: string, id: string, input: UpdateQuoteInput) {
    if (input.clientId) await this.assertClient(organizationId, input.clientId);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.quote.findFirst({ where: { id, organizationId }, include: { items: { orderBy: { position: 'asc' } } } });
      if (!current) throw new NotFoundException();
      if (current.status !== 'DRAFT') throw new ConflictException(`Seul un devis en brouillon est modifiable (statut actuel : ${current.status})`);
      if (!(input.items ?? current.items).length) throw new BadRequestException('Le devis doit contenir au moins une ligne');
      const globalDiscountBp = input.globalDiscountBp ?? current.globalDiscountBp;
      const depositRateBp = input.depositRateBp ?? current.depositRateBp;
      const { amounts, items } = priceQuote(input.items ?? current.items, globalDiscountBp, depositRateBp);

      const data: Prisma.QuoteUncheckedUpdateManyInput = {
        clientId: input.clientId,
        title: input.title,
        validUntil: input.validUntil,
        globalDiscountBp,
        depositRateBp,
        ...amounts,
      };
      // Le filtre sur DRAFT verrouille la ligne : un changement de statut concurrent attend ou fait échouer la mise à jour.
      const { count } = await tx.quote.updateMany({ where: { id, organizationId, status: 'DRAFT' }, data });
      if (!count) throw new ConflictException('Le devis a changé de statut entre-temps, réessayez');
      if (input.items) {
        await tx.quoteItem.deleteMany({ where: { quoteId: id } });
        await tx.quoteItem.createMany({ data: items.map((item) => ({ ...item, quoteId: id })) });
      }
    });
    return this.get(organizationId, id);
  }

  /** IN_PROGRESS crée aussi l'intervention du chantier, dans la même transaction, si elle n'existe pas encore. */
  async changeStatus(organizationId: string, id: string, { status }: ChangeQuoteStatusInput) {
    const quote = await this.get(organizationId, id);
    try {
      transitionQuote(quote.status, status, quote);
    } catch (e) {
      asConflict(e);
    }
    const stamp = statusTimestamps[status];
    await this.prisma.$transaction(async (tx) => {
      // Le filtre sur le statut lu verrouille la ligne : un seul changement concurrent aboutit.
      const { count } = await tx.quote.updateMany({
        where: { id, organizationId, status: quote.status },
        data: { status, ...(stamp && { [stamp]: new Date() }) },
      });
      if (!count) throw new ConflictException('Le devis a été modifié entre-temps, réessayez');
      if (status === 'IN_PROGRESS' && !(await tx.intervention.count({ where: { quoteId: id, organizationId } }))) {
        const now = new Date();
        await tx.intervention.create({ data: { organizationId, clientId: quote.clientId, quoteId: id, scheduledAt: now, startedAt: now } });
      }
    });
    return this.get(organizationId, id);
  }

  /**
   * Encaissement manuel de l'acompte (virement, chèque, espèces) : SIGNED -> DEPOSIT_PAID avec sa trace.
   * Idempotent : un acompte déjà enregistré (manuellement ou par Stripe) renvoie le devis sans rien changer.
   */
  async recordDeposit(organizationId: string, id: string, { method, paidAt, reference }: RecordDepositInput) {
    const quote = await this.get(organizationId, id);
    if (quote.depositPaidAt) return quote;
    try {
      transitionQuote(quote.status, 'DEPOSIT_PAID', quote);
    } catch (e) {
      asConflict(e);
    }
    const { count } = await this.prisma.quote.updateMany({
      where: { id, organizationId, status: 'SIGNED', depositPaidAt: null },
      data: { status: 'DEPOSIT_PAID', depositPaidAt: paidAt ?? new Date(), depositMethod: method, depositReference: reference || null },
    });
    const current = await this.get(organizationId, id);
    // Perdu contre un webhook Stripe ou un double clic : l'acompte est bien enregistré, c'est le résultat attendu.
    if (!count && !current.depositPaidAt) throw new ConflictException('Le devis a été modifié entre-temps, réessayez');
    return current;
  }

  /** Copie un devis (quel que soit son statut) en nouveau brouillon, sans date de validité ni trace de cycle de vie. */
  async duplicate(organizationId: string, id: string) {
    const source = await this.get(organizationId, id);
    return this.create(organizationId, {
      clientId: source.clientId,
      title: `${source.title} (copie)`.slice(0, 200),
      globalDiscountBp: source.globalDiscountBp,
      depositRateBp: source.depositRateBp,
      items: source.items,
    });
  }

  /** Seul un brouillon se supprime : un devis envoyé reste tracé (refusé ou annulé). */
  async remove(organizationId: string, id: string) {
    const { count } = await this.prisma.quote.deleteMany({ where: { id, organizationId, status: 'DRAFT' } });
    if (count) return;
    await this.get(organizationId, id); // 404 s'il n'existe pas
    throw new ConflictException('Seul un devis en brouillon peut être supprimé ; annulez-le plutôt');
  }

  async pdf(organizationId: string, id: string) {
    const quote = await this.prisma.quote.findFirst({ where: { id, organizationId }, include: snapshotQuoteInclude });
    if (!quote) throw new NotFoundException();
    if (!quote.items.length) throw new ConflictException('Un devis sans ligne ne peut pas être imprimé');
    const reference = `DEV-${quote.createdAt.getFullYear()}-${quote.id.slice(0, 8).toUpperCase()}`;
    const deposit = quote.depositCents
      ? `Acompte de ${quote.depositRateBp / 100} % à la signature : ${eur(quote.depositCents)}${quote.depositPaidAt ? ' (versé)' : ''}.`
      : 'Aucun acompte demandé.';
    const buffer = await renderCommercialPdf(buildSnapshot(quote), {
      kind: 'Devis',
      logo: await loadLogo(this.disk, quote.organization.logoKey),
      reference,
      date: quote.createdAt,
      status: quoteStatusLabels[quote.status],
      paymentLines: [deposit, ...(quote.validUntil ? [`Devis valable jusqu'au ${quote.validUntil.toLocaleDateString('fr-FR')}.`] : [])],
    });
    return { buffer, filename: `${reference}.pdf` };
  }

  private async assertClient(organizationId: string, clientId: string) {
    const client = await this.prisma.client.findFirst({ where: { id: clientId, organizationId }, select: { id: true } });
    if (!client) throw new BadRequestException('Client inconnu');
  }
}
