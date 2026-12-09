import { randomUUID } from 'node:crypto';
import type { EInvoiceStatus } from '@chantierflow/shared';
import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';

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
  status: EInvoiceStatus;
}

/** Statut du cycle de vie relevé sur la plateforme, avec le motif d'un refus ou d'une erreur. */
export interface EInvoiceUpdate {
  status: EInvoiceStatus;
  reason: string | null;
}

/**
 * Port vers une Plateforme Agréée (PA, ex-PDP). Classe abstraite plutôt qu'interface TS : elle sert aussi de jeton d'injection Nest,
 * une vraie PA se branche avec `{ provide: EInvoicingPlatformAdapter, useClass: … }` dans InvoicesModule.
 */
export abstract class EInvoicingPlatformAdapter {
  abstract submit(submission: EInvoiceSubmission): Promise<EInvoiceReceipt>;
  /** Statut courant d'un flux déposé, ou null s'il est inconnu ; absent si la plateforme n'a pas de suivi (démo). */
  status?(flowId: string): Promise<EInvoiceUpdate | null>;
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

/**
 * PA B2Brouter : import du PDF Factur-X tel quel puis envoi (POST /accounts/{id}/invoices/import). B2Brouter refuse
 * une facture dont le vendeur n'est pas l'entreprise du compte.
 */
// shortcut: un seul compte B2Brouter (B2BROUTER_ACCOUNT_ID) pour toutes les organisations ; stocker un compte par organisation en marque blanche.
@Injectable()
export class B2BrouterPlatformAdapter extends EInvoicingPlatformAdapter {
  async submit({ reference, pdf }: EInvoiceSubmission): Promise<EInvoiceReceipt> {
    const res = await this.call(`/accounts/${process.env.B2BROUTER_ACCOUNT_ID}/invoices/import?send_after_import=true`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: `data:application/pdf;name=${reference}.pdf;base64,${pdf.toString('base64')}`,
    });
    if (!res || res.status >= 500) throw new ServiceUnavailableException('Plateforme Agréée injoignable, réessayez plus tard');
    const body = (await res.json().catch(() => ({}))) as { invoice?: B2BrouterInvoice; error?: { message?: string } };
    const invoice = body.invoice;
    if (!res.ok || !invoice || invoice.state === 'error') {
      const detail = body.error?.message ?? (errorsOf(invoice) || `HTTP ${res.status}`);
      throw new UnprocessableEntityException(`Facture refusée par la Plateforme Agréée : ${detail}`);
    }
    return { flowId: String(invoice.id), status: B2BROUTER_STATES[invoice.state] ?? 'SUBMITTED' };
  }

  async status(flowId: string): Promise<EInvoiceUpdate | null> {
    const res = await this.call(`/invoices/${flowId}`);
    if (!res?.ok) return null;
    const { invoice } = (await res.json()) as { invoice: B2BrouterInvoice };
    const status = B2BROUTER_STATES[invoice.state];
    if (!status) return null;
    const reason = status === 'REFUSED' ? invoice.refuse_reason : status === 'ERROR' ? errorsOf(invoice) : null;
    return { status, reason: reason || null };
  }

  private call(path: string, init: RequestInit = {}) {
    return fetch(`${process.env.B2BROUTER_API_URL || 'https://api-staging.b2brouter.net'}${path}`, {
      ...init,
      headers: { 'X-B2B-API-Key': process.env.B2BROUTER_API_KEY!, 'X-B2B-API-Version': '2026-03-02', accept: 'application/json', ...init.headers },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
  }
}

interface B2BrouterInvoice {
  id: number;
  state: string;
  refuse_reason?: string | null;
  errors?: ({ error?: string } | string)[];
}

/** États B2Brouter des factures émises et statut CDV DGFiP correspondant. */
const B2BROUTER_STATES: Record<string, EInvoiceStatus> = {
  new: 'SUBMITTED',
  sending: 'SUBMITTED',
  sent: 'ACCEPTED', // 200 Déposée
  registered: 'ACCEPTED', // 202 Reçue
  read: 'ACCEPTED', // 204 Prise en charge
  accepted: 'APPROVED', // 205/206 Approuvée (partiellement)
  paid: 'APPROVED', // 212 Encaissée
  annotated: 'DISPUTED', // 207 En litige
  refused: 'REFUSED', // 210 Refusée
  error: 'ERROR',
};

/** B2Brouter répète parfois la même erreur (import puis envoi) : une seule fois chacune. */
const errorsOf = (invoice?: B2BrouterInvoice) =>
  [...new Set(invoice?.errors?.map((e) => (typeof e === 'string' ? e : (e.error ?? JSON.stringify(e)))))].join(' ; ');
