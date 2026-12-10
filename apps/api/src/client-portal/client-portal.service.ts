import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import Stripe from 'stripe';
import { InvalidQuoteTransitionError, transitionQuote, type DeclineQuoteInput, type SignQuoteInput } from '@telio/shared';
import { withPhotoUrls } from '../interventions/photo-urls.js';
import { renderTelioEmail } from '../common/mail/mail-template.js';
import { MailService } from '../common/mail/mail.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuotesService } from '../quotes/quotes.service.js';

export const PORTAL_TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

/** Seul le hash est stocké : une fuite de la base ne donne accès à aucun portail. */
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const portalUrl = (token: string) => `${process.env.WEB_URL ?? 'http://localhost:3000'}/portal/${token}`;

/** Ce que voit le client : jamais l'IP de signature, les notes internes ni les identifiants d'organisation. */
const portalQuoteSelect = {
  id: true,
  title: true,
  status: true,
  validUntil: true,
  globalDiscountBp: true,
  depositRateBp: true,
  subtotalHtCents: true,
  totalHtCents: true,
  totalVatCents: true,
  totalTtcCents: true,
  depositCents: true,
  sentAt: true,
  signedAt: true,
  signerName: true,
  depositPaidAt: true,
  declinedAt: true,
  declineReason: true,
  organization: {
    select: {
      name: true, siret: true, phone: true, email: true, address: true, legalForm: true, vatNumber: true, vatExempt: true,
      decennialInsurer: true, decennialPolicyNumber: true, decennialCoverageZone: true, logoKey: true,
    },
  },
  client: { select: { name: true } },
  items: {
    select: { type: true, label: true, quantityMilli: true, unitPriceCents: true, vatRateBp: true, discountBp: true, totalHtCents: true },
    orderBy: { position: 'asc' },
  },
  interventions: {
    select: {
      scheduledAt: true,
      startedAt: true,
      completedAt: true,
      photos: { select: { id: true, type: true, caption: true, takenAt: true, storageKey: true }, orderBy: { takenAt: 'asc' } },
    },
    orderBy: { scheduledAt: 'asc' },
  },
} as const;

const depositEvents = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

@Injectable()
export class ClientPortalService {
  private readonly logger = new Logger(ClientPortalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly disk: StorageDisk,
    private readonly quotes: QuotesService,
    @Inject(Stripe) private readonly stripe: Stripe | null,
  ) {}

  /** Crée un lien portail (les précédents sont révoqués), passe un brouillon à SENT et envoie le lien au client. */
  async share(organizationId: string, quoteId: string) {
    const quote = await this.prisma.quote.findFirst({
      where: { id: quoteId, organizationId },
      include: { client: { select: { name: true, email: true } }, organization: { select: { name: true } } },
    });
    if (!quote) throw new NotFoundException();

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + PORTAL_TOKEN_TTL_MS);
    await this.prisma.$transaction(async (tx) => {
      await tx.signedToken.updateMany({ where: { quoteId, organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.signedToken.create({ data: { organizationId, quoteId, tokenHash: hashToken(token), expiresAt } });
      if (quote.status !== 'DRAFT') return;
      const { count } = await tx.quote.updateMany({
        where: { id: quoteId, organizationId, status: 'DRAFT' },
        data: { status: 'SENT', sentAt: new Date() },
      });
      if (!count) throw new ConflictException('Le devis a changé de statut entre-temps, réessayez');
    });

    const url = portalUrl(token);
    const emailSent =
      !!quote.client.email &&
      (await this.mail.send({
        to: quote.client.email,
        subject: `Votre devis « ${quote.title} » - ${quote.organization.name}`,
        ...renderTelioEmail({
          badge: 'Espace client',
          title: `Votre devis « ${quote.title} »`,
          greeting: `Bonjour ${quote.client.name},`,
          paragraphs: [`${quote.organization.name} vous a transmis le devis « ${quote.title} ». Consultez-le, signez-le et suivez votre chantier en ligne.`],
          cta: { label: 'Consulter mon devis', url },
          notes: [`Ce lien personnel est valable jusqu'au ${expiresAt.toLocaleDateString('fr-FR')}. Ne le transférez pas.`],
          signature: quote.organization.name,
        }),
      }));
    return { url, expiresAt, emailSent };
  }

  async view(token: string) {
    const { id, quoteId } = await this.resolve(token);
    await this.prisma.signedToken.update({ where: { id }, data: { lastUsedAt: new Date() } });
    const quote = await this.prisma.quote.findUniqueOrThrow({ where: { id: quoteId }, select: portalQuoteSelect });
    const interventions = await Promise.all(
      quote.interventions.map(async (i) => ({ ...i, photos: await withPhotoUrls(this.disk, i.photos) })),
    );
    const { logoKey, ...organization } = quote.organization;
    const logoUrl = logoKey && (await this.disk.signedUrl(logoKey, { expiresIn: '1h', disposition: 'inline' }));
    return { ...quote, organization: { ...organization, logoUrl }, interventions };
  }

  async sign(token: string, { signerName }: SignQuoteInput, ip: string) {
    const { quoteId } = await this.resolve(token);
    const quote = await this.prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });
    try {
      transitionQuote(quote.status, 'SIGNED', quote);
    } catch (e) {
      if (e instanceof InvalidQuoteTransitionError) throw new ConflictException('Ce devis ne peut pas être signé (déjà signé ?)');
      throw e;
    }
    // Valable jusqu'au jour indiqué inclus.
    if (quote.validUntil && quote.validUntil.getTime() + DAY_MS <= Date.now()) throw new ConflictException('Ce devis a expiré');

    const { count } = await this.prisma.quote.updateMany({
      where: { id: quoteId, status: quote.status },
      data: { status: 'SIGNED', signedAt: new Date(), signerName, signerIp: ip },
    });
    if (!count) throw new ConflictException('Le devis a été modifié entre-temps, réessayez');
    return this.view(token);
  }

