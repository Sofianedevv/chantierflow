import { z } from 'zod';
import { eInvoiceAddressError, eInvoiceAddressMatchesSiret, optionalEInvoiceAddress, optionalEmail, optionalSiret, optionalText } from './client.js';

/** Paramètres de l'entreprise (remplacement complet) : coordonnées et mentions légales des devis et factures. */
export const organizationSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    legalForm: optionalText(40),
    siret: optionalSiret,
    eInvoiceAddress: optionalEInvoiceAddress,
    // Saisie libre « FR 12 345678901 » : espaces retirés, majuscules.
    vatNumber: z
      .string()
      .transform((s) => s.replace(/\s/g, '').toUpperCase())
      .pipe(z.string().regex(/^([A-Z]{2}[0-9A-Z]{2,13})?$/, { error: 'Numéro de TVA intracommunautaire invalide (ex. FR12345678901)' }))
      .optional(),
    vatExempt: z.boolean(),
    phone: optionalText(40),
    email: optionalEmail,
    address: optionalText(500),
    decennialInsurer: optionalText(200),
    decennialPolicyNumber: optionalText(100),
    decennialCoverageZone: optionalText(200),
  })
  .refine((o) => o.vatExempt || !!o.vatNumber, {
    path: ['vatNumber'],
    error: 'Le numéro de TVA est obligatoire hors franchise en base',
  })
  .refine(eInvoiceAddressMatchesSiret, eInvoiceAddressError);
export type OrganizationSettingsInput = z.infer<typeof organizationSettingsSchema>;
export type OrganizationSettingsFormValues = z.input<typeof organizationSettingsSchema>;
