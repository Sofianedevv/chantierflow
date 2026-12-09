import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

type Upload = { key: string; url: string; headers: Record<string, string> };
type Intervention = { startedAt: string | null; completedAt: string | null; quote: Record<string, unknown>; photos: { url: string; type: string }[] };
// En-tête JPEG minimal : suffit à detectContentType.
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0]), Buffer.alloc(64)]);
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+\/api/, '');

// Nécessite PostgreSQL migré (npm run db:deploy). Disque local temporaire (pas de S3).
describe('Interventions terrain : statut, photos signées, masquage financier (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let root: string;
  const run = randomUUID().slice(0, 8);
  const email = (label: string) => `${label}+${run}@terrain.e2e.test`;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'cf-uploads-'));
    process.env.STORAGE_ROOT = root;
    delete process.env.S3_BUCKET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@terrain.e2e.test` } } } } });
    await app.close();
    await rm(root, { recursive: true, force: true });
  });

  async function setup(label: string) {
    const owner = request.agent(app.getHttpServer());
    const res = await owner
      .post('/auth/register')
      .send({ organizationName: 'Org terrain', name: 'Patron', email: email(`${label}-owner`), password: 'motdepasse-e2e' })
      .expect(201);
    const { organizationId } = res.body as AuthUser;
    await owner.post('/team/collaborators').send({ name: 'Compagnon', email: email(`${label}-collab`), password: 'motdepasse-e2e' }).expect(201);
    const collab = request.agent(app.getHttpServer());
    await collab.post('/auth/login').send({ email: email(`${label}-collab`), password: 'motdepasse-e2e' }).expect(200);
    const client = await prisma.client.create({ data: { organizationId, name: 'Client' } });
    const quote = await prisma.quote.create({ data: { organizationId, clientId: client.id, title: 'Devis', subtotalHtCents: 10_000, totalHtCents: 10_000, totalVatCents: 2_000, totalTtcCents: 12_000 } });
    const intervention = await prisma.intervention.create({ data: { organizationId, clientId: client.id, quoteId: quote.id } });
    return { owner, collab, id: intervention.id };
  }

  it('change le statut, envoie une photo par URL signée et masque les montants au COLLABORATOR', async () => {
    const { owner, collab, id } = await setup('a');

    const started = (await collab.patch(`/interventions/${id}/status`).send({ status: 'IN_PROGRESS' }).expect(200)).body as Intervention;
    expect(started.startedAt).not.toBeNull();
    const done = (await collab.patch(`/interventions/${id}/status`).send({ status: 'DONE' }).expect(200)).body as Intervention;
    expect(done.startedAt).toBe(started.startedAt);
    expect(done.completedAt).not.toBeNull();

    const upload = (await collab.post(`/interventions/${id}/photos/upload-url`).send({ contentType: 'image/jpeg', size: jpeg.length }).expect(201))
      .body as Upload;
    // Sans fichier déposé, l'enregistrement est refusé.
    await collab.post(`/interventions/${id}/photos`).send({ key: upload.key, type: 'AFTER' }).expect(400);
    // URL falsifiée ou mauvais type : refusé.
    await request(app.getHttpServer()).put(pathOf(upload.url).replace('signature=', 'signature=x')).set(upload.headers).send(jpeg).expect(403);
    await request(app.getHttpServer()).put(pathOf(upload.url)).set(upload.headers).send(jpeg).expect(200);

    const withPhoto = (await collab.post(`/interventions/${id}/photos`).send({ key: upload.key, type: 'AFTER', caption: 'Fini' }).expect(201))
      .body as Intervention;
    expect(withPhoto.photos).toHaveLength(1);
    expect(withPhoto.photos[0]).not.toHaveProperty('storageKey');
    const image = await request(app.getHttpServer()).get(pathOf(withPhoto.photos[0].url)).expect(200);
    expect(Buffer.compare(image.body as Buffer, jpeg)).toBe(0);

    // Une clé hors du préfixe de l'intervention n'est jamais acceptée.
    await collab.post(`/interventions/${id}/photos`).send({ key: `autre/${randomUUID()}.jpg`, type: 'AFTER' }).expect(400);

    expect(Object.keys(withPhoto.quote).sort()).toEqual(['id', 'title']);
    expect(((await owner.get(`/interventions/${id}`).expect(200)).body as Intervention).quote).toMatchObject({ totalTtcCents: 12_000 });
    expect(((await collab.get('/interventions').expect(200)).body as Intervention[])[0].quote).not.toHaveProperty('totalTtcCents');
  });

  it('supprime un fichier qui n\'est pas une image', async () => {
    const { owner, id } = await setup('b');
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const upload = (await owner.post(`/interventions/${id}/photos/upload-url`).send({ contentType: 'image/png', size: html.length }).expect(201)).body as Upload;
    await request(app.getHttpServer()).put(pathOf(upload.url)).set(upload.headers).send(html).expect(200);
    await owner.post(`/interventions/${id}/photos`).send({ key: upload.key, type: 'BEFORE' }).expect(415);
    await owner.post(`/interventions/${id}/photos`).send({ key: upload.key, type: 'BEFORE' }).expect(400);
  });
});