  /** Le client refuse le devis : SENT -> DECLINED, puis les gérants sont prévenus par email. */
  async decline(token: string, { reason }: DeclineQuoteInput) {
    const { quoteId, organizationId } = await this.resolve(token);
    const quote = await this.prisma.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { client: { select: { name: true } } } });
    try {
      transitionQuote(quote.status, 'DECLINED', quote);
    } catch (e) {
      if (e instanceof InvalidQuoteTransitionError) throw new ConflictException('Ce devis ne peut plus être refusé');
      throw e;
    }
    const { count } = await this.prisma.quote.updateMany({
      where: { id: quoteId, status: quote.status },
      data: { status: 'DECLINED', declinedAt: new Date(), declineReason: reason || null },
    });
    if (!count) throw new ConflictException('Le devis a été modifié entre-temps, réessayez');

    const owners = await this.prisma.user.findMany({ where: { organizationId, role: 'OWNER' }, select: { email: true } });
    await Promise.all(
      owners.map(({ email }) =>
        this.mail.send({
          to: email,
          subject: `Devis refusé : « ${quote.title} »`,
          ...renderTelioEmail({
            badge: 'Espace Artisan',
            title: 'Devis refusé',
            greeting: 'Bonjour,',
            paragraphs: [`${quote.client.name} a refusé le devis « ${quote.title} » depuis le portail client.`, reason ? `Motif : ${reason}` : 'Aucun motif indiqué.'],
            cta: { label: 'Voir le devis', url: `${process.env.WEB_URL ?? 'http://localhost:3000'}/dashboard/quotes/${quoteId}` },
            notes: ['Vous recevez cet e-mail en tant que gérant de votre entreprise sur Telio.'],
          }),
        }),
      ),
    );
    return this.view(token);
  }

  async pdf(token: string) {
    const { quoteId, organizationId } = await this.resolve(token);
    return this.quotes.pdf(organizationId, quoteId);
  }

  /** Session Stripe Checkout pour exactement l'acompte du devis signé. */
  async checkoutDeposit(token: string) {
    const signedToken = await this.resolve(token);
    if (!this.stripe) throw new ServiceUnavailableException('Paiement en ligne non configuré');
    const quote = await this.prisma.quote.findUniqueOrThrow({ where: { id: signedToken.quoteId } });
    if (quote.status !== 'SIGNED') throw new ConflictException("L'acompte se règle sur un devis signé et pas encore réglé");
    if (quote.depositCents <= 0) throw new ConflictException("Ce devis ne prévoit pas d'acompte");

    const back = portalUrl(token);
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'eur',
              unit_amount: quote.depositCents,
              product_data: { name: `Acompte ${quote.depositRateBp / 100} % - ${quote.title}` },
            },
          },
        ],
        client_reference_id: quote.id,
        metadata: { quoteId: quote.id, organizationId: quote.organizationId },
        success_url: `${back}?deposit=success`,
        cancel_url: `${back}?deposit=cancel`,
      },
      // Un double clic renvoie la même session au lieu d'en ouvrir une seconde.
      { idempotencyKey: `deposit-${signedToken.id}` },
    );
    return { url: session.url };
  }

  /** Vérifie la signature Stripe puis applique l'acompte une seule fois par événement (et par devis). */
  async handleStripeWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new ServiceUnavailableException('Webhook Stripe non configuré');
    let event: Stripe.Event;
    try {
      event = Stripe.webhooks.constructEvent(rawBody ?? '', signature ?? '', secret);
    } catch {
      throw new BadRequestException('Signature Stripe invalide');
    }
    if (!depositEvents.has(event.type)) return;
    const session = event.data.object as Stripe.Checkout.Session;
    // Paiement différé (virement…) : c'est async_payment_succeeded qui confirmera.
    if (session.payment_status !== 'paid' || !session.metadata?.quoteId) return;
    const { quoteId, organizationId } = session.metadata;

    try {
      await this.prisma.$transaction(async (tx) => {
        // Clé primaire : un événement rejoué (même en parallèle) échoue ici et rien n'est appliqué deux fois.
        await tx.stripeEvent.create({ data: { id: event.id, type: event.type } });
        const quote = await tx.quote.findFirst({ where: { id: quoteId, organizationId } });
        if (!quote || session.amount_total !== quote.depositCents || session.currency !== 'eur') {
          this.logger.error(`Paiement Stripe ${session.id} incohérent avec le devis ${quoteId} : non appliqué`);
          return;
        }
        const { count } = await tx.quote.updateMany({
          where: { id: quoteId, organizationId, status: 'SIGNED' },
          data: { status: 'DEPOSIT_PAID', depositPaidAt: new Date(), depositMethod: 'STRIPE', depositReference: session.id },
        });
        if (!count) this.logger.warn(`Acompte ${session.id} reçu pour le devis ${quoteId} au statut ${quote.status} : remboursement à vérifier`);
      });
    } catch (e) {
      if (isUniqueViolation(e)) return;
      throw e;
    }
  }

  /** Même 404 pour un lien inconnu, révoqué ou expiré : rien n'est révélé sur les tokens existants. */
  private async resolve(token: string) {
    const signedToken = await this.prisma.signedToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!signedToken || signedToken.revokedAt || signedToken.expiresAt <= new Date()) throw new NotFoundException('Lien invalide ou expiré');
    return signedToken;
  }
}
