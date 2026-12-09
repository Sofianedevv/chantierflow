import { z } from 'zod';

// Doit rester aligné sur l'enum ClientType du schéma Prisma.
export const clientTypeSchema = z.enum(['INDIVIDUAL', 'COMPANY']);
export type ClientType = z.infer<typeof clientTypeSchema>;

// Champs de formulaire : une chaîne vide vaut « non renseigné » (convertie en null par l'API).
export const optionalText = (max: number) => z.string().trim().max(max).optional();
export const optionalEmail = z.union([z.literal(''), z.string().trim().toLowerCase().pipe(z.email().max(254))]).optional();
// Espaces tolérés à la saisie (« 845 123 456 00017 »).
export const optionalSiret = z
  .string()
  .transform((s) => s.replace(/\s/g, ''))
  .pipe(z.string().regex(/^(\d{14})?$/, { error: 'Le SIRET compte 14 chiffres' }))
  .optional();

/** Création ou modification (remplacement complet) d'un client. Le SIRET est requis pour un professionnel. */
export const clientInputSchema = z
  .object({
    type: clientTypeSchema,
    name: z.string().trim().min(1).max(200),
    email: optionalEmail,
    phone: optionalText(40),
    address: optionalText(500),
    siret: optionalSiret,
  })
  .refine((c) => c.type !== 'COMPANY' || !!c.siret, { path: ['siret'], error: 'Le SIRET est obligatoire pour un professionnel' });
export type ClientInput = z.infer<typeof clientInputSchema>;
export type ClientFormValues = z.input<typeof clientInputSchema>;
