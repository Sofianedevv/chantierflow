import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import PDFDocument from 'pdfkit';
import request, { type Response } from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailService } from '../src/common/mail/mail.service.js';
import type { CommercialDocumentSnapshot } from '../src/common/pdf/commercial-document.js';
import { demoSiret } from '../src/demo/demo-data.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

type Agent = ReturnType<typeof request.agent>;
type Body = Record<string, unknown>;

// supertest ne bufferise pas application/pdf : on lit le flux brut de la réponse.
const binary = (res: Response, cb: (err: Error | null, body: Buffer) => void) => {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
};

// 8 h de pose à 45 € (TVA 10 %) + 2 receveurs à 120 € remisés 10 % (TVA 20 %), remise globale 5 %, acompte 30 %.
const multiVatItems = [
  { type: 'LABOR', label: 'Pose carrelage', quantityMilli: 8000, unitPriceCents: 4500, vatRateBp: 1000 },
  { type: 'MATERIAL', label: 'Receveur de douche', quantityMilli: 2000, unitPriceCents: 12_000, vatRateBp: 2000, discountBp: 1000 },
];

describe('Devis, conversion en facture et PDF (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const password = 'motdepasse-e2e';

  const mail = { send: vi.fn<MailService['send']>() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailService).useValue(mail).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // Le trigger n'empêche pas la suppression : la cascade nettoie organisation, devis et factures.
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@quotes.e2e.test` } } } } });
    await app.close();
  });

  async function setupOrg(label: string) {
    const agent = request.agent(app.getHttpServer());
    const res = await agent
      .post('/auth/register')
      .send({ organizationName: `Plomberie ${label}`, name: `Patron ${label}`, email: `${label}+${run}@quotes.e2e.test`, password })
      .expect(201);
    const { organizationId } = res.body as AuthUser;
    const client = await prisma.client.create({ data: { organizationId, name: `Client ${label}`, address: '3 rue des Lilas, Lyon' } });
    return { agent, organizationId, clientId: client.id };
  }

  async function createQuote(agent: Agent, clientId: string, extra: Body = {}) {
    const res = await agent.post('/quotes').send({ clientId, title: 'Rénovation salle de bain', items: multiVatItems, ...extra }).expect(201);
    return res.body as Body & { id: string };
  }

  async function advance(agent: Agent, id: string, ...statuses: string[]) {
    for (const status of statuses) {
      // L'acompte s'enregistre par Stripe ou par l'encaissement manuel, plus par le changement de statut.
      if (status === 'DEPOSIT_PAID') await agent.post(`/quotes/${id}/deposit`).send({ method: 'TRANSFER' }).expect(200);
      else await agent.patch(`/quotes/${id}/status`).send({ status }).expect(200);
    }
  }

  it('crée un devis multi-TVA et recalcule tous les montants côté serveur', async () => {
    const { agent, clientId } = await setupOrg('multitva');
    const quote = await createQuote(agent, clientId, { globalDiscountBp: 500, totalTtcCents: 1, depositCents: 0 });

    // Base 10 % : 36000 - 5 % = 34200 (TVA 3420) ; base 20 % : 21600 - 5 % = 20520 (TVA 4104).
    expect(quote).toMatchObject({
      status: 'DRAFT',
      depositRateBp: 3000,
      subtotalHtCents: 57_600,
      totalHtCents: 54_720,
      totalVatCents: 7524,
      totalTtcCents: 62_244,
      depositCents: 18_673,
    });
    expect((quote.items as Body[]).map((i) => [i.vatRateBp, i.totalHtCents, i.position])).toEqual([
      [1000, 36_000, 0],
      [2000, 21_600, 1],
    ]);

    // Mise à jour d'un brouillon : nouvelles lignes, montants recalculés, remise globale conservée.
    const updated = await agent
      .patch(`/quotes/${quote.id}`)
      .send({ items: [multiVatItems[0]] })
      .expect(200);
    expect(updated.body).toMatchObject({ globalDiscountBp: 500, totalHtCents: 34_200, totalVatCents: 3420, totalTtcCents: 37_620 });
    expect((updated.body as Body & { items: unknown[] }).items).toHaveLength(1);
  });

  it('rejette les DTO invalides et un client d’une autre organisation', async () => {
    const { agent, clientId } = await setupOrg('dto');
    const other = await setupOrg('dto-other');
    await agent.post('/quotes').send({ clientId, title: 'X', items: [] }).expect(400);
    await agent.post('/quotes').send({ clientId, title: 'X', items: [{ ...multiVatItems[0], vatRateBp: 20_000 }] }).expect(400);
    await agent.post('/quotes').send({ clientId, title: 'X', items: [{ ...multiVatItems[0], quantityMilli: 1.5 }] }).expect(400);
    await agent.post('/quotes').send({ clientId: other.clientId, title: 'X', items: multiVatItems }).expect(400);
    const quote = await createQuote(agent, clientId);
    await agent.patch(`/quotes/${quote.id}`).send({}).expect(400);
    await agent.patch(`/quotes/${quote.id}/status`).send({ status: 'INVOICED' }).expect(400);
  });

  it('suit la machine à états et verrouille le devis hors brouillon', async () => {
    const { agent, clientId } = await setupOrg('cycle');
    const quote = await createQuote(agent, clientId);

    await agent.patch(`/quotes/${quote.id}/status`).send({ status: 'SIGNED' }).expect(409);
    await advance(agent, quote.id, 'SENT');
    await agent.patch(`/quotes/${quote.id}`).send({ title: 'Modifié après envoi' }).expect(409);
    await advance(agent, quote.id, 'SIGNED');
    // Avec acompte, ni démarrage du chantier ni facture avant son paiement ; DEPOSIT_PAID ne passe pas par /status.
    await agent.patch(`/quotes/${quote.id}/status`).send({ status: 'IN_PROGRESS' }).expect(409);
    await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(409);
    await agent.patch(`/quotes/${quote.id}/status`).send({ status: 'DEPOSIT_PAID' }).expect(400);

    const signed = await agent.get(`/quotes/${quote.id}`).expect(200);
    expect(signed.body).toMatchObject({ status: 'SIGNED', title: 'Rénovation salle de bain' });
    expect((signed.body as Body).sentAt).toBeTruthy();
    expect((signed.body as Body).signedAt).toBeTruthy();
  });

  it("enregistre l'acompte encaissé manuellement, une seule fois, puis démarre le chantier avec son intervention", async () => {
    const { agent, clientId } = await setupOrg('deposit');
    const intruder = await setupOrg('deposit-intrus');
    const quote = await createQuote(agent, clientId);

    // Pas d'acompte avant la signature, ni de mode de règlement inconnu ou réservé à Stripe.
    await agent.post(`/quotes/${quote.id}/deposit`).send({ method: 'CASH' }).expect(409);
    await advance(agent, quote.id, 'SENT', 'SIGNED');
    await agent.post(`/quotes/${quote.id}/deposit`).send({ method: 'STRIPE' }).expect(400);
    await intruder.agent.post(`/quotes/${quote.id}/deposit`).send({ method: 'CASH' }).expect(404);

    const paidAt = '2026-12-01T10:00:00.000Z';
    const attempts = await Promise.all(
      [1, 2].map(() => agent.post(`/quotes/${quote.id}/deposit`).send({ method: 'CHECK', paidAt, reference: 'Chèque 0042' })),
    );
    expect(attempts.map((r) => r.status)).toEqual([200, 200]);
    expect(attempts[0].body).toMatchObject({ status: 'DEPOSIT_PAID', depositPaidAt: paidAt, depositMethod: 'CHECK', depositReference: 'Chèque 0042' });
    // Rejouer l'encaissement ne réécrit pas la trace.
    const replay = await agent.post(`/quotes/${quote.id}/deposit`).send({ method: 'CASH' }).expect(200);
    expect(replay.body).toMatchObject({ status: 'DEPOSIT_PAID', depositMethod: 'CHECK', depositPaidAt: paidAt });

    await advance(agent, quote.id, 'IN_PROGRESS');
    const interventions = await prisma.intervention.findMany({ where: { quoteId: quote.id } });
    expect(interventions).toHaveLength(1);
    expect(interventions[0]).toMatchObject({ clientId });
    expect(interventions[0].startedAt).toBeTruthy();
    // Le chantier apparaît dans la liste des chantiers.
    const list = (await agent.get('/interventions').expect(200)).body as { quote: { id: string } | null }[];
    expect(list.filter((i) => i.quote?.id === quote.id)).toHaveLength(1);

    const invoice = await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201);
    expect(invoice.body).toMatchObject({ depositPaidCents: 19_656, amountDueCents: 45_864 });
  });

  it('facture dès la signature sans acompte, ou dès l’acompte reçu, sans démarrer le chantier', async () => {
    const { agent, clientId } = await setupOrg('early');
    const noDeposit = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, noDeposit.id, 'SENT', 'SIGNED');
    await agent.post(`/quotes/${noDeposit.id}/deposit`).send({ method: 'CASH' }).expect(409);
    await agent.post(`/quotes/${noDeposit.id}/convert-to-invoice`).expect(201);

    const withDeposit = await createQuote(agent, clientId);
    await advance(agent, withDeposit.id, 'SENT', 'SIGNED', 'DEPOSIT_PAID');
    const res = await agent.post(`/quotes/${withDeposit.id}/convert-to-invoice`).expect(201);
    expect(res.body).toMatchObject({ number: 2, depositPaidCents: 19_656 });
  });

  it('convertit en facture en une transaction : numéro séquentiel, montants figés, une seule facture même en concurrence', async () => {
    const { agent, organizationId, clientId } = await setupOrg('convert');
    const quote = await createQuote(agent, clientId);
    await advance(agent, quote.id, 'SENT', 'SIGNED', 'DEPOSIT_PAID', 'IN_PROGRESS');

    const attempts = await Promise.all([1, 2, 3].map(() => agent.post(`/quotes/${quote.id}/convert-to-invoice`)));
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const invoice = attempts.find((r) => r.status === 201)!.body as Body & { id: string };

    const year = new Date().getFullYear();
    expect(invoice).toMatchObject({
      number: 1,
      reference: `FAC-${year}-0001`,
      status: 'UNPAID',
      // Sans remise globale : TVA 3600 (10 %) + 4320 (20 %) ; acompte versé = 30 % du TTC.
      totalHtCents: 57_600,
      totalVatCents: 7920,
      totalTtcCents: 65_520,
      depositPaidCents: 19_656,
      amountDueCents: 45_864,
    });
    expect(invoice).not.toHaveProperty('snapshot');

    expect((await agent.get(`/quotes/${quote.id}`).expect(200)).body).toMatchObject({ status: 'INVOICED' });
    expect(await prisma.invoice.count({ where: { quoteId: quote.id } })).toBe(1);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).invoiceSequence).toBe(1);

    // Le devis suivant prend le numéro suivant.
    const next = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, next.id, 'SENT', 'SIGNED', 'IN_PROGRESS');
    const second = await agent.post(`/quotes/${next.id}/convert-to-invoice`).expect(201);
    expect(second.body).toMatchObject({ number: 2, reference: `FAC-${year}-0002`, depositPaidCents: 0 });
  });

  it('annule toute la conversion si la création de la facture échoue (rollback)', async () => {
    const { agent, organizationId, clientId } = await setupOrg('rollback');
    const quote = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, quote.id, 'SENT', 'SIGNED', 'IN_PROGRESS');

    // Une facture n° 1 posée sans passer par la séquence : la conversion tombera sur l'unicité (organisation, numéro).
    const squatter = await createQuote(agent, clientId, { depositRateBp: 0 });
    await prisma.invoice.create({
      data: { organizationId, quoteId: squatter.id, number: 1, totalHtCents: 0, totalVatCents: 0, totalTtcCents: 0, amountDueCents: 0, snapshot: {} },
    });

    await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(409);
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } })).status).toBe('IN_PROGRESS');
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).invoiceSequence).toBe(0);
    expect(await prisma.invoice.count({ where: { quoteId: quote.id } })).toBe(0);
  });

  it("garantit l'immutabilité d'une facture émise", async () => {
    const { agent, clientId } = await setupOrg('immutable');
    const quote = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, quote.id, 'SENT', 'SIGNED', 'IN_PROGRESS');
    const { id } = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as { id: string };

    // Ni l'API (pas de route d'écriture, devis verrouillé, double conversion refusée)…
    await agent.patch(`/invoices/${id}`).send({ totalTtcCents: 1 }).expect(404);
    await agent.patch(`/quotes/${quote.id}`).send({ items: [multiVatItems[1]] }).expect(409);
    await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(409);
    // … ni un accès direct à la base (trigger) ne peuvent modifier le contenu émis.
    await expect(prisma.invoice.update({ where: { id }, data: { totalTtcCents: 1, totalHtCents: 1, totalVatCents: 0 } })).rejects.toThrow();
    await expect(prisma.invoice.update({ where: { id }, data: { number: 99 } })).rejects.toThrow();
    await expect(prisma.invoice.update({ where: { id }, data: { snapshot: {} } })).rejects.toThrow();

    // Les coordonnées client sont figées : renommer le client ne change pas la facture.
    await prisma.client.update({ where: { id: clientId }, data: { name: 'Nouveau nom' } });
    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    expect((stored.snapshot as CommercialDocumentSnapshot).client.name).toBe('Client immutable');
    expect(stored.totalTtcCents).toBe(65_520);

    // Le paiement reste possible : seuls status / paid_at / due_at évoluent.
    const paid = await prisma.invoice.update({ where: { id }, data: { status: 'PAID', paidAt: new Date() } });
    expect(paid).toMatchObject({ status: 'PAID', totalTtcCents: stored.totalTtcCents });
  });

  it('calcule côté serveur la TVA 5,5 % et 0 %, et refuse un taux hors barème', async () => {
    const { agent, clientId } = await setupOrg('tva');
    const items = [
      { type: 'MATERIAL', label: 'Isolant', quantityMilli: 3000, unitPriceCents: 33_333, vatRateBp: 550 },
      { type: 'LABOR', label: 'Sous-traitance autoliquidée', quantityMilli: 1000, unitPriceCents: 50_000, vatRateBp: 0 },
    ];
    const quote = await createQuote(agent, clientId, { items });
    expect(quote).toMatchObject({ totalHtCents: 149_999, totalVatCents: 5500, totalTtcCents: 155_499, depositCents: 46_650 });
    await agent.post('/quotes').send({ clientId, title: 'X', items: [{ ...items[0], vatRateBp: 700 }] }).expect(400);
  });

  it('refuse, annule, duplique et supprime un devis selon son statut', async () => {
    const { agent, clientId } = await setupOrg('lifecycle');
    const intruder = await setupOrg('lifecycle-intrus');

    // Refus : seulement depuis SENT, et définitif.
    const declined = await createQuote(agent, clientId, { globalDiscountBp: 500 });
    await agent.patch(`/quotes/${declined.id}/status`).send({ status: 'DECLINED' }).expect(409);
    await advance(agent, declined.id, 'SENT', 'DECLINED');
    await agent.patch(`/quotes/${declined.id}/status`).send({ status: 'SIGNED' }).expect(409);
    // PAID ne s'obtient que par l'encaissement de la facture.
    await agent.patch(`/quotes/${declined.id}/status`).send({ status: 'PAID' }).expect(400);

    // Duplication d'un devis refusé : nouveau brouillon, mêmes lignes et montants, sans trace de cycle de vie.
    const copy = (await agent.post(`/quotes/${declined.id}/duplicate`).expect(201)).body as Body & { id: string; items: Body[] };
    expect(copy).toMatchObject({
      status: 'DRAFT',
      title: 'Rénovation salle de bain (copie)',
      clientId,
      globalDiscountBp: 500,
      totalTtcCents: declined.totalTtcCents,
      sentAt: null,
      validUntil: null,
    });
    expect(copy.id).not.toBe(declined.id);
    expect(copy.items.map((i) => i.label)).toEqual(multiVatItems.map((i) => i.label));
    await intruder.agent.post(`/quotes/${declined.id}/duplicate`).expect(404);

    // Suppression : brouillon uniquement, isolée par organisation.
    await agent.delete(`/quotes/${declined.id}`).expect(409);
    await intruder.agent.delete(`/quotes/${copy.id}`).expect(404);
    await agent.delete(`/quotes/${copy.id}`).expect(204);
    await agent.get(`/quotes/${copy.id}`).expect(404);

    // Annulation : possible jusqu'au chantier en cours, plus une fois facturé (avoir).
    const cancelled = await createQuote(agent, clientId);
    await advance(agent, cancelled.id, 'SENT', 'SIGNED', 'DEPOSIT_PAID', 'CANCELLED');
    expect((await agent.get(`/quotes/${cancelled.id}`).expect(200)).body).toMatchObject({ status: 'CANCELLED' });
    const invoiced = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, invoiced.id, 'SENT', 'SIGNED');
    await agent.post(`/quotes/${invoiced.id}/convert-to-invoice`).expect(201);
    await agent.patch(`/quotes/${invoiced.id}/status`).send({ status: 'CANCELLED' }).expect(409);
  });

  it('encaisse une facture : mode et date de règlement, devis payé, idempotent', async () => {
    const { agent, clientId } = await setupOrg('payment');
    const intruder = await setupOrg('payment-intrus');
    const quote = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, quote.id, 'SENT', 'SIGNED');
    const { id, dueAt, issuedAt } = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as Body & { id: string };
    // Échéance à 30 jours de l'émission.
    expect(new Date(dueAt as string).getTime() - new Date(issuedAt as string).getTime()).toBe(30 * 86_400_000);

    await agent.post(`/invoices/${id}/payment`).send({ method: 'STRIPE' }).expect(400);
    await intruder.agent.post(`/invoices/${id}/payment`).send({ method: 'CASH' }).expect(404);

    const paidAt = '2026-12-05T09:00:00.000Z';
    const paid = await agent.post(`/invoices/${id}/payment`).send({ method: 'CHECK', paidAt, reference: 'Chèque 77' }).expect(200);
    expect(paid.body).toMatchObject({ status: 'PAID', paidAt, paymentMethod: 'CHECK', paymentReference: 'Chèque 77' });
    expect((await agent.get(`/quotes/${quote.id}`).expect(200)).body).toMatchObject({ status: 'PAID' });

    // Rejouer ne réécrit pas la trace ; une facture payée ne se relance ni ne s'annule plus.
    const replay = await agent.post(`/invoices/${id}/payment`).send({ method: 'CASH' }).expect(200);
    expect(replay.body).toMatchObject({ paymentMethod: 'CHECK', paidAt });
    await agent.post(`/invoices/${id}/reminders`).expect(409);
    await agent.post(`/invoices/${id}/credit-note`).expect(409);
  });

  it('relance une facture impayée par email et trace la relance', async () => {
    const { agent, clientId } = await setupOrg('reminder');
    const quote = await createQuote(agent, clientId, { depositRateBp: 0 });
    await advance(agent, quote.id, 'SENT', 'SIGNED');
    const { id, reference } = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as Body & { id: string };

    // Client sans email : rien n'est envoyé ni tracé.
    await agent.post(`/invoices/${id}/reminders`).expect(409);
    await prisma.client.update({ where: { id: clientId }, data: { email: 'client@reminder.e2e.test' } });

    mail.send.mockResolvedValueOnce(false);
    await agent.post(`/invoices/${id}/reminders`).expect(503);
    mail.send.mockResolvedValueOnce(true);
    const res = await agent.post(`/invoices/${id}/reminders`).expect(200);
    expect(res.body).toMatchObject({ reminderCount: 1 });
    expect((res.body as Body).lastReminderAt).toBeTruthy();
    const sent = mail.send.mock.lastCall![0];
    expect(sent.to).toBe('client@reminder.e2e.test');
    expect(sent.subject).toContain(reference);
  });

  it("annule une facture par un avoir en 1 clic, sans la supprimer, puis permet de refacturer", async () => {
    const { agent, organizationId, clientId } = await setupOrg('avoir');
    const intruder = await setupOrg('avoir-intrus');
    const quote = await createQuote(agent, clientId);
    await advance(agent, quote.id, 'SENT', 'SIGNED', 'DEPOSIT_PAID');
    const invoice = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as Body & { id: string };

    await intruder.agent.post(`/invoices/${invoice.id}/credit-note`).expect(404);
    const attempts = await Promise.all([1, 2].map(() => agent.post(`/invoices/${invoice.id}/credit-note`)));
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
    const creditNote = attempts.find((r) => r.status === 201)!.body as Body & { id: string };

    const year = new Date().getFullYear();
    expect(creditNote).toMatchObject({
      kind: 'CREDIT_NOTE',
      creditedInvoiceId: invoice.id,
      number: 1,
      reference: `AV-${year}-0001`,
      totalTtcCents: invoice.totalTtcCents,
      depositPaidCents: invoice.depositPaidCents,
      amountDueCents: invoice.amountDueCents,
    });
    // La facture d'origine est conservée, annulée ; elle ne s'encaisse plus.
    expect((await agent.get(`/invoices/${invoice.id}`).expect(200)).body).toMatchObject({ status: 'CANCELLED', totalTtcCents: invoice.totalTtcCents });
    await agent.post(`/invoices/${invoice.id}/payment`).send({ method: 'CASH' }).expect(409);
    await agent.post(`/invoices/${creditNote.id}/credit-note`).expect(409);

    // Le devis redevient facturable (acompte payé, chantier non démarré) ; la nouvelle facture prend le numéro suivant.
    expect((await agent.get(`/quotes/${quote.id}`).expect(200)).body).toMatchObject({ status: 'DEPOSIT_PAID' });
    const reissued = await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201);
    expect(reissued.body).toMatchObject({ kind: 'INVOICE', number: 2, reference: `FAC-${year}-0002`, depositPaidCents: 19_656 });
    expect(await prisma.invoice.count({ where: { quoteId: quote.id } })).toBe(3);
    expect(await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).toMatchObject({ invoiceSequence: 2, creditNoteSequence: 1 });

    // Le type et le lien de l'avoir sont figés comme le reste du contenu émis.
    await expect(prisma.invoice.update({ where: { id: creditNote.id }, data: { kind: 'INVOICE', creditedInvoiceId: null } })).rejects.toThrow();

    const pdf = await agent.get(`/invoices/${creditNote.id}/pdf`).buffer(true).parse(binary).expect(200);
    expect(pdf.get('Content-Disposition')).toBe(`inline; filename="AV-${year}-0001.pdf"`);
  });

  it('génère les PDF du devis et de la facture, isolés par organisation', async () => {
    const { agent, clientId } = await setupOrg('pdf');
    const intruder = await setupOrg('pdf-intrus');
    const quote = await createQuote(agent, clientId);

    const quotePdf = await agent.get(`/quotes/${quote.id}/pdf`).buffer(true).parse(binary).expect(200);
    expect(quotePdf.get('Content-Type')).toBe('application/pdf');
    expect(quotePdf.get('Content-Disposition')).toMatch(/^inline; filename="DEV-\d{4}-[0-9A-F]{8}\.pdf"$/);
    expect((quotePdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    await advance(agent, quote.id, 'SENT', 'SIGNED', 'DEPOSIT_PAID', 'IN_PROGRESS');
    const { id } = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as { id: string };
    const invoicePdf = await agent.get(`/invoices/${id}/pdf`).buffer(true).parse(binary).expect(200);
    expect(invoicePdf.get('Content-Disposition')).toBe(`inline; filename="FAC-${new Date().getFullYear()}-0001.pdf"`);
    expect((invoicePdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    await intruder.agent.get(`/quotes/${quote.id}/pdf`).expect(404);
    await intruder.agent.get(`/invoices/${id}/pdf`).expect(404);
    await intruder.agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(404);
  });

  it('émet une facture Factur-X et la transmet à la Plateforme Agréée de démo en B2B seulement', async () => {
    const { agent, organizationId, clientId } = await setupOrg('facturx');
    const intruder = await setupOrg('facturx-intrus');
    const company = await prisma.client.create({ data: { organizationId, type: 'COMPANY', siret: '41234567800021', name: 'SCI Les Tilleuls' } });
    const signedQuote = async (client: string) => {
      const quote = await createQuote(agent, client, { depositRateBp: 0 });
      await advance(agent, quote.id, 'SENT', 'SIGNED');
      return quote.id;
    };
    const invoiceFor = async (client: string) =>
      (await agent.post(`/quotes/${await signedQuote(client)}/convert-to-invoice`).expect(201)).body as { id: string; eInvoiceStatus: string };

    // Sans SIRET d'entreprise, pas de facture B2B (SIREN vendeur obligatoire, BR-FR-10) ; le devis reste facturable ensuite.
    const blocked = await signedQuote(company.id);
    const refusal = await agent.post(`/quotes/${blocked}/convert-to-invoice`).expect(409);
    expect((refusal.body as Body).message).toMatch(/SIRET de votre entreprise/);
    expect((await agent.get(`/quotes/${blocked}`).expect(200)).body).toMatchObject({ status: 'SIGNED' });
    const sellerSiret = demoSiret();
    await prisma.organization.update({ where: { id: organizationId }, data: { siret: sellerSiret } });

    const b2b = await invoiceFor(company.id);
    expect(b2b.eInvoiceStatus).toBe('READY');
    const xml = await agent.get(`/invoices/${b2b.id}/facturx-xml`).buffer(true).parse(binary).expect(200);
    expect(xml.get('Content-Type')).toBe('application/xml; charset=utf-8');
    const cii = (xml.body as Buffer).toString();
    expect(cii).toContain('<ram:BuyerTradeParty><ram:GlobalID schemeID="0009">41234567800021</ram:GlobalID>');
    expect(cii).toContain('<ram:DuePayableAmount>655.20</ram:DuePayableAmount>');
    expect(cii).toContain(`<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${sellerSiret.slice(0, 9)}</ram:ID>`);
    expect(cii).toContain('<ram:SubjectCode>PMT</ram:SubjectCode>');
    const pdf = ((await agent.get(`/invoices/${b2b.id}/pdf`).buffer(true).parse(binary).expect(200)).body as Buffer).toString('latin1');
    expect(pdf).toContain('/AFRelationship /Alternative');
    expect(pdf).toContain('(factur-x.xml)');

    await intruder.agent.get(`/invoices/${b2b.id}/facturx-xml`).expect(404);
    await intruder.agent.post(`/invoices/${b2b.id}/e-invoice`).expect(404);
    const submitted = (await agent.post(`/invoices/${b2b.id}/e-invoice`).expect(200)).body as Body;
    expect(submitted).toMatchObject({ eInvoiceStatus: 'ACCEPTED', eInvoiceFlowId: expect.stringMatching(/^DEMO-/) as unknown });
    await agent.post(`/invoices/${b2b.id}/e-invoice`).expect(409);

    const b2c = await invoiceFor(clientId);
    expect(b2c.eInvoiceStatus).toBe('NOT_APPLICABLE');
    await agent.post(`/invoices/${b2c.id}/e-invoice`).expect(409);

    // Facture B2B dont le snapshot a perdu le SIRET de l'acheteur : la plateforme refuse le dépôt, la facture reste à transmettre.
    const source = await prisma.invoice.findUniqueOrThrow({ where: { id: b2b.id } });
    const snapshot = source.snapshot as unknown as CommercialDocumentSnapshot;
    const orphan = await prisma.invoice.create({
      data: {
        ...source, id: undefined, number: 99, eInvoiceStatus: 'READY', eInvoiceFlowId: null, eInvoiceSubmittedAt: null, createdAt: undefined, updatedAt: undefined,
        snapshot: { ...snapshot, client: { ...snapshot.client, siret: null } },
      },
    });
    const refused = await agent.post(`/invoices/${orphan.id}/e-invoice`).expect(422);
    expect((refused.body as Body).message).toMatch(/SIRET du client manquant/);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: orphan.id } })).eInvoiceStatus).toBe('READY');

    // Un avoir B2B se dépose comme la facture qu'il annule ; celui d'une facture B2C reste hors dépôt.
    const credit = (await agent.post(`/invoices/${b2b.id}/credit-note`).expect(201)).body as { id: string; eInvoiceStatus: string };
    expect(credit.eInvoiceStatus).toBe('READY');
    expect(((await agent.get(`/invoices/${credit.id}/facturx-xml`).buffer(true).parse(binary).expect(200)).body as Buffer).toString()).toContain('<ram:TypeCode>381</ram:TypeCode>');
    expect((await agent.post(`/invoices/${credit.id}/e-invoice`).expect(200)).body).toMatchObject({ kind: 'CREDIT_NOTE', eInvoiceStatus: 'ACCEPTED' });
    const b2cCredit = (await agent.post(`/invoices/${b2c.id}/credit-note`).expect(201)).body as { id: string; eInvoiceStatus: string };
    expect(b2cCredit.eInvoiceStatus).toBe('NOT_APPLICABLE');
    await agent.post(`/invoices/${b2cCredit.id}/e-invoice`).expect(409);
  });

  it('imprime les mentions légales : décennale sur devis et facture, pénalités et 40 € sur la facture, figées à l’émission', async () => {
    const { agent, organizationId } = await setupOrg('mentions');
    const settings = {
      // SIRET obligatoire pour facturer un professionnel ; fictif et unique (base partagée entre exécutions).
      name: 'Plomberie mentions', legalForm: 'SARL', siret: demoSiret(), vatNumber: 'fr 94 845123456', vatExempt: false, phone: '', email: '', address: '27 rue Paul Bert, 69003 Lyon',
      decennialInsurer: 'Mutuelle Bâtiment Assurances', decennialPolicyNumber: 'DEC-2026-458712', decennialCoverageZone: 'France métropolitaine',
      paymentTermDays: 30, recoveryFeeEuros: 40,
    };
    await agent.put('/organization').send({ ...settings, vatNumber: '' }).expect(400);
    const saved = (await agent.put('/organization').send(settings).expect(200)).body as Body;
    expect(saved).toMatchObject({ vatNumber: 'FR94845123456', siret: settings.siret, decennialInsurer: 'Mutuelle Bâtiment Assurances' });
    expect((await agent.get('/organization').expect(200)).body).toEqual(saved);

    const client = await prisma.client.create({ data: { organizationId, type: 'COMPANY', siret: '41234567800021', name: 'SCI Les Tilleuls' } });
    const quote = await createQuote(agent, client.id);
    const drawn = vi.spyOn(PDFDocument.prototype, 'text');
    const pdfText = async (path: string) => {
      drawn.mockClear();
      await agent.get(path).buffer(true).parse(binary).expect(200);
      return drawn.mock.calls.map(([t]) => String(t)).join('\n');
    };
    const decennial = 'Assurance responsabilité civile décennale : Mutuelle Bâtiment Assurances, contrat n° DEC-2026-458712, couverture géographique : France métropolitaine.';

    const quoteText = await pdfText(`/quotes/${quote.id}/pdf`);
    expect(quoteText).toContain(decennial);
    expect(quoteText).not.toContain('40 €');

    await advance(agent, quote.id, 'SENT', 'SIGNED', 'DEPOSIT_PAID');
    const { id } = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as { id: string };
    // Changer d'assureur ensuite ne modifie pas une facture déjà émise.
    await agent.put('/organization').send({ ...settings, decennialInsurer: 'Autre assureur' }).expect(200);
    const invoiceText = await pdfText(`/invoices/${id}/pdf`);
    drawn.mockRestore();
    expect(invoiceText).toContain(decennial);
    expect(invoiceText).toContain('TVA intracommunautaire FR94845123456');
    expect(invoiceText).toMatch(/Date d'échéance du règlement : \d{2}\/\d{2}\/\d{4}\./);
    expect(invoiceText).toContain('Pas d’escompte pour règlement anticipé.');
    expect(invoiceText).toContain('pénalités sont exigibles dès le jour suivant la date d’échéance');
    expect(invoiceText).toContain('Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € (art. L441-10 du Code de commerce).');
  });
});
