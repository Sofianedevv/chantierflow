import { Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogItemInput } from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const itemSelect = { id: true, type: true, label: true, unitPriceCents: true, vatRateBp: true } as const;

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.serviceCatalogItem.findMany({ where: { organizationId }, select: itemSelect, orderBy: { label: 'asc' } });
  }

  create(organizationId: string, input: CatalogItemInput) {
    return this.prisma.serviceCatalogItem.create({ data: { organizationId, ...input }, select: itemSelect });
  }

  async remove(organizationId: string, id: string) {
    const { count } = await this.prisma.serviceCatalogItem.deleteMany({ where: { id, organizationId } });
    if (!count) throw new NotFoundException();
  }
}
