import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import PDFDocument from 'pdfkit';
import request, { type Response } from 'supertest';
import { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { demoSiret } from '../src/demo/demo-data.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { inviteMember } from './invite.js';

type Upload = { key: string; url: string; headers: Record<string, string> };
type Settings = Record<string, unknown> & { logoUrl: string | null };

const binary = (res: Response, cb: (err: Error | null, body: Buffer) => void) => {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
};
const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+\/api/, '');
// PNG 1×1 valide : pdfkit doit pouvoir l'embarquer.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('Paramètres de l’entreprise (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const email = (label: string) => `${label}+${run}@org.e2e.test`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { users: { some: { email: { endsWith: `+${run}@org.e2e.test` } } } } });
    await app.close();
  });

  async function registerOrg(label: string) {
    const agent = request.agent(app.getHttpServer());
    const res = await agent.post('/auth/register').send({ organizationName: `Org ${label}`, name: 'Patron', email: email(label), password: 'motdepasse-e2e' }).expect(201);
    return { agent, user: res.body as AuthUser };
  }

  async function uploadLogo(agent: ReturnType<typeof request.agent>, body: Buffer, contentType = 'image/png') {
    const upload = (await agent.post('/organization/logo/upload-url').send({ contentType, size: body.length }).expect(201)).body as Upload;
    await request(app.getHttpServer()).put(pathOf(upload.url)).set(upload.headers).send(body).expect(200);
    return upload.key;
  }

  const settings = {
    name: 'Durand & Fils Plomberie', legalForm: 'SARL', siret: demoSiret(), vatNumber: 'FR94845123456', vatExempt: false,
    phone: '04 72 00 00 00', email: 'contact@durand.test', address: '27 rue Paul Bert, 69003 Lyon',
    iban: 'fr76 3000 6000 0112 3456 7890 189', bic: 'agrifrpp', paymentTermDays: 45,
    earlyPaymentDiscount: '2 % pour règlement sous 8 jours', latePenaltyRate: '12 % l’an', recoveryFeeEuros: 60,
  };

  it('réserve la lecture et la modification au OWNER : 403 pour un COLLABORATOR', async () => {
    const { agent: owner } = await registerOrg('rbac');
    const { agent: collab } = await inviteMember(app, owner, email('compagnon'));

    await collab.get('/organization').expect(403);
    await collab.put('/organization').send({ ...settings, siret: '' }).expect(403);
    await collab.post('/organization/logo/upload-url').send({ contentType: 'image/png', size: png.length }).expect(403);
    await collab.put('/organization/logo').send({ key: 'x' }).expect(403);
    await collab.delete('/organization/logo').expect(403);
    await owner.get('/organization').expect(200);
  });

  it('enregistre identité, banque, conditions et logo, et les répercute sur la facture, son PDF et le Factur-X', async () => {
    const { agent, user } = await registerOrg('owner');
    const { organizationId } = user;

    await agent.put('/organization').send({ ...settings, iban: 'FR7630006000011234567890188' }).expect(400);
    await agent.put('/organization').send({ ...settings, paymentTermDays: 90 }).expect(400);
    const saved = (await agent.put('/organization').send(settings).expect(200)).body as Settings;
    expect(saved).toMatchObject({ name: 'Durand & Fils Plomberie', iban: 'FR7630006000011234567890189', bic: 'AGRIFRPP', paymentTermDays: 45, recoveryFeeEuros: 60, logoUrl: null });
    expect(saved).not.toHaveProperty('logoKey');
    expect((await agent.get('/organization').expect(200)).body).toEqual(saved);

    // Logo : le contenu réel est vérifié, la clé doit venir de cette organisation.
    const fake = await uploadLogo(agent, Buffer.from('<html>pas une image</html>'));
    await agent.put('/organization/logo').send({ key: fake }).expect(415);
    await agent.put('/organization/logo').send({ key: `${randomUUID()}/logo/${randomUUID()}.png` }).expect(400);
    const withLogo = (await agent.put('/organization/logo').send({ key: await uploadLogo(agent, png) }).expect(200)).body as Settings;
    expect(withLogo.logoUrl).toEqual(expect.any(String));
    expect(Buffer.from((await request(app.getHttpServer()).get(pathOf(withLogo.logoUrl!)).buffer(true).parse(binary).expect(200)).body as Buffer)).toEqual(png);

    const client = await prisma.client.create({ data: { organizationId, type: 'COMPANY', siret: '41234567800021', name: 'SCI Les Tilleuls' } });
    const items = [{ type: 'LABOR', label: 'Pose', quantityMilli: 1000, unitPriceCents: 10_000, vatRateBp: 2000 }];
    const quote = (await agent.post('/quotes').send({ clientId: client.id, title: 'Dépannage', items, depositRateBp: 0 }).expect(201)).body as { id: string };
    for (const status of ['SENT', 'SIGNED']) await agent.patch(`/quotes/${quote.id}/status`).send({ status }).expect(200);
    const invoice = (await agent.post(`/quotes/${quote.id}/convert-to-invoice`).expect(201)).body as { id: string; issuedAt: string; dueAt: string };
    expect(new Date(invoice.dueAt).getTime() - new Date(invoice.issuedAt).getTime()).toBe(45 * 86_400_000);

    // Supprimer le logo ensuite ne le retire pas d'une facture déjà émise (snapshot figé).
    expect(((await agent.delete('/organization/logo').expect(200)).body as Settings).logoUrl).toBeNull();

    const text = vi.spyOn(PDFDocument.prototype, 'text');
    const image = vi.spyOn(PDFDocument.prototype, 'image');
    await agent.get(`/invoices/${invoice.id}/pdf`).buffer(true).parse(binary).expect(200);
    const drawn = text.mock.calls.map(([t]) => String(t)).join('\n');
    expect(image).toHaveBeenCalledTimes(1);
    image.mockClear();
    await agent.get(`/quotes/${quote.id}/pdf`).buffer(true).parse(binary).expect(200);
    expect(image).not.toHaveBeenCalled();
    text.mockRestore();
    image.mockRestore();

    expect(drawn).toContain('Durand & Fils Plomberie');
    expect(drawn).toContain('Règlement par virement : IBAN FR76 3000 6000 0112 3456 7890 189, BIC AGRIFRPP.');
    expect(drawn).toContain('Escompte pour règlement anticipé : 2 % pour règlement sous 8 jours.');
    expect(drawn).toContain('au taux de 12 % l’an.');
    expect(drawn).toContain('Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 60 €');

    const cii = ((await agent.get(`/invoices/${invoice.id}/facturx-xml`).buffer(true).parse(binary).expect(200)).body as Buffer).toString();
    expect(cii).toContain('<ram:IBANID>FR7630006000011234567890189</ram:IBANID>');
    expect(cii).toContain('<ram:Name>Durand &#38; Fils Plomberie</ram:Name>');
  });
});
