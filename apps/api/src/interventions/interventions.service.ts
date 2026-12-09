import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { AddInterventionPhotoInput } from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const clientSelect = { select: { id: true, name: true, address: true, phone: true } };

@Injectable()
export class InterventionsService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.intervention.findMany({
      where: { organizationId },
      include: { client: clientSelect },
      orderBy: { scheduledAt: 'desc' },
    });
  }

  async get(organizationId: string, id: string) {
    const intervention = await this.prisma.intervention.findFirst({
      where: { id, organizationId },
      include: { client: clientSelect, photos: { orderBy: { takenAt: 'asc' } } },
    });
    if (!intervention) throw new NotFoundException();
    return intervention;
  }

  async addNote(organizationId: string, id: string, text: string) {
    // Concaténation en SQL : atomique, deux notes simultanées ne s'écrasent pas.
    const updated = await this.prisma.$executeRaw`
      UPDATE interventions
      SET notes = concat_ws(E'\n', notes, ${text}::text), updated_at = ${new Date()}
      WHERE id = ${id} AND organization_id = ${organizationId}`;
    if (!updated) throw new NotFoundException();
    return this.get(organizationId, id);
  }

  async addPhoto(organizationId: string, id: string, { type, caption }: AddInterventionPhotoInput) {
    await this.get(organizationId, id);
    // shortcut: seule la référence est créée, l'upload (URL présignée) reste à brancher sur le stockage.
    return this.prisma.interventionPhoto.create({
      data: { interventionId: id, type, caption, storageKey: `${organizationId}/interventions/${id}/${randomUUID()}.jpg` },
    });
  }
}
