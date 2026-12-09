import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { hashInvitationToken } from '../src/team/invitation-token.js';
import { inviteMember, tokenOf } from './invite.js';

type Invite = { url: string; expiresAt: string; emailSent: boolean };

// Nécessite PostgreSQL migré (npm run db:deploy). Sans RESEND_API_KEY, l'email ne part pas : le lien est renvoyé.
describe('Équipe : invitations et rôles (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const email = (label: string) => `${label}+${run}@team.e2e.test`;

  beforeAll(async () => {
    delete process.env.RESEND_API_KEY;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@team.e2e.test` } } } } });
    await app.close();
  });

  async function registerOrg(label: string) {
    const agent = request.agent(app.getHttpServer());
    const res = await agent.post('/auth/register').send({ organizationName: `Org ${label}`, name: 'Patron', email: email(label), password: 'motdepasse-e2e' }).expect(201);
    return { agent, user: res.body as AuthUser };
  }

  it("invite par lien à usage unique : l'invité choisit son mot de passe et rejoint l'organisation avec le rôle prévu", async () => {
    const { agent: owner, user } = await registerOrg('inv');
    const invite = (await owner.post('/team/invitations').send({ email: email('inv-new'), role: 'OWNER' }).expect(201)).body as Invite;
    expect(invite.emailSent).toBe(false);
    const token = tokenOf(invite.url);
    // Seul le hash est en base.
    expect(await prisma.invitation.count({ where: { tokenHash: token } })).toBe(0);
    expect(await prisma.invitation.count({ where: { tokenHash: hashInvitationToken(token) } })).toBe(1);

    expect((await owner.get('/team/invitations').expect(200)).body).toMatchObject([{ email: email('inv-new'), role: 'OWNER' }]);
    expect((await request(app.getHttpServer()).get(`/auth/invitations/${token}`).expect(200)).body).toEqual({
      email: email('inv-new'),
      role: 'OWNER',
      organization: { name: 'Org inv' },
    });
    await request(app.getHttpServer()).post(`/auth/invitations/${token}/accept`).send({ name: 'Associé', password: 'court' }).expect(400);

    const guest = request.agent(app.getHttpServer());
    const joined = (await guest.post(`/auth/invitations/${token}/accept`).send({ name: 'Associé', password: 'motdepasse-e2e' }).expect(201)).body as AuthUser;
    expect(joined).toMatchObject({ email: email('inv-new'), role: 'OWNER', organizationId: user.organizationId, name: 'Associé' });
    await guest.get('/team').expect(200);
    await request(app.getHttpServer()).post('/auth/login').send({ email: email('inv-new'), password: 'motdepasse-e2e' }).expect(200);

    // Usage unique, et plus listée.
    await request(app.getHttpServer()).post(`/auth/invitations/${token}/accept`).send({ name: 'Bis', password: 'motdepasse-e2e' }).expect(404);
    expect((await owner.get('/team/invitations').expect(200)).body).toEqual([]);
    // Email déjà pris par un compte : refusé dès l'invitation.
    await owner.post('/team/invitations').send({ email: email('inv-new'), role: 'COLLABORATOR' }).expect(409);
  });

  it('refuse un lien révoqué, remplacé ou expiré', async () => {
    const { agent: owner } = await registerOrg('rev');
    const first = tokenOf(((await owner.post('/team/invitations').send({ email: email('rev-a'), role: 'COLLABORATOR' }).expect(201)).body as Invite).url);
    const second = tokenOf(((await owner.post('/team/invitations').send({ email: email('rev-a'), role: 'COLLABORATOR' }).expect(201)).body as Invite).url);
    await request(app.getHttpServer()).get(`/auth/invitations/${first}`).expect(404);

    const [pending] = (await owner.get('/team/invitations').expect(200)).body as { id: string }[];
    const other = await registerOrg('rev-other');
    await other.agent.delete(`/team/invitations/${pending.id}`).expect(404);
    await owner.delete(`/team/invitations/${pending.id}`).expect(204);
    await request(app.getHttpServer()).post(`/auth/invitations/${second}/accept`).send({ name: 'X', password: 'motdepasse-e2e' }).expect(404);

    const third = tokenOf(((await owner.post('/team/invitations').send({ email: email('rev-a'), role: 'COLLABORATOR' }).expect(201)).body as Invite).url);
    await prisma.invitation.update({ where: { tokenHash: hashInvitationToken(third) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await request(app.getHttpServer()).post(`/auth/invitations/${third}/accept`).send({ name: 'X', password: 'motdepasse-e2e' }).expect(404);
    expect(await prisma.user.count({ where: { email: email('rev-a') } })).toBe(0);
  });

  it('change les rôles et retire un membre sans jamais laisser l’équipe sans OWNER', async () => {
    const { agent: owner, user: boss } = await registerOrg('roles');
    const { agent: collab, user: member } = await inviteMember(app, owner, email('roles-collab'));

    // Le dernier OWNER ne peut ni se rétrograder ni se retirer.
    await owner.patch(`/team/members/${boss.id}/role`).send({ role: 'COLLABORATOR' }).expect(409);
    await owner.delete(`/team/members/${boss.id}`).expect(409);
    await owner.patch(`/team/members/${member.id}/role`).send({ role: 'ADMIN' }).expect(400);

    // Promotion : effet immédiat sur la session du membre.
    await collab.get('/team').expect(403);
    expect((await owner.patch(`/team/members/${member.id}/role`).send({ role: 'OWNER' }).expect(200)).body).toMatchObject({ role: 'OWNER' });
    await collab.get('/team').expect(200);

    // Deux OWNER se rétrogradent en même temps : un seul y parvient.
    const statuses = await Promise.all([
      owner.patch(`/team/members/${member.id}/role`).send({ role: 'COLLABORATOR' }),
      collab.patch(`/team/members/${boss.id}/role`).send({ role: 'COLLABORATOR' }),
    ]).then((r) => r.map((x) => x.status).sort());
    // 409 si les deux passent le RolesGuard avant le verrou, 403 si le premier a déjà rétrogradé le second.
    expect(statuses[0]).toBe(200);
    expect([403, 409]).toContain(statuses[1]);
    expect(await prisma.user.count({ where: { organizationId: boss.organizationId, role: 'OWNER' } })).toBe(1);
  });

  it('retire un collaborateur : sa session cesse aussitôt, ses notes restent au journal', async () => {
    const { agent: owner, user: boss } = await registerOrg('rm');
    const { agent: collab, user: member } = await inviteMember(app, owner, email('rm-collab'));
    const client = await prisma.client.create({ data: { organizationId: boss.organizationId, name: 'Client' } });
    const intervention = await prisma.intervention.create({ data: { organizationId: boss.organizationId, clientId: client.id } });
    await collab.post(`/interventions/${intervention.id}/notes`).send({ text: 'Note du compagnon' }).expect(201);

    // Une autre organisation ne voit pas ce membre.
    const other = await registerOrg('rm-other');
    await other.agent.delete(`/team/members/${member.id}`).expect(404);
    await other.agent.patch(`/team/members/${member.id}/role`).send({ role: 'OWNER' }).expect(404);

    await owner.delete(`/team/members/${member.id}`).expect(204);
    await collab.get('/interventions').expect(401);
    expect(((await owner.get('/team').expect(200)).body as AuthUser[]).map((u) => u.id)).toEqual([boss.id]);
    const { notes } = (await owner.get(`/interventions/${intervention.id}`).expect(200)).body as { notes: { content: string; author: unknown }[] };
    expect(notes).toEqual([expect.objectContaining({ content: 'Note du compagnon', author: null })]);
  });
});
