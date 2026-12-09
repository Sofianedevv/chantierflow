import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const quoteSelect = { select: { id: true, title: true, client: { select: { id: true, name: true } } } };

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.invoice.findMany({ where: { organizationId }, include: { quote: quoteSelect }, orderBy: { number: 'desc' } });
  }

  async get(organizationId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, organizationId }, include: { quote: quoteSelect } });
    if (!invoice) throw new NotFoundException();
    return invoice;
  }
}
