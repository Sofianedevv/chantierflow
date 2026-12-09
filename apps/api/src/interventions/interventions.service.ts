import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { BadRequestException, Injectable, NotFoundException, UnsupportedMediaTypeException } from '@nestjs/common';
import { detectContentType, StorageDisk, StorageFileNotFoundError } from '@nestjs/storage';
import {
  MAX_PHOTO_BYTES,
  photoContentTypes,
  type AddInterventionPhotoInput,
  type InterventionStatus,
  type RequestPhotoUploadInput,
  type Role,
} from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { withPhotoUrls } from './photo-urls.js';

const clientSelect = { select: { id: true, name: true, address: true, phone: true } };
/** Les montants du devis ne sortent que pour un OWNER : un COLLABORATOR ne voit que le titre. */
const quoteSelect = (role: Role) => ({
  select: { id: true, title: true, ...(role === 'OWNER' && { status: true, totalTtcCents: true, depositCents: true, depositPaidAt: true }) },
});
const photoKeyPrefix = (organizationId: string, id: string) => `${organizationId}/interventions/${id}/`;
const extensions: Record<RequestPhotoUploadInput['contentType'], string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const isPhotoType = (type: string | undefined) => (photoContentTypes as readonly (string | undefined)[]).includes(type);

@Injectable()
export class InterventionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disk: StorageDisk,
  ) {}

  list(organizationId: string, role: Role) {
    return this.prisma.intervention.findMany({
      where: { organizationId },
      include: { client: clientSelect, quote: quoteSelect(role) },
      orderBy: { scheduledAt: 'desc' },
    });
  }

  async get(organizationId: string, id: string, role: Role = 'COLLABORATOR') {
    const intervention = await this.prisma.intervention.findFirst({
      where: { id, organizationId },
      include: { client: clientSelect, quote: quoteSelect(role), photos: { orderBy: { takenAt: 'asc' } } },
    });
    if (!intervention) throw new NotFoundException();
    return { ...intervention, photos: await withPhotoUrls(this.disk, intervention.photos) };
  }

  /** SCHEDULED efface les dates ; IN_PROGRESS / DONE gardent la date de démarrage déjà posée. */
  async updateStatus(organizationId: string, id: string, status: InterventionStatus, role: Role) {
    const { startedAt } = await this.get(organizationId, id);
    const now = new Date();
    await this.prisma.intervention.updateMany({
      where: { id, organizationId },
      data:
        status === 'SCHEDULED'
          ? { startedAt: null, completedAt: null }
          : { startedAt: startedAt ?? now, completedAt: status === 'DONE' ? now : null },
    });
    return this.get(organizationId, id, role);
  }

  async addNote(organizationId: string, id: string, text: string, role: Role) {
    // Concaténation en SQL : atomique, deux notes simultanées ne s'écrasent pas.
    const updated = await this.prisma.$executeRaw`
      UPDATE interventions
      SET notes = concat_ws(E'\n', notes, ${text}::text), updated_at = ${new Date()}
      WHERE id = ${id} AND organization_id = ${organizationId}`;
    if (!updated) throw new NotFoundException();
    return this.get(organizationId, id, role);
  }

  /** Étape 1 : URL PUT pré-signée (10 min) pour exactement ce type et cette taille, sous le préfixe de l'intervention. */
  async requestPhotoUpload(organizationId: string, id: string, { contentType, size }: RequestPhotoUploadInput) {
    await this.get(organizationId, id);
    const key = `${photoKeyPrefix(organizationId, id)}${randomUUID()}${extensions[contentType]}`;
    const upload = await this.disk.signedUpload(key, { contentType, contentLength: size, expiresIn: '10m' });
    return { key, ...upload };
  }

  /** Étape 2 : enregistre la photo une fois le fichier déposé, après avoir vérifié ce qu'il contient vraiment. */
  async addPhoto(organizationId: string, id: string, { key, type, caption }: AddInterventionPhotoInput, role: Role) {
    await this.get(organizationId, id);
    const prefix = photoKeyPrefix(organizationId, id);
    if (!key.startsWith(prefix) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key.slice(prefix.length))) {
      throw new BadRequestException('Upload inconnu');
    }
    const file = await this.disk.stat(key).catch((e: unknown) => {
      if (e instanceof StorageFileNotFoundError) throw new BadRequestException("Le fichier n'a pas été envoyé");
      throw e;
    });
    // Le Content-Type est déclaré par le client : on lit les premiers octets.
    const head = await this.disk.get(key, { range: { start: 0, end: 15 } });
    if (file.size > MAX_PHOTO_BYTES || !isPhotoType(detectContentType(await buffer(head.body)))) {
      await this.disk.delete(key);
      throw new UnsupportedMediaTypeException('Photo JPEG, PNG ou WebP de 10 Mo maximum attendue');
    }
    await this.prisma.interventionPhoto.create({ data: { interventionId: id, type, caption, storageKey: key } });
    return this.get(organizationId, id, role);
  }
}
