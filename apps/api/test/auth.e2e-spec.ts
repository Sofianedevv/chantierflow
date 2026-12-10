import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@telio/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { StorageDisk } from '@nestjs/storage';
import { DEMO_THROTTLE } from '../src/auth/auth.constants.js';
import { MailService } from '../src/common/mail/mail.service.js';
import { purgeOrganizations } from '../src/demo/demo-data.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { inviteMember } from './invite.js';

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

  it('connexion démo en 1 clic : une organisation jetable par visiteur, purgée avec ses fichiers', async () => {
    const disk = app.get(StorageDisk);
    const demo = async () => {
      const agent = request.agent(app.getHttpServer());
      const res = await agent.post('/auth/demo').expect(200);
      expect(res.get('Set-Cookie')?.[0]).toMatch(/^access_token=.+HttpOnly/i);
      return { agent, user: res.body as AuthUser };
    };
    const a = await demo();
    const b = await demo();
    expect(a.user.role).toBe('OWNER');
    expect(a.user.email).toMatch(/^marc\.durand\+\w+@durand-plomberie\.fr$/);
    expect(a.user).not.toHaveProperty('passwordHash');
    expect(a.user.emailVerifiedAt).not.toBeNull(); // pas de bandeau de confirmation en démo
    expect((await a.agent.get('/auth/me').expect(200)).body).toMatchObject(a.user);
    expect(b.user.organizationId).not.toBe(a.user.organizationId);

    const org = await prisma.organization.findUniqueOrThrow({ where: { id: a.user.organizationId } });
    expect(org.demoExpiresAt!.getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);

    // Ce qu'un visiteur modifie reste invisible pour l'autre.
    const quotes = (await a.agent.get('/quotes').expect(200)).body as { id: string; status: string }[];
    expect(new Set(quotes.map((q) => q.status))).toEqual(new Set(['DRAFT', 'SENT', 'DECLINED', 'SIGNED', 'IN_PROGRESS', 'PAID', 'INVOICED']));
    const draft = quotes.find((q) => q.status === 'DRAFT')!;
    await a.agent.delete(`/quotes/${draft.id}`).expect(204);
    expect((await b.agent.get('/quotes').expect(200)).body).toHaveLength(quotes.length);
    await b.agent.get(`/quotes/${quotes[0].id}`).expect(404);

    // Expirée : données et photos disparaissent ; l'autre démo n'est pas touchée.
    const photoKeys = (await prisma.interventionPhoto.findMany({ where: { intervention: { organizationId: org.id } } })).map((p) => p.storageKey);
    expect(photoKeys).toHaveLength(2);
    expect(await disk.exists(photoKeys[0])).toBe(true);
    await prisma.organization.update({ where: { id: org.id }, data: { demoExpiresAt: new Date(Date.now() - 1) } });
    expect(await purgeOrganizations(prisma, disk, { demoExpiresAt: { lt: new Date() } })).toBe(1);
    expect(await prisma.organization.count({ where: { id: org.id } })).toBe(0);
    expect(await disk.exists(photoKeys[0])).toBe(false);
    await a.agent.get('/auth/me').expect(401);
    await b.agent.get('/quotes').expect(200);
    await purgeOrganizations(prisma, disk, { id: b.user.organizationId });
  });

  it('limite la démo par IP (429 au-delà de DEMO_THROTTLE.limit)', async () => {
    // Le test précédent a déjà consommé 2 démos sur la même IP (même app, compteur en mémoire).
    for (let i = 2; i < DEMO_THROTTLE.limit; i++) await request(app.getHttpServer()).post('/auth/demo').expect(200);
    const before = await prisma.organization.count();
    await request(app.getHttpServer()).post('/auth/demo').expect(429);
    expect(await prisma.organization.count()).toBe(before);
  });

  it('inscription : crée Organization + OWNER et ouvre la session aussitôt', async () => {
    const agent = request.agent(app.getHttpServer());
    const siret = String(Date.now()).padStart(14, '9'); // SIRET unique en base : différent à chaque exécution
    const res = await agent
      .post('/auth/register')
      .send({ organizationName: 'Org signup', siret, name: 'Patron signup', email: email('signup'), password })
      .expect(201);
    expect(res.get('Set-Cookie')?.[0]).toMatch(/^access_token=.+HttpOnly/i);
    const user = res.body as AuthUser;
    expect(user).toMatchObject({ role: 'OWNER', email: email('signup') });
    expect(user).not.toHaveProperty('passwordHash');
    expect(await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId } })).toMatchObject({ name: 'Org signup', siret, demoExpiresAt: null });
    expect((await agent.get('/auth/me').expect(200)).body).toMatchObject(user);
  });

  it('rejette un mauvais mot de passe (401) et un email déjà pris (409)', async () => {
    await registerOrg('dup');
    await request(app.getHttpServer()).post('/auth/login').send({ email: email('dup'), password: 'faux-mdp' }).expect(401);
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ organizationName: 'Autre', name: 'X', email: email('dup'), password })
      .expect(409);
  });

  describe('Continuer avec Google', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    const enableGoogle = () => {
      vi.stubEnv('GOOGLE_CLIENT_ID', 'client-e2e');
      vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret-e2e');
    };
    // Réponse du token endpoint de Google : l'ID token n'est lu que pour ses claims (reçu en direct, en HTTPS).
    const mockGoogle = (claims: Record<string, unknown>) => {
      const payload = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'client-e2e', exp: Date.now() / 1000 + 300, email_verified: true, ...claims })).toString('base64url');
      return vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ id_token: `e30.${payload}.sig` }));
    };
    /** Parcours navigateur : /auth/google pose le cookie `state`, Google revient sur le callback avec le code. */
    const googleLogin = async (claims: Record<string, unknown>) => {
      const agent = request.agent(app.getHttpServer());
      const start = await agent.get('/auth/google').expect(302);
      const authorize = new URL(start.get('Location')!);
      expect(authorize.origin).toBe('https://accounts.google.com');
      const fetch = mockGoogle(claims);
      const callback = await agent.get('/auth/google/callback').query({ code: 'code-e2e', state: authorize.searchParams.get('state') }).expect(302);
      return { agent, callback, fetch };
    };

    it('sans clés : désactivé, sans planter', async () => {
      vi.stubEnv('GOOGLE_CLIENT_ID', '');
      expect((await request(app.getHttpServer()).get('/auth/providers').expect(200)).body).toEqual({ googleEnabled: false });
      const res = await request(app.getHttpServer()).get('/auth/google').expect(302);
      expect(res.get('Location')).toBe('/login?error=google_unavailable');
    });

    it("nouveau compte : crée l'entreprise et son OWNER, puis ouvre la session", async () => {
      enableGoogle();
      expect((await request(app.getHttpServer()).get('/auth/providers').expect(200)).body).toEqual({ googleEnabled: true });
      const { agent, callback, fetch } = await googleLogin({ sub: `g-new-${run}`, email: email('Google-New').toUpperCase(), name: 'Léa Martin', given_name: 'Léa', picture: 'https://lh3.test/a.png' });
      expect(fetch).toHaveBeenCalledWith('https://oauth2.googleapis.com/token', expect.objectContaining({ method: 'POST' }));
      expect(callback.get('Location')).toBe('/dashboard');
      expect(callback.get('Set-Cookie')?.some((c) => /^access_token=.+HttpOnly/i.test(c))).toBe(true);

      const me = (await agent.get('/auth/me').expect(200)).body as AuthUser;
      expect(me).toMatchObject({ role: 'OWNER', name: 'Léa Martin', email: email('google-new') });
      expect(typeof me.emailVerifiedAt).toBe('string');
      const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id }, include: { organization: true } });
      expect(user).toMatchObject({ googleId: `g-new-${run}`, avatarUrl: 'https://lh3.test/a.png', passwordHash: null });
      expect(user.organization).toMatchObject({ name: 'Entreprise de Léa', siret: null, demoExpiresAt: null });

      // Sans mot de passe, la connexion classique est refusée.
      await request(app.getHttpServer()).post('/auth/login').send({ email: email('google-new'), password: 'nimporte-quoi' }).expect(401);
      // Second passage : même compte, pas de nouvelle entreprise.
      const again = await googleLogin({ sub: `g-new-${run}`, email: email('google-new'), name: 'Léa Martin' });
      expect((await again.agent.get('/auth/me').expect(200)).body).toMatchObject({ id: me.id });
      expect(await prisma.organization.count({ where: { users: { some: { email: email('google-new') } } } })).toBe(1);
    });

    it("compte existant par email : lie le Google ID et connecte, sans changer d'entreprise", async () => {
      enableGoogle();
      const { user: existing } = await registerOrg('google-link');
      const { agent, callback } = await googleLogin({ sub: `g-link-${run}`, email: email('google-link'), name: 'Autre nom' });
      expect(callback.get('Location')).toBe('/dashboard');
      // L'adresse vérifiée par Google vaut confirmation.
      const me = (await agent.get('/auth/me').expect(200)).body as AuthUser;
      expect({ ...me, emailVerifiedAt: null }).toEqual(existing);
      expect(typeof me.emailVerifiedAt).toBe('string');
      expect(await prisma.user.findUniqueOrThrow({ where: { id: existing.id } })).toMatchObject({ googleId: `g-link-${run}`, name: `Patron google-link` });
      // Le mot de passe reste valable.
      await request(app.getHttpServer()).post('/auth/login').send({ email: email('google-link'), password }).expect(200);
    });

    it("refuse un state absent ou falsifié, un email non vérifié et l'annulation", async () => {
      enableGoogle();
      const forged = await request(app.getHttpServer()).get('/auth/google/callback').query({ code: 'x', state: 'forge' }).expect(302);
      expect(forged.get('Location')).toBe('/login?error=google');
      const cancelled = await request(app.getHttpServer()).get('/auth/google/callback').query({ error: 'access_denied' }).expect(302);
      expect(cancelled.get('Location')).toBe('/login?error=google_cancelled');

      const unverified = await googleLogin({ sub: `g-unverified-${run}`, email: email('google-unverified'), email_verified: false });
      expect(unverified.callback.get('Location')).toBe('/login?error=google');
      expect(unverified.callback.get('Set-Cookie')?.some((c) => c.startsWith('access_token='))).toBeFalsy();
      expect(await prisma.user.count({ where: { email: email('google-unverified') } })).toBe(0);
    });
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

  it("confirmation d'email : envoyée à l'inscription, lien à usage unique, lien invalide ou expiré refusé", async () => {
    const send = vi.spyOn(MailService.prototype, 'send');
    const tokenSent = () => (send.mock.lastCall![0].text.match(/verify-email\?token=([\w-]+)/) ?? [])[1];
    const verify = (token: string) => request(app.getHttpServer()).post('/auth/verify-email').send({ token });

    const { agent, user } = await registerOrg('verify');
    expect(user.emailVerifiedAt).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.lastCall![0].to).toBe(user.email);
    expect(send.mock.lastCall![0].subject).toContain('confirmez');
    const token = tokenSent();
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.emailVerificationTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.emailVerificationExpiresAt!.getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);

    expect((await verify('inconnu').expect(400)).body).toMatchObject({ message: 'Lien de confirmation invalide ou expiré' });
    await verify('').expect(400);
    await verify(token).expect(204);
    expect(typeof ((await agent.get('/auth/me').expect(200)).body as AuthUser).emailVerifiedAt).toBe('string');
    await verify(token).expect(400);
    await agent.post('/auth/resend-verification').expect(400);

    // Renvoi : nouveau lien, l'ancien ne vaut plus ; un lien expiré est refusé.
    const other = await registerOrg('verify-resend');
    const first = tokenSent();
    await request(app.getHttpServer()).post('/auth/resend-verification').expect(401);
    await other.agent.post('/auth/resend-verification').expect(204);
    expect(send).toHaveBeenCalledTimes(3);
    const second = tokenSent();
    expect(second).not.toBe(first);
    await verify(first).expect(400);
    await prisma.user.update({ where: { id: other.user.id }, data: { emailVerificationExpiresAt: new Date(Date.now() - 1000) } });
    await verify(second).expect(400);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: other.user.id } })).toMatchObject({ emailVerifiedAt: null });
    send.mockRestore();
  });

  it('mot de passe oublié : réponse identique, lien à usage unique, lien expiré refusé', async () => {
    const { user } = await registerOrg('reset');
    const send = vi.spyOn(MailService.prototype, 'send');
    const forgot = async (address: string) => (await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: address }).expect(200)).body as unknown;
    const tokenSent = () => (send.mock.lastCall![0].text.match(/token=([\w-]+)/) ?? [])[1];

    // Même réponse pour un email inconnu : seul l'email existant déclenche un envoi.
    expect(await forgot(email('inconnu'))).toEqual(await forgot(user.email.toUpperCase()));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.lastCall![0].to).toBe(user.email);
    const token = tokenSent();
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.passwordResetTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.passwordResetTokenHash).not.toContain(token);

    const reset = (t: string) => request(app.getHttpServer()).post('/auth/reset-password').send({ token: t, newPassword: 'nouveau-mdp-e2e' });
    await reset(token).expect(204);
    await request(app.getHttpServer()).post('/auth/login').send({ email: user.email, password }).expect(401);
    await request(app.getHttpServer()).post('/auth/login').send({ email: user.email, password: 'nouveau-mdp-e2e' }).expect(200);
    expect((await reset(token).expect(400)).body).toMatchObject({ message: 'Lien de réinitialisation invalide ou expiré' });

    await forgot(user.email);
    await prisma.user.update({ where: { id: user.id }, data: { passwordResetExpiresAt: new Date(Date.now() - 1000) } });
    await reset(tokenSent()).expect(400);
    send.mockRestore();
  });
});
