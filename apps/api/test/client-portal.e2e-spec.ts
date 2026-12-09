import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Stripe from 'stripe';
import request from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const WEBHOOK_SECRET = 'whsec_e2e_secret';
type ShareResponse = { url: string; expiresAt: string; emailSent: boolean };
const tokenOf = (body: unknown) => (body as ShareResponse).url.split('/portal/')[1];

const items = [{ type: 'LABOR', label: 'Pose carrelage', quantityMilli: 10_000, unitPriceCents: 5000, vatRateBp: 1000 }];

// Nécessite PostgreSQL migré et seedé (npm run db:deploy && npm run db:seed).
describe('Portail client, signature et acompte Stripe (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const createSession = vi.fn<(params: unknown, options: { idempotencyKey: string }) => Promise<{ url: string }>>().mockResolvedValue({ url: 'https://checkout.stripe.test/session' });

  beforeAll(async () => {
    delete process.env.RESEND_API_KEY;
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Stripe)
      .useValue({ checkout: { sessions: { create: createSession } } })
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.stripeEvent.deleteMany({ where: { id: { startsWith: `evt_${run}` } } });
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@portal.e2e.test` } } } } });
    await app.close();
  });

  async function sharedQuote(label: string) {
    const agent = request.agent(app.getHttpServer());
    const res = await agent
      .post('/auth/register')
      .send({ organizationName: `Carrelage ${label}`, name: 'Patron', email: `${label}+${run}@portal.e2e.test`, password: 'motdepasse-e2e' })
      .expect(201);
    const { organizationId } = res.body as AuthUser;
    const client = await prisma.client.create({ data: { organizationId, name: 'Mme Martin', email: 'client@example.test' } });
    const quote = await agent.post('/quotes').send({ clientId: client.id, title: 'Salle de bain', items }).expect(201);
    const quoteId = (quote.body as { id: string }).id;
    const share = await agent.post(`/quotes/${quoteId}/share`).expect(201);
    return { agent, organizationId, quoteId, token: tokenOf(share.body), share: share.body as ShareResponse };
  }

  const server = () => request(app.getHttpServer());

  function stripeEvent(id: string, quoteId: string, organizationId: string, amountTotal: number) {
    const payload = JSON.stringify({
      id,
      object: 'event',
      type: 'checkout.session.completed',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: `cs_${id}`,
          object: 'checkout.session',
          payment_status: 'paid',
          amount_total: amountTotal,
          currency: 'eur',
          metadata: { quoteId, organizationId },
        },
      },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return server().post('/webhooks/stripe').set('Content-Type', 'application/json').set('Stripe-Signature', signature).send(payload);
  }

  it('partage : lien hashé en base, devis envoyé, ancien lien révoqué au nouveau partage', async () => {
    const { agent, quoteId, token, share } = await sharedQuote('share');
    expect(share).toMatchObject({ emailSent: false }); // sans RESEND_API_KEY l'email est seulement logué
    const stored = await prisma.signedToken.findFirstOrThrow({ where: { quoteId } });
    expect(stored.tokenHash).not.toContain(token);

    const view = await server().get(`/portal/${token}`).expect(200);
    expect(view.body).toMatchObject({ status: 'SENT', title: 'Salle de bain', organization: { name: 'Carrelage share' } });
    expect(view.body).not.toHaveProperty('signerIp');

    const reshare = await agent.post(`/quotes/${quoteId}/share`).expect(201);
    await server().get(`/portal/${token}`).expect(404);
    await server().get(`/portal/${tokenOf(reshare.body)}`).expect(200);
    await server().get('/portal/inconnu').expect(404);
    await server().post(`/quotes/${quoteId}/share`).expect(401);
  });

  it('refuse un lien expiré', async () => {
    const { quoteId, token } = await sharedQuote('expired');
    await prisma.signedToken.updateMany({ where: { quoteId }, data: { createdAt: new Date(Date.now() - 2000), expiresAt: new Date(Date.now() - 1000) } });
    await server().get(`/portal/${token}`).expect(404);
    await server().post(`/portal/${token}/sign`).send({ signerName: 'Mme Martin', consent: true }).expect(404);
  });

  it('signe avec nom, horodatage et IP, une seule fois, consentement obligatoire', async () => {
    const { quoteId, token } = await sharedQuote('sign');
    await server().post(`/portal/${token}/checkout-deposit`).expect(409); // pas encore signé
    await server().post(`/portal/${token}/sign`).send({ signerName: 'Mme Martin', consent: false }).expect(400);

    const before = Date.now();
    const res = await server().post(`/portal/${token}/sign`).send({ signerName: ' Mme Martin ', consent: true }).expect(200);
    expect(res.body).toMatchObject({ status: 'SIGNED', signerName: 'Mme Martin' });
    const quote = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });
    expect(quote.signedAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(quote.signerIp).toMatch(/127\.0\.0\.1|::1/);

    await server().post(`/portal/${token}/sign`).send({ signerName: 'Autre', consent: true }).expect(409);
  });

  it('refus client : motif enregistré, devis DECLINED, plus signable', async () => {
    const { quoteId, token } = await sharedQuote('decline');
    const res = await server().post(`/portal/${token}/decline`).send({ reason: ' Trop cher ' }).expect(200);
    expect(res.body).toMatchObject({ status: 'DECLINED', declineReason: 'Trop cher' });
    const quote = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });
    expect(quote.declinedAt).toBeInstanceOf(Date);
    await server().post(`/portal/${token}/decline`).send({}).expect(409);
    await server().post(`/portal/${token}/sign`).send({ signerName: 'Mme Martin', consent: true }).expect(409);
  });

  it('PDF du devis via le lien, 404 sur un lien révoqué', async () => {
    const { agent, quoteId, token } = await sharedQuote('pdf');
    const res = await server().get(`/portal/${token}/pdf`).expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    await agent.post(`/quotes/${quoteId}/share`).expect(201);
    await server().get(`/portal/${token}/pdf`).expect(404);
  });

  it("crée une session Checkout du montant exact de l'acompte", async () => {
    const { quoteId, token } = await sharedQuote('checkout');
    await server().post(`/portal/${token}/sign`).send({ signerName: 'Mme Martin', consent: true }).expect(200);
    const { depositCents } = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });
    expect(depositCents).toBe(16_500); // 30 % de 550 € TTC

    const res = await server().post(`/portal/${token}/checkout-deposit`).expect(201);
    expect(res.body).toEqual({ url: 'https://checkout.stripe.test/session' });
    const [params, options] = createSession.mock.lastCall!;
    expect(params).toMatchObject({ mode: 'payment', metadata: { quoteId }, line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: depositCents } }] });
    expect(options.idempotencyKey).toMatch(/^deposit-/);
  });

  it('webhook : signature vérifiée et acompte appliqué une seule fois même si Stripe rejoue', async () => {
    const { organizationId, quoteId, token } = await sharedQuote('webhook');
    await server().post(`/portal/${token}/sign`).send({ signerName: 'Mme Martin', consent: true }).expect(200);
    const { depositCents } = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });

    await server().post('/webhooks/stripe').set('Stripe-Signature', 't=1,v1=faux').send({ id: 'evt_x' }).expect(400);

    const eventId = `evt_${run}_paid`;
    // Livraisons concurrentes puis rejeu : un seul traitement.
    const deliveries = await Promise.all([1, 2, 3].map(() => stripeEvent(eventId, quoteId, organizationId, depositCents)));
    deliveries.forEach((r) => expect(r.status).toBe(200));
    const paid = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });
    expect(paid).toMatchObject({ status: 'DEPOSIT_PAID', depositMethod: 'STRIPE' });
    expect(paid.depositReference).toBeTruthy();

    await stripeEvent(eventId, quoteId, organizationId, depositCents).expect(200);
    expect(await prisma.stripeEvent.count({ where: { id: eventId } })).toBe(1);
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } })).depositPaidAt).toEqual(paid.depositPaidAt);
  });

  it("webhook : n'applique pas un montant différent de l'acompte", async () => {
    const { organizationId, quoteId, token } = await sharedQuote('amount');
    await server().post(`/portal/${token}/sign`).send({ signerName: 'Mme Martin', consent: true }).expect(200);
    await stripeEvent(`evt_${run}_amount`, quoteId, organizationId, 1).expect(200);
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } })).status).toBe('SIGNED');
  });
});
