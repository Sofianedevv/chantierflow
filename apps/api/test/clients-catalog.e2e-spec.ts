import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { demoSiret } from '../src/demo/demo-data.js';

type Body = Record<string, unknown>;
const item = { type: 'LABOR', label: 'Pose', quantityMilli: 1000, unitPriceCents: 10_000, vatRateBp: 1000 };

describe('Clients et catalogue (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@clients.e2e.test` } } } } });
    await app.close();
  });

  async function login(label: string) {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/register')
      // SIRET fictif unique : requis pour facturer un professionnel.
      .send({ organizationName: `Org ${label}`, siret: demoSiret(), name: `Patron ${label}`, email: `${label}+${run}@clients.e2e.test`, password: 'motdepasse-e2e' })
      .expect(201);
    return agent;
  }

  it('crée et modifie un client particulier ou professionnel, et expose sa fiche avec son historique', async () => {
    const agent = await login('clients');
    const intruder = await login('clients-intrus');

    await agent.post('/clients').send({ type: 'COMPANY', name: 'SCI Sans SIRET' }).expect(400);
    const created = await agent.post('/clients').send({ type: 'INDIVIDUAL', name: 'Sophie Martin', email: '', siret: '84512345600017' }).expect(201);
    // SIRET ignoré pour un particulier, chaînes vides enregistrées comme absentes.
    expect(created.body).toMatchObject({ type: 'INDIVIDUAL', name: 'Sophie Martin', email: null, siret: null });
    const { id } = created.body as { id: string };

    const updated = await agent.patch(`/clients/${id}`).send({ type: 'COMPANY', name: 'Martin SARL', siret: '845 123 456 00017', email: 'contact@martin.test' }).expect(200);
    expect(updated.body).toMatchObject({ type: 'COMPANY', siret: '84512345600017', email: 'contact@martin.test' });
    await intruder.patch(`/clients/${id}`).send({ type: 'INDIVIDUAL', name: 'Pirate' }).expect(404);
    await intruder.get(`/clients/${id}`).expect(404);

    const quote = (await agent.post('/quotes').send({ clientId: id, title: 'Fuite', items: [item], depositRateBp: 0 }).expect(201)).body as { id: string };
    for (const status of ['SENT', 'SIGNED']) await agent.patch(`/quotes/${quote.id}/status`).send({ status }).expect(200);
    await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201);

    const detail = (await agent.get(`/clients/${id}`).expect(200)).body as Body & { quotes: Body[]; invoices: Body[] };
    expect(detail).toMatchObject({ name: 'Martin SARL', siret: '84512345600017' });
    expect(detail.quotes).toEqual([expect.objectContaining({ id: quote.id, status: 'INVOICED', client: { id, name: 'Martin SARL' } })]);
    expect(detail.invoices).toHaveLength(1);
    expect(detail.invoices[0]).toMatchObject({ kind: 'INVOICE', quote: { id: quote.id } });
    expect(detail.invoices[0].reference).toMatch(/^FAC-/);
    expect(detail.invoices[0]).not.toHaveProperty('snapshot');
  });

  it('gère un catalogue de prestations par organisation', async () => {
    const agent = await login('catalog');
    const intruder = await login('catalog-intrus');

    await agent.post('/catalog').send({ type: 'LABOR', label: 'Heure', unitPriceCents: 5500, vatRateBp: 700 }).expect(400);
    const created = await agent.post('/catalog').send({ type: 'MATERIAL', label: 'Isolant (ml)', unitPriceCents: 1250, vatRateBp: 550 }).expect(201);
    const { id } = created.body as { id: string };
    expect((await agent.get('/catalog').expect(200)).body).toEqual([{ id, type: 'MATERIAL', label: 'Isolant (ml)', unitPriceCents: 1250, vatRateBp: 550 }]);
    expect((await intruder.get('/catalog').expect(200)).body).toEqual([]);
    await intruder.delete(`/catalog/${id}`).expect(404);
    await agent.delete(`/catalog/${id}`).expect(204);
    expect((await agent.get('/catalog').expect(200)).body).toEqual([]);
  });
});
