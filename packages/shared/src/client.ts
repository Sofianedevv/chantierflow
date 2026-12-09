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

/**
 * Adresse de facturation électronique publiée dans l'annuaire de la réforme (schemeID 0225) : le SIREN,
 * éventuellement suivi d'un suffixe, du SIRET ou d'un code de routage. Vide : le SIREN seul.
 */
export const optionalEInvoiceAddress = z
  .string()
  .trim()
  // Caractères autorisés par BR-FR-23.
  .regex(/^([A-Za-z0-9+\-_/]{9,100})?$/, { error: 'Adresse électronique invalide : lettres, chiffres, + - _ / uniquement' })
  .optional();
/** BR-FR-21 : l'adresse électronique commence par le SIREN, soit les 9 premiers chiffres du SIRET. */
export const eInvoiceAddressMatchesSiret = (p: { siret?: string; eInvoiceAddress?: string }) =>
  !p.eInvoiceAddress || (!!p.siret && p.eInvoiceAddress.startsWith(p.siret.slice(0, 9)));
export const eInvoiceAddressError = { path: ['eInvoiceAddress'], error: "L'adresse électronique doit commencer par le SIREN (9 premiers chiffres du SIRET)" };

/** Création ou modification (remplacement complet) d'un client. Le SIRET est requis pour un professionnel. */
export const clientInputSchema = z
  .object({
    type: clientTypeSchema,
    name: z.string().trim().min(1).max(200),
    email: optionalEmail,
    phone: optionalText(40),
    address: optionalText(500),
    siret: optionalSiret,
    eInvoiceAddress: optionalEInvoiceAddress,
  })
  .refine((c) => c.type !== 'COMPANY' || !!c.siret, { path: ['siret'], error: 'Le SIRET est obligatoire pour un professionnel' })
  .refine((c) => c.type !== 'COMPANY' || eInvoiceAddressMatchesSiret(c), eInvoiceAddressError);
export type ClientInput = z.infer<typeof clientInputSchema>;
export type ClientFormValues = z.input<typeof clientInputSchema>;
