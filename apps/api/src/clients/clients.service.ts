import { Injectable, NotFoundException } from '@nestjs/common';
import { formatInvoiceNumber, type ClientInput } from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const clientSelect = { id: true, type: true, name: true, email: true, phone: true, address: true, siret: true, eInvoiceAddress: true } as const;

/** Chaînes vides du formulaire -> null ; SIRET et adresse électronique ne sont conservés que pour un professionnel. */
const toData = (input: ClientInput) => ({
  type: input.type,
  name: input.name,
  email: input.email || null,
  phone: input.phone || null,
  address: input.address || null,
  siret: input.type === 'COMPANY' ? input.siret || null : null,
  eInvoiceAddress: input.type === 'COMPANY' ? input.eInvoiceAddress || null : null,
});

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.client.findMany({ where: { organizationId }, select: clientSelect, orderBy: { name: 'asc' } });
  }

  /** Fiche client : coordonnées et historique complet de ses devis et factures (avoirs compris). */
  async get(organizationId: string, id: string) {
    const client = await this.prisma.client.findFirst({
      where: { id, organizationId },
      select: {
        ...clientSelect,
        quotes: {
          select: {
            id: true,
            title: true,
            status: true,
            validUntil: true,
            totalTtcCents: true,
            createdAt: true,
            invoices: { omit: { snapshot: true }, orderBy: { issuedAt: 'asc' } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!client) throw new NotFoundException();
    // Même forme que GET /quotes et GET /invoices : le front réutilise ses tableaux.
    const { quotes, ...rest } = client;
    const ref = { id, name: rest.name };
    const invoices = quotes
      .flatMap((q) => q.invoices.map((i) => ({ ...i, reference: formatInvoiceNumber(i.number, i.issuedAt, i.kind), quote: { id: q.id, title: q.title, client: ref } })))
      .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    return { ...rest, quotes: quotes.map(({ invoices, ...q }) => ({ ...q, clientId: id, client: ref })), invoices };
  }

  create(organizationId: string, input: ClientInput) {
    return this.prisma.client.create({ data: { organizationId, ...toData(input) }, select: clientSelect });
  }

  async update(organizationId: string, id: string, input: ClientInput) {
    const { count } = await this.prisma.client.updateMany({ where: { id, organizationId }, data: toData(input) });
    if (!count) throw new NotFoundException();
    return this.prisma.client.findUniqueOrThrow({ where: { id }, select: clientSelect });
  }
}
