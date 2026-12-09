import { z } from 'zod';

export const addInterventionNoteSchema = z.object({ text: z.string().trim().min(1).max(5000) });
export type AddInterventionNoteInput = z.infer<typeof addInterventionNoteSchema>;

/** PV de réception signé sur place : nom du client signataire, réserves éventuelles (vide = sans réserve). */
export const signReceptionSchema = z.object({
  clientSignerName: z.string().trim().min(1).max(120),
  reserves: z.string().trim().max(5000).optional(),
});
export type SignReceptionInput = z.infer<typeof signReceptionSchema>;

/** Statut dérivé de startedAt / completedAt (pas de colonne dédiée). */
export const interventionStatusSchema = z.enum(['SCHEDULED', 'IN_PROGRESS', 'DONE']);
export type InterventionStatus = z.infer<typeof interventionStatusSchema>;
export const updateInterventionStatusSchema = z.object({ status: interventionStatusSchema });
export type UpdateInterventionStatusInput = z.infer<typeof updateInterventionStatusSchema>;

export const photoContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const photoTypeSchema = z.enum(['BEFORE', 'AFTER']);

/** Étape 1 : demande d'une URL d'upload signée pour un fichier de ce type et de cette taille exacte. */
export const requestPhotoUploadSchema = z.object({
  contentType: z.enum(photoContentTypes),
  size: z.int().min(1).max(MAX_PHOTO_BYTES),
});
export type RequestPhotoUploadInput = z.infer<typeof requestPhotoUploadSchema>;

// Étape 2 : enregistrement après upload. La clé vient de l'étape 1 et le serveur revérifie
// qu'elle appartient bien à cette intervention : le client ne choisit jamais où écrire.
export const addInterventionPhotoSchema = z.object({
  key: z.string().min(1).max(300),
  type: photoTypeSchema,
  caption: z.string().trim().max(500).optional(),
});
export type AddInterventionPhotoInput = z.infer<typeof addInterventionPhotoSchema>;

export const interventionStatusOf = (i: { startedAt?: unknown; completedAt?: unknown }): InterventionStatus =>
  i.completedAt ? 'DONE' : i.startedAt ? 'IN_PROGRESS' : 'SCHEDULED';
