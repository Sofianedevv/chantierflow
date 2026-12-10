import { z } from 'zod';
import { eInvoiceAddressError, eInvoiceAddressMatchesSiret, optionalEInvoiceAddress, optionalEmail, optionalSiret, optionalText } from './client.js';

/** Clé de contrôle ISO 13616 : lettres -> nombres (A = 10), 4 premiers caractères en fin, reste mod 97 égal à 1. */
export function isValidIban(iban: string): boolean {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  return [...digits].reduce((r, d) => (r * 10 + Number(d)) % 97, 0) === 1;
}

// Saisie libre avec espaces : retirés, majuscules ; vide accepté (champ optionnel).
const compact = (check: (s: string) => boolean, error: string) =>
  z
    .string()
    .transform((s) => s.replace(/\s/g, '').toUpperCase())
    .refine((s) => !s || check(s), { error })
    .optional();

export const LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg'] as const; // Seuls formats que pdfkit sait embarquer.
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const requestLogoUploadSchema = z.object({ contentType: z.enum(LOGO_CONTENT_TYPES), size: z.int().min(1).max(MAX_LOGO_BYTES) });
export type RequestLogoUploadInput = z.infer<typeof requestLogoUploadSchema>;
export const setLogoSchema = z.object({ key: z.string().min(1).max(300) });
export type SetLogoInput = z.infer<typeof setLogoSchema>;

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
    iban: compact(isValidIban, 'IBAN invalide'),
    bic: compact((s) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s), 'BIC invalide (8 ou 11 caractères)'),
    // 60 jours maximum entre professionnels (art. L441-10 du Code de commerce).
    paymentTermDays: z.int({ error: 'Nombre de jours attendu' }).min(0).max(60, { error: '60 jours maximum' }),
    earlyPaymentDiscount: optionalText(200),
    latePenaltyRate: optionalText(200),
    // 40 € : montant légal minimum de l'indemnité forfaitaire (art. D441-5).
    recoveryFeeEuros: z.int({ error: 'Montant en euros attendu' }).min(40, { error: '40 € minimum' }).max(10_000),
  })
  .refine((o) => o.vatExempt || !!o.vatNumber, {
    path: ['vatNumber'],
    error: 'Le numéro de TVA est obligatoire hors franchise en base',
  })
  .refine(eInvoiceAddressMatchesSiret, eInvoiceAddressError);
export type OrganizationSettingsInput = z.infer<typeof organizationSettingsSchema>;
export type OrganizationSettingsFormValues = z.input<typeof organizationSettingsSchema>;
