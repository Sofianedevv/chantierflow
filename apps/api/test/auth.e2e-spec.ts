import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { DEMO_EMAIL } from '../src/auth/auth.constants.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { inviteMember } from './invite.js';

// Nécessite PostgreSQL migré et seedé (npm run db:deploy && npm run db:seed).
describe('Auth, RBAC et isolation multi-tenant (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const email = (label: string) => `${label}+${run}@e2e.test`;
  const password = 'motdepasse-e2e';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // La suppression de l'organisation cascade sur ses utilisateurs et ses données.
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@e2e.test` } } } } });
    await app.close();
  });

  async function registerOrg(label: string) {
    const agent = request.agent(app.getHttpServer());
    const res = await agent
      .post('/auth/register')
      .send({ organizationName: `Org ${label}`, name: `Patron ${label}`, email: email(label), password })
      .expect(201);
    return { agent, user: res.body as AuthUser };
  }

  it('refuse une route protégée sans session (401)', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it('connexion démo en 1 clic : cookie HttpOnly et /auth/me', async () => {
    const agent = request.agent(app.getHttpServer());
    const res = await agent.post('/auth/demo').expect(200);

    expect(res.body).toMatchObject({ email: DEMO_EMAIL, role: 'OWNER' });
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(res.get('Set-Cookie')?.[0]).toMatch(/^access_token=.+HttpOnly/i);

    const me = await agent.get('/auth/me').expect(200);
    expect(me.body).toMatchObject({ email: DEMO_EMAIL, organizationId: (res.body as AuthUser).organizationId });
    await agent.get('/quotes').expect(200);
  });

  it('rejette un mauvais mot de passe (401) et un email déjà pris (409)', async () => {
    await registerOrg('dup');
    await request(app.getHttpServer()).post('/auth/login').send({ email: email('dup'), password: 'faux-mdp' }).expect(401);
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ organizationName: 'Autre', name: 'X', email: email('dup'), password })
      .expect(409);
  });

  it('un COLLABORATOR voit les chantiers mais reçoit 403 sur devis, factures et équipe', async () => {
    const { agent: owner, user: ownerUser } = await registerOrg('rbac');
    const { agent: collab, user: created } = await inviteMember(app, owner, email('apprenti'));
    expect(created).toMatchObject({ role: 'COLLABORATOR', organizationId: ownerUser.organizationId });

    await collab.get('/interventions').expect(200);
    await collab.get('/invoices').expect(403);
    await collab.get(`/invoices/${randomUUID()}`).expect(403);
    await collab.get('/quotes').expect(403);
    await collab.get('/team').expect(403);
    await collab.post('/team/invitations').send({ email: email('intrus'), role: 'OWNER' }).expect(403);
    await collab.patch(`/team/members/${created.id}/role`).send({ role: 'OWNER' }).expect(403);
    await collab.delete(`/team/members/${ownerUser.id}`).expect(403);

    await owner.get('/invoices').expect(200);
  });

  it("isole les organisations : B ne lit ni ne modifie les données de A (404)", async () => {
    const a = await registerOrg('orga');
    const b = await registerOrg('orgb');
    const organizationId = a.user.organizationId;
    const client = await prisma.client.create({ data: { organizationId, name: 'Client de A' } });
    const intervention = await prisma.intervention.create({ data: { organizationId, clientId: client.id, notes: { create: { content: 'note A' } } } });
    const quote = await prisma.quote.create({ data: { organizationId, clientId: client.id, title: 'Devis de A' } });

    await b.agent.get(`/interventions/${intervention.id}`).expect(404);
    await b.agent.post(`/interventions/${intervention.id}/notes`).send({ text: 'intrusion' }).expect(404);
    await b.agent.post(`/interventions/${intervention.id}/photos`).send({ type: 'AFTER', key: 'x' }).expect(404);
    await b.agent.patch(`/interventions/${intervention.id}/status`).send({ status: 'DONE' }).expect(404);
    await b.agent.post(`/interventions/${intervention.id}/photos/upload-url`).send({ contentType: 'image/jpeg', size: 10 }).expect(404);
    await b.agent.get(`/quotes/${quote.id}`).expect(404);
    expect((await b.agent.get('/interventions').expect(200)).body).toEqual([]);
    expect((await b.agent.get('/quotes').expect(200)).body).toEqual([]);

    const untouched = await prisma.intervention.findUniqueOrThrow({ where: { id: intervention.id }, include: { photos: true, notes: true } });
    expect(untouched.notes.map((n) => n.content)).toEqual(['note A']);
    expect(untouched.photos).toEqual([]);

    // Contrôle positif : la même requête passe pour A.
    const updated = await a.agent.post(`/interventions/${intervention.id}/notes`).send({ text: 'ajout' }).expect(201);
    expect((updated.body as { notes: { content: string }[] }).notes.map((n) => n.content)).toEqual(['ajout', 'note A']);
    await a.agent.get(`/quotes/${quote.id}`).expect(200);
  });
});
