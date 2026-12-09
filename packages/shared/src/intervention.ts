import { z } from 'zod';

export const addInterventionNoteSchema = z.object({ text: z.string().trim().min(1).max(5000) });
export type AddInterventionNoteInput = z.infer<typeof addInterventionNoteSchema>;

// La clé de stockage est générée côté serveur : le client ne choisit jamais où écrire.
export const addInterventionPhotoSchema = z.object({
  type: z.enum(['BEFORE', 'AFTER']),
  caption: z.string().trim().max(500).optional(),
});
export type AddInterventionPhotoInput = z.infer<typeof addInterventionPhotoSchema>;
