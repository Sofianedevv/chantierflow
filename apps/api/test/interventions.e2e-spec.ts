import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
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
import { inviteMember } from './invite.js';

type Upload = { key: string; url: string; headers: Record<string, string> };
type Intervention = {
  startedAt: string | null;
  completedAt: string | null;
  quote: Record<string, unknown>;
  photos: { id: string; url: string; type: string }[];
  notes: { content: string; createdAt: string; author: { name: string } | null }[];
  reception: { reserves: string | null; clientSignerName: string; artisanName: string; signedAt: string } | null;
};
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
    const { agent: collab } = await inviteMember(app, owner, email(`${label}-collab`));
    const client = await prisma.client.create({ data: { organizationId, name: 'Client' } });
    const quote = await prisma.quote.create({ data: { organizationId, clientId: client.id, title: 'Devis', subtotalHtCents: 10_000, totalHtCents: 10_000, totalVatCents: 2_000, totalTtcCents: 12_000 } });
    const intervention = await prisma.intervention.create({ data: { organizationId, clientId: client.id, quoteId: quote.id } });
    return { owner, collab, id: intervention.id, organizationId, clientId: client.id };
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

  async function uploadPhoto(agent: ReturnType<typeof request.agent>, id: string) {
    const upload = (await agent.post(`/interventions/${id}/photos/upload-url`).send({ contentType: 'image/jpeg', size: jpeg.length }).expect(201)).body as Upload;
    await request(app.getHttpServer()).put(pathOf(upload.url)).set(upload.headers).send(jpeg).expect(200);
    const res = (await agent.post(`/interventions/${id}/photos`).send({ key: upload.key, type: 'BEFORE' }).expect(201)).body as Intervention;
    return { photo: res.photos.at(-1)!, file: join(root, upload.key) };
  }

  it('journal : notes horodatées avec auteur, de la plus récente à la plus ancienne', async () => {
    const { owner, collab, id } = await setup('j');
    await owner.post(`/interventions/${id}/notes`).send({ text: 'Première' }).expect(201);
    const { notes } = (await collab.post(`/interventions/${id}/notes`).send({ text: 'Seconde' }).expect(201)).body as Intervention;
    expect(notes.map((n) => [n.content, n.author?.name])).toEqual([['Seconde', 'Compagnon'], ['Première', 'Patron']]);
    expect(Date.parse(notes[0].createdAt)).toBeGreaterThanOrEqual(Date.parse(notes[1].createdAt));
    await collab.post(`/interventions/${id}/notes`).send({ text: '   ' }).expect(400);
  });

  it("supprime une photo et son fichier, uniquement depuis l'organisation et l'intervention qui la possèdent", async () => {
    const { owner, collab, id, organizationId, clientId } = await setup('d');
    const { photo, file } = await uploadPhoto(collab, id);
    expect(existsSync(file)).toBe(true);

    // Autre organisation : 404, rien n'est supprimé.
    const intruder = request.agent(app.getHttpServer());
    await intruder.post('/auth/register').send({ organizationName: 'Intrus', name: 'X', email: email('d-intrus'), password: 'motdepasse-e2e' }).expect(201);
    await intruder.delete(`/interventions/${id}/photos/${photo.id}`).expect(404);
    // Même organisation, mais la photo n'appartient pas à cette intervention : 404.
    const other = await prisma.intervention.create({ data: { organizationId, clientId } });
    await owner.delete(`/interventions/${other.id}/photos/${photo.id}`).expect(404);
    await request(app.getHttpServer()).delete(`/interventions/${id}/photos/${photo.id}`).expect(401);
    expect(existsSync(file)).toBe(true);
    expect(await prisma.interventionPhoto.count({ where: { id: photo.id } })).toBe(1);

    const after = (await collab.delete(`/interventions/${id}/photos/${photo.id}`).expect(200)).body as Intervention;
    expect(after.photos).toEqual([]);
    expect(existsSync(file)).toBe(false);
    await collab.delete(`/interventions/${id}/photos/${photo.id}`).expect(404);
  });

  it('PV de réception : signature unique horodatée, chantier clos et figé, PDF téléchargeable', async () => {
    const { collab, id } = await setup('pv');
    await collab.get(`/interventions/${id}/reception/pdf`).expect(404);
    await collab.post(`/interventions/${id}/reception`).send({ reserves: 'Joint silicone à reprendre' }).expect(400);

    const signed = (await collab.post(`/interventions/${id}/reception`).send({ clientSignerName: 'Mme Martin', reserves: 'Joint silicone à reprendre' }).expect(201))
      .body as Intervention;
    expect(signed.reception).toMatchObject({ clientSignerName: 'Mme Martin', artisanName: 'Compagnon', reserves: 'Joint silicone à reprendre' });
    expect(signed.completedAt).toBe(signed.reception!.signedAt);
    expect(signed.startedAt).not.toBeNull();

    await collab.post(`/interventions/${id}/reception`).send({ clientSignerName: 'Autre' }).expect(409);
    await collab.patch(`/interventions/${id}/status`).send({ status: 'IN_PROGRESS' }).expect(409);

    const pdf = await collab.get(`/interventions/${id}/reception/pdf`).buffer(true).expect(200).expect('Content-Type', 'application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });
});
