import type { StorageDisk } from '@nestjs/storage';

/** Ajoute une URL de lecture signée (1 h) à chaque photo ; la clé de stockage n'est jamais exposée. */
export function withPhotoUrls<T extends { storageKey: string }>(disk: StorageDisk, photos: T[]) {
  return Promise.all(
    photos.map(async ({ storageKey, ...photo }) => ({ ...photo, url: await disk.signedUrl(storageKey, { expiresIn: '1h', disposition: 'inline' }) })),
  );
}
