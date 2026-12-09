import { z } from 'zod';
import type { ClientType } from './client.js';
import { quoteItemInputSchema } from './quote-pricing.js';
import { quoteStatusSchema } from './quote-status.js';

const basisPointsSchema = z.int().min(0).max(10_000);

// Sans .default() : en Zod 4 un défaut s'applique même sous .partial(), ce qui écraserait les valeurs en PATCH.
const quoteFieldsSchema = z.object({
  clientId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  validUntil: z.coerce.date().nullable(),
  globalDiscountBp: basisPointsSchema,
  depositRateBp: basisPointsSchema,
  items: z.array(quoteItemInputSchema).min(1).max(200),
});

/** Les montants ne sont jamais acceptés du client : ils sont recalculés côté serveur à partir des lignes. */
export const createQuoteSchema = quoteFieldsSchema.extend({
  validUntil: quoteFieldsSchema.shape.validUntil.optional(),
  globalDiscountBp: basisPointsSchema.default(0),
  /** Acompte : 30 % par défaut. */
  depositRateBp: basisPointsSchema.default(3000),
});
/** Corps validé (défauts appliqués), tel que reçu par l'API. */
export type CreateQuoteInput = z.infer<typeof createQuoteSchema>;

/** Mise à jour d'un devis DRAFT ; `items`, s'il est fourni, remplace toutes les lignes. */
export const updateQuoteSchema = quoteFieldsSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucun champ à modifier' });
export type UpdateQuoteInput = z.infer<typeof updateQuoteSchema>;

/**
 * INVOICED passe uniquement par la conversion en facture, DEPOSIT_PAID par Stripe ou l'encaissement manuel,
 * PAID par l'encaissement de la facture.
 */
export const changeQuoteStatusSchema = z.object({ status: quoteStatusSchema.exclude(['DRAFT', 'DEPOSIT_PAID', 'INVOICED', 'PAID']) });
export type ChangeQuoteStatusInput = z.infer<typeof changeQuoteStatusSchema>;

export const invoiceKindSchema = z.enum(['INVOICE', 'CREDIT_NOTE']);
export type InvoiceKind = z.infer<typeof invoiceKindSchema>;

/**
 * Facturation électronique (réforme 2026-2027) : une facture B2B (client COMPANY) est READY à son émission,
 * puis SUBMITTED / ACCEPTED par la Plateforme Agréée ; une facture B2C reste NOT_APPLICABLE.
 */
export const eInvoiceStatusSchema = z.enum(['NOT_APPLICABLE', 'READY', 'SUBMITTED', 'ACCEPTED', 'APPROVED', 'DISPUTED', 'REFUSED', 'ERROR']);
export type EInvoiceStatus = z.infer<typeof eInvoiceStatusSchema>;
/** Cadre de l'opération déduit du type de client : B2B (professionnel) ou B2C (particulier). */
export const eInvoiceOperation = (clientType: ClientType) => (clientType === 'COMPANY' ? 'B2B' : 'B2C');

/** Numéro affiché : FAC-… (facture) ou AV-… (avoir, série distincte) - <année d'émission>-<séquence sur 4 chiffres>. */
export const formatInvoiceNumber = (number: number, issuedAt: Date, kind: InvoiceKind = 'INVOICE'): string =>
  `${kind === 'CREDIT_NOTE' ? 'AV' : 'FAC'}-${issuedAt.getFullYear()}-${String(number).padStart(4, '0')}`;

/** Signature électronique simple depuis le portail client : le consentement explicite est obligatoire. */
export const signQuoteSchema = z.object({
  signerName: z.string().trim().min(1).max(120),
  consent: z.literal(true, { error: 'Le consentement à la signature électronique est obligatoire' }),
});
export type SignQuoteInput = z.infer<typeof signQuoteSchema>;

/** Refus du devis depuis le portail client, motif facultatif. */
export const declineQuoteSchema = z.object({ reason: z.string().trim().max(1000).optional() });
export type DeclineQuoteInput = z.infer<typeof declineQuoteSchema>;

/** Mode de règlement de l'acompte ; STRIPE est réservé au webhook. */
export const depositMethodSchema = z.enum(['STRIPE', 'TRANSFER', 'CHECK', 'CASH']);
export type DepositMethod = z.infer<typeof depositMethodSchema>;

/** Encaissement manuel de l'acompte (virement, chèque, espèces) par l'artisan. */
export const recordDepositSchema = z.object({
  method: depositMethodSchema.exclude(['STRIPE']),
  paidAt: z.coerce
    .date()
    // Évalué à chaque requête (un .max(new Date()) serait figé au démarrage) ; un jour de marge pour les fuseaux.
    .refine((d) => d.getTime() <= Date.now() + 86_400_000, { error: "La date d'encaissement ne peut pas être future" })
    .optional(),
  reference: z.string().trim().max(120).optional(),
});
export type RecordDepositInput = z.infer<typeof recordDepositSchema>;

/** Encaissement d'une facture : mêmes champs que l'acompte (mode, date, référence). */
export const markInvoicePaidSchema = recordDepositSchema;
export type MarkInvoicePaidInput = RecordDepositInput;
