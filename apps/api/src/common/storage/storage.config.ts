import { createHmac } from 'node:crypto';
import { join } from 'node:path';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/**
 * Un disque privé `files` : bucket S3 / Cloudflare R2 quand S3_BUCKET et les clés AWS_* sont définis,
 * sinon un dossier local (dev) dont l'API signe et sert elle-même les URLs (FilesController).
 */
export function createStorageOptions(): StorageModuleOptions {
  const { S3_BUCKET, S3_REGION, S3_ENDPOINT, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = process.env;
  if (S3_BUCKET && AWS_ACCESS_KEY_ID && AWS_SECRET_ACCESS_KEY) {
    // Identifiants lus dans AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY ; R2 : région "auto".
    return { disks: { files: new S3Disk({ bucket: S3_BUCKET, region: S3_REGION ?? 'auto', endpoint: S3_ENDPOINT || undefined }) } };
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET manquant');
  return {
    disks: {
      files: new LocalDisk({
        root: process.env.STORAGE_ROOT ?? join(import.meta.dirname, '../../../uploads'),
        signedUrls: {
          // Servi par l'API derrière le proxy /api du front : même origine pour le navigateur.
          baseUrl: `${process.env.WEB_URL ?? 'http://localhost:3000'}/api/files`,
          // Clé dérivée : une URL signée ne peut jamais servir de jeton de session, et inversement.
          keys: [createHmac('sha256', secret).update('storage-signed-urls').digest()],
        },
      }),
    },
  };
}
