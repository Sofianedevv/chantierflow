import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { BadRequestException, ConflictException, Injectable, UnsupportedMediaTypeException } from '@nestjs/common';
import { detectContentType, StorageDisk, StorageFileNotFoundError } from '@nestjs/storage';
import { LOGO_CONTENT_TYPES, MAX_LOGO_BYTES, type OrganizationSettingsInput, type RequestLogoUploadInput } from '@chantierflow/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';

const settingsSelect = {
  name: true, legalForm: true, siret: true, eInvoiceAddress: true, vatNumber: true, vatExempt: true, phone: true, email: true, address: true,
  decennialInsurer: true, decennialPolicyNumber: true, decennialCoverageZone: true,
  iban: true, bic: true, paymentTermDays: true, earlyPaymentDiscount: true, latePenaltyRate: true, recoveryFeeEuros: true, logoKey: true,
} as const;

const logoPrefix = (organizationId: string) => `${organizationId}/logo/`;
const extensions: Record<RequestLogoUploadInput['contentType'], string> = { 'image/png': '.png', 'image/jpeg': '.jpg' };

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disk: StorageDisk,
  ) {}

  /** La clé de stockage ne sort jamais : seulement une URL de lecture signée (1 h). */
  private async withLogoUrl({ logoKey, ...settings }: { logoKey: string | null } & Record<string, unknown>) {
    return { ...settings, logoUrl: logoKey && (await this.disk.signedUrl(logoKey, { expiresIn: '1h', disposition: 'inline' })) };
  }

  async get(id: string) {
    return this.withLogoUrl(await this.prisma.organization.findUniqueOrThrow({ where: { id }, select: settingsSelect }));
  }

  async update(id: string, { name, vatExempt, paymentTermDays, recoveryFeeEuros, ...optional }: OrganizationSettingsInput) {
    // Chaînes vides du formulaire -> null.
    const data = { name, vatExempt, paymentTermDays, recoveryFeeEuros, ...Object.fromEntries(Object.entries(optional).map(([k, v]) => [k, v || null])) };
    try {
      return this.withLogoUrl(await this.prisma.organization.update({ where: { id }, data, select: settingsSelect }));
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Ce SIRET est déjà utilisé par une autre entreprise');
      throw e;
    }
  }

  /** Étape 1 : URL PUT pré-signée (10 min) pour exactement ce type et cette taille, sous le préfixe logo de l'organisation. */
  async requestLogoUpload(id: string, { contentType, size }: RequestLogoUploadInput) {
    const key = `${logoPrefix(id)}${randomUUID()}${extensions[contentType]}`;
    return { key, ...(await this.disk.signedUpload(key, { contentType, contentLength: size, expiresIn: '10m' })) };
  }

  /**
   * Étape 2 : adopte le fichier déposé après en avoir lu les premiers octets (le Content-Type vient du navigateur).
   * L'ancien logo reste sur le disque : les factures émises le référencent dans leur snapshot figé.
   */
  // shortcut: les logos remplacés ne sont supprimés qu'avec l'organisation (purge) ; ajouter un ménage si le volume compte.
  async setLogo(id: string, key: string) {
    const prefix = logoPrefix(id);
    if (!key.startsWith(prefix) || !/^[0-9a-f-]{36}\.(png|jpg)$/.test(key.slice(prefix.length))) throw new BadRequestException('Upload inconnu');
    const file = await this.disk.stat(key).catch((e: unknown) => {
      if (e instanceof StorageFileNotFoundError) throw new BadRequestException("Le fichier n'a pas été envoyé");
      throw e;
    });
    const head = await this.disk.get(key, { range: { start: 0, end: 15 } });
    const type = detectContentType(await buffer(head.body));
    if (file.size > MAX_LOGO_BYTES || !(LOGO_CONTENT_TYPES as readonly (string | undefined)[]).includes(type)) {
      await this.disk.delete(key);
      throw new UnsupportedMediaTypeException('Logo PNG ou JPEG de 2 Mo maximum attendu');
    }
    await this.prisma.organization.update({ where: { id }, data: { logoKey: key } });
    return this.get(id);
  }

  async deleteLogo(id: string) {
    await this.prisma.organization.update({ where: { id }, data: { logoKey: null } });
    return this.get(id);
  }
}
