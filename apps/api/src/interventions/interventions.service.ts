import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnsupportedMediaTypeException } from '@nestjs/common';
import { detectContentType, StorageDisk, StorageFileNotFoundError } from '@nestjs/storage';
import {
  MAX_PHOTO_BYTES,
  photoContentTypes,
  type AddInterventionPhotoInput,
  type AuthUser,
  type InterventionStatus,
  type RequestPhotoUploadInput,
  type Role,
  type SignReceptionInput,
} from '@chantierflow/shared';
import { pdfFile } from '../common/pdf/commercial-document.pdf.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { withPhotoUrls } from './photo-urls.js';
import { renderReceptionPdf } from './reception-report.pdf.js';

const clientSelect = { select: { id: true, name: true, address: true, phone: true } };
/** Les montants du devis ne sortent que pour un OWNER : un COLLABORATOR ne voit que le titre. */
const quoteSelect = (role: Role) => ({
  select: { id: true, title: true, ...(role === 'OWNER' && { status: true, totalTtcCents: true, depositCents: true, depositPaidAt: true }) },
});
const photoKeyPrefix = (organizationId: string, id: string) => `${organizationId}/interventions/${id}/`;
const extensions: Record<RequestPhotoUploadInput['contentType'], string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const isPhotoType = (type: string | undefined) => (photoContentTypes as readonly (string | undefined)[]).includes(type);
/** Journal du plus récent au plus ancien ; seul le nom de l'auteur sort. */
const notesInclude = { select: { id: true, content: true, createdAt: true, author: { select: { name: true } } }, orderBy: { createdAt: 'desc' } } as const;

@Injectable()
export class InterventionsService {
  private readonly logger = new Logger(InterventionsService.name);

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
      include: { client: clientSelect, quote: quoteSelect(role), photos: { orderBy: { takenAt: 'asc' } }, notes: notesInclude, reception: true },
    });
    if (!intervention) throw new NotFoundException();
    return { ...intervention, photos: await withPhotoUrls(this.disk, intervention.photos) };
  }

  /** SCHEDULED efface les dates ; IN_PROGRESS / DONE gardent la date de démarrage déjà posée. Figé après le PV de réception. */
  async updateStatus(organizationId: string, id: string, status: InterventionStatus, role: Role) {
    const { startedAt, reception } = await this.get(organizationId, id);
    if (reception) throw new ConflictException('Chantier réceptionné : le statut ne peut plus changer');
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

  async addNote(organizationId: string, id: string, content: string, author: AuthUser) {
    await this.get(organizationId, id);
    await this.prisma.interventionNote.create({ data: { interventionId: id, authorId: author.id, content } });
    return this.get(organizationId, id, author.role);
  }

  /** La ligne d'abord, puis le fichier : si le stockage échoue, l'objet devient orphelin (logué) mais la photo a disparu. */
  async deletePhoto(organizationId: string, id: string, photoId: string, role: Role) {
    const photo = await this.prisma.interventionPhoto.findFirst({ where: { id: photoId, interventionId: id, intervention: { organizationId } } });
    if (!photo) throw new NotFoundException();
    const { count } = await this.prisma.interventionPhoto.deleteMany({ where: { id: photo.id } });
    if (!count) throw new NotFoundException();
    await this.disk.delete(photo.storageKey).catch((e: unknown) => this.logger.warn(`Photo ${photo.storageKey} non supprimée du stockage : ${String(e)}`));
    return this.get(organizationId, id, role);
  }

  /** Signature unique (contrainte d'unicité) ; clôt le chantier s'il ne l'était pas, à l'heure de la signature. */
  async signReception(organizationId: string, id: string, { clientSignerName, reserves }: SignReceptionInput, user: AuthUser) {
    const { startedAt, completedAt } = await this.get(organizationId, id);
    const now = new Date();
    try {
      await this.prisma.$transaction([
        this.prisma.receptionReport.create({ data: { interventionId: id, clientSignerName, reserves: reserves || null, artisanName: user.name, signedAt: now } }),
        this.prisma.intervention.updateMany({ where: { id, organizationId }, data: { startedAt: startedAt ?? now, completedAt: completedAt ?? now } }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Le procès-verbal de réception est déjà signé');
      throw e;
    }
    return this.get(organizationId, id, user.role);
  }

  async receptionPdf(organizationId: string, id: string) {
    const intervention = await this.prisma.intervention.findFirst({
      where: { id, organizationId },
      include: {
        organization: { select: { name: true, siret: true } },
        client: { select: { name: true, address: true } },
        quote: { select: { title: true } },
        reception: true,
        photos: { select: { type: true } },
      },
    });
    if (!intervention) throw new NotFoundException();
    if (!intervention.reception) throw new NotFoundException('Procès-verbal pas encore signé');
    const buffer = await renderReceptionPdf({ ...intervention, reception: intervention.reception });
    return pdfFile({ buffer, filename: `pv-reception-${intervention.reception.signedAt.toISOString().slice(0, 10)}.pdf` });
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
