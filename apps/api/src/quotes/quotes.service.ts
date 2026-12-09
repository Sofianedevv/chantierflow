import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const clientSelect = { select: { id: true, name: true } };

@Injectable()
export class QuotesService {
  constructor(private readonly prisma: PrismaService) {}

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
}
