import { randomUUID } from 'node:crypto';
import { Injectable, UnprocessableEntityException } from '@nestjs/common';

export interface EInvoiceSubmission {
  reference: string;
  operation: 'B2B' | 'B2C';
  /** SIRET du vendeur, dont le SIREN est obligatoire (BR-FR-10). */
  sellerSiret: string | null;
  /** SIRET de l'acheteur, obligatoire en B2B pour l'adressage via l'annuaire. */
  buyerSiret: string | null;
  /** PDF Factur-X (XML CII embarqué). */
  pdf: Buffer;
}

export interface EInvoiceReceipt {
  /** Identifiant de flux attribué par la plateforme (accusé de dépôt). */
  flowId: string;
  status: 'SUBMITTED' | 'ACCEPTED';
}

/**
 * Port vers une Plateforme Agréée (PA, ex-PDP). Classe abstraite plutôt qu'interface TS : elle sert aussi de jeton d'injection Nest,
 * une vraie PA se branche avec `{ provide: EInvoicingPlatformAdapter, useClass: … }` dans InvoicesModule.
 */
export abstract class EInvoicingPlatformAdapter {
  abstract submit(submission: EInvoiceSubmission): Promise<EInvoiceReceipt>;
}

/** PA de démonstration : contrôle le dépôt comme une PA (SIRET du vendeur, et de l'acheteur en B2B) et l'accepte aussitôt, sans appel réseau. */
@Injectable()
export class MockApprovedPlatformAdapter extends EInvoicingPlatformAdapter {
  submit({ operation, sellerSiret, buyerSiret }: EInvoiceSubmission): Promise<EInvoiceReceipt> {
    // Factures émises avant l'obligation du SIRET à l'émission : leur snapshot figé n'en a pas.
    if (!sellerSiret) {
      return Promise.reject(new UnprocessableEntityException('SIRET de votre entreprise absent de cette facture : la Plateforme Agréée la refuserait (renseignez votre SIRET, émettez un avoir puis refacturez)'));
    }
    if (operation === 'B2B' && !buyerSiret) {
      return Promise.reject(new UnprocessableEntityException('SIRET du client manquant : obligatoire pour transmettre une facture B2B à la Plateforme Agréée'));
    }
    return Promise.resolve({ flowId: `DEMO-${randomUUID()}`, status: 'ACCEPTED' });
  }
}
