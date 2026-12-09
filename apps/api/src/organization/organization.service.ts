import { ConflictException, Injectable } from '@nestjs/common';
import type { OrganizationSettingsInput } from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';

const settingsSelect = {
  name: true, legalForm: true, siret: true, eInvoiceAddress: true, vatNumber: true, vatExempt: true, phone: true, email: true, address: true,
  decennialInsurer: true, decennialPolicyNumber: true, decennialCoverageZone: true,
} as const;

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  get(id: string) {
    return this.prisma.organization.findUniqueOrThrow({ where: { id }, select: settingsSelect });
  }

  async update(id: string, { name, vatExempt, ...optional }: OrganizationSettingsInput) {
    // Chaînes vides du formulaire -> null.
    const data = { name, vatExempt, ...Object.fromEntries(Object.entries(optional).map(([k, v]) => [k, v || null])) };
    try {
      return await this.prisma.organization.update({ where: { id }, data, select: settingsSelect });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Ce SIRET est déjà utilisé par une autre entreprise');
      throw e;
    }
  }
}
