import { z } from 'zod';
import { quoteItemInputSchema } from './quote-pricing.js';

/** Prestation ou matériau réutilisable de l'organisation : mêmes règles qu'une ligne de devis. */
export const catalogItemInputSchema = quoteItemInputSchema.pick({ type: true, label: true, unitPriceCents: true, vatRateBp: true });
export type CatalogItemInput = z.infer<typeof catalogItemInputSchema>;
