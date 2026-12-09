import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { computeQuoteTotals, transitionQuote, type QuoteItemInput, type QuoteStatus } from '@chantierflow/shared';
import { DEMO_EMAIL } from '../src/auth/auth.constants.js';
import { hashPassword } from '../src/auth/password.js';
import { buildSnapshot, snapshotQuoteInclude } from '../src/common/pdf/commercial-document.js';
import { createStorageOptions } from '../src/common/storage/storage.config.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const SIRET = '84512345600017';
const PASSWORD = process.env.SEED_PASSWORD ?? 'chantierflow';

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

/** Écrit un visuel de démo sur le disque : une ligne Photo sans fichier donnerait une image cassée (404). */
async function demoPhoto(storageKey: string, caption: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#e7e5e4"/><text x="200" y="206" font-family="sans-serif" font-size="20" fill="#57534e" text-anchor="middle">${caption}</text></svg>`;
  const disk = createStorageOptions().disks?.files;
  if (!disk) throw new Error('Disque de stockage "files" introuvable');
  await disk.put(storageKey, Buffer.from(svg), { contentType: 'image/svg+xml' });
  return { type: 'BEFORE' as const, storageKey, caption };
}

async function createQuote(
  organizationId: string,
  clientId: string,
  title: string,
  path: QuoteStatus[],
  items: QuoteItemInput[],
  opts: { globalDiscountBp?: number; depositRateBp?: number } = {},
) {
  const depositRateBp = opts.depositRateBp ?? 3000;
  const totals = computeQuoteTotals({ items, globalDiscountBp: opts.globalDiscountBp, depositRateBp });
  // Rejoue le cycle de vie via la machine à états pour ne seeder que des statuts atteignables.
  const status = path.reduce<QuoteStatus>((from, to) => transitionQuote(from, to, totals), 'DRAFT');
  const reached = (s: QuoteStatus) => path.includes(s);

  return prisma.quote.create({
    data: {
      organizationId,
      clientId,
      title,
      status,
      globalDiscountBp: opts.globalDiscountBp ?? 0,
      depositRateBp,
      subtotalHtCents: totals.subtotalHtCents,
      totalHtCents: totals.totalHtCents,
      totalVatCents: totals.totalVatCents,
      totalTtcCents: totals.totalTtcCents,
      depositCents: totals.depositCents,
      validUntil: days(30),
      sentAt: reached('SENT') ? days(-20) : null,
      signedAt: reached('SIGNED') ? days(-15) : null,
      depositPaidAt: reached('DEPOSIT_PAID') ? days(-12) : null,
      depositMethod: reached('DEPOSIT_PAID') ? 'TRANSFER' : null,
      items: {
        create: items.map((item, position) => ({
          type: item.type,
          label: item.label,
          quantityMilli: item.quantityMilli,
          unitPriceCents: item.unitPriceCents,
          vatRateBp: item.vatRateBp,
          discountBp: item.discountBp ?? 0,
          totalHtCents: totals.lineTotalsHtCents[position],
          position,
        })),
      },
    },
  });
}

/** Facture émise comme le ferait InvoicesService.convertFromQuote (numéro de séquence + snapshot figé). */
async function createInvoice(
  organizationId: string,
  quote: { id: string; totalHtCents: number; totalVatCents: number; totalTtcCents: number },
  data: { issuedAt: Date; dueAt: Date; paidAt?: Date; reminderCount?: number; lastReminderAt?: Date },
) {
  const { invoiceSequence } = await prisma.organization.update({ where: { id: organizationId }, data: { invoiceSequence: { increment: 1 } } });
  return prisma.invoice.create({
    data: {
      organizationId,
      quoteId: quote.id,
      number: invoiceSequence,
      status: data.paidAt ? 'PAID' : 'UNPAID',
      paymentMethod: data.paidAt ? 'TRANSFER' : null,
      totalHtCents: quote.totalHtCents,
      totalVatCents: quote.totalVatCents,
      totalTtcCents: quote.totalTtcCents,
      depositPaidCents: 0,
      amountDueCents: quote.totalTtcCents,
      snapshot: buildSnapshot(await prisma.quote.findUniqueOrThrow({ where: { id: quote.id }, include: snapshotQuoteInclude })),
      ...data,
    },
  });
}

async function main() {
  // Idempotent : la suppression de l'organisation cascade sur toutes ses données.
  await prisma.organization.deleteMany({ where: { siret: SIRET } });

  const org = await prisma.organization.create({
    data: {
      name: 'Durand Plomberie & Rénovation',
      siret: SIRET,
      phone: '04 72 00 12 34',
      email: 'contact@durand-plomberie.fr',
      address: '27 rue Paul Bert, 69003 Lyon',
      users: {
        create: [
          { email: DEMO_EMAIL, name: 'Marc Durand', role: 'OWNER', passwordHash: await hashPassword(PASSWORD) },
          { email: 'lucas.petit@durand-plomberie.fr', name: 'Lucas Petit', role: 'COLLABORATOR', passwordHash: await hashPassword(PASSWORD) },
        ],
      },
    },
  });

  const [martin, bernard, sci] = await prisma.client.createManyAndReturn({
    data: [
      { organizationId: org.id, name: 'Sophie Martin', email: 'sophie.martin@example.fr', phone: '06 12 34 56 78', address: '12 rue des Lilas, 69003 Lyon' },
      { organizationId: org.id, name: 'Jean Bernard', email: 'j.bernard@example.fr', phone: '06 98 76 54 32', address: '4 impasse du Moulin, 69500 Bron' },
      { organizationId: org.id, type: 'COMPANY', siret: '41234567800021', name: 'SCI Les Tilleuls', email: 'gestion@sci-tilleuls.example.fr', phone: '04 78 00 11 22', address: '88 avenue Jean Jaurès, 69007 Lyon' },
    ],
  });

  await prisma.serviceCatalogItem.createMany({
    data: [
      { organizationId: org.id, type: 'LABOR', label: 'Déplacement', unitPriceCents: 4_500, vatRateBp: 1000 },
      { organizationId: org.id, type: 'LABOR', label: 'Main d’œuvre plomberie (heure)', unitPriceCents: 5_500, vatRateBp: 1000 },
      { organizationId: org.id, type: 'MATERIAL', label: 'Groupe de sécurité chauffe-eau', unitPriceCents: 4_890, vatRateBp: 1000 },
      { organizationId: org.id, type: 'MATERIAL', label: 'Isolant calorifuge tuyauterie (ml)', unitPriceCents: 1_250, vatRateBp: 550 },
    ],
  });

  // Brouillon : remplacement de chauffe-eau
  await createQuote(org.id, bernard.id, 'Remplacement chauffe-eau 200 L', [], [
    { type: 'MATERIAL', label: 'Chauffe-eau électrique 200 L', quantityMilli: 1000, unitPriceCents: 68_900, vatRateBp: 1000 },
    { type: 'LABOR', label: 'Dépose et pose, raccordements', quantityMilli: 1000, unitPriceCents: 32_000, vatRateBp: 1000 },
  ]);

  // Envoyé : recherche de fuite, sans acompte
  await createQuote(org.id, sci.id, 'Recherche de fuite colonne B', ['SENT'], [
    { type: 'LABOR', label: 'Recherche de fuite non destructive', quantityMilli: 1000, unitPriceCents: 39_000, vatRateBp: 2000 },
    { type: 'LABOR', label: 'Déplacement', quantityMilli: 1000, unitPriceCents: 4_500, vatRateBp: 2000 },
  ], { depositRateBp: 0 });

  // Envoyé : rénovation énergétique à 5,5 %
  await createQuote(org.id, martin.id, 'Calorifugeage du réseau de chauffage', ['SENT'], [
    { type: 'MATERIAL', label: 'Isolant calorifuge tuyauterie (ml)', quantityMilli: 35_000, unitPriceCents: 1_250, vatRateBp: 550 },
    { type: 'LABOR', label: 'Pose de l’isolant', quantityMilli: 4000, unitPriceCents: 5_500, vatRateBp: 550 },
  ]);

  // Refusé par le client
  await createQuote(org.id, bernard.id, 'Adoucisseur d’eau', ['SENT', 'DECLINED'], [
    { type: 'MATERIAL', label: 'Adoucisseur 20 L', quantityMilli: 1000, unitPriceCents: 89_000, vatRateBp: 1000 },
    { type: 'LABOR', label: 'Pose et mise en service', quantityMilli: 1000, unitPriceCents: 25_000, vatRateBp: 1000 },
  ]);

  // Signé, acompte attendu
  await createQuote(org.id, sci.id, 'Mise aux normes chaufferie', ['SENT', 'SIGNED'], [
    { type: 'MATERIAL', label: 'Vase d’expansion 50 L', quantityMilli: 1000, unitPriceCents: 21_500, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Groupe de sécurité', quantityMilli: 2000, unitPriceCents: 4_890, vatRateBp: 1000 },
    { type: 'LABOR', label: 'Main d’œuvre', quantityMilli: 7500, unitPriceCents: 5_500, vatRateBp: 1000 },
  ]);

  // Chantier en cours : salle de bain, acompte payé
  const bathroom = await createQuote(org.id, martin.id, 'Rénovation salle de bain', ['SENT', 'SIGNED', 'DEPOSIT_PAID', 'IN_PROGRESS'], [
    { type: 'LABOR', label: 'Dépose baignoire et faïence', quantityMilli: 1000, unitPriceCents: 45_000, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Receveur extra-plat 90x120', quantityMilli: 1000, unitPriceCents: 32_990, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Faïence murale', quantityMilli: 12_750, unitPriceCents: 3_890, vatRateBp: 1000, discountBp: 1000 },
    { type: 'LABOR', label: 'Pose faïence', quantityMilli: 12_750, unitPriceCents: 4_500, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Sèche-serviettes électrique', quantityMilli: 1000, unitPriceCents: 24_900, vatRateBp: 2000 },
  ], { globalDiscountBp: 300 });

  await prisma.intervention.create({
    data: {
      organizationId: org.id,
      clientId: martin.id,
      quoteId: bathroom.id,
      scheduledAt: days(-3),
      startedAt: days(-3),
      notes: { create: { content: 'Dépose terminée. Arrivée d’eau à reprendre en PER, prévoir 2 coudes supplémentaires.', createdAt: days(-3) } },
      photos: {
        create: [
          await demoPhoto(`${org.id}/interventions/sdb-martin/before-1.svg`, 'Baignoire avant dépose'),
          await demoPhoto(`${org.id}/interventions/sdb-martin/before-2.svg`, 'Faïence fissurée'),
        ],
      },
    },
  });

  // Facturé et payé : débouchage, sans acompte
  const paid = await createQuote(org.id, bernard.id, 'Débouchage canalisation cuisine', ['SENT', 'SIGNED', 'IN_PROGRESS', 'INVOICED', 'PAID'], [
    { type: 'LABOR', label: 'Débouchage haute pression', quantityMilli: 1000, unitPriceCents: 18_000, vatRateBp: 1000 },
  ], { depositRateBp: 0 });

  await createInvoice(org.id, paid, { issuedAt: days(-8), dueAt: days(22), paidAt: days(-2) });

  // Facturé, échéance dépassée, déjà relancé une fois
  const overdue = await createQuote(org.id, sci.id, 'Remplacement colonne d’eau froide', ['SENT', 'SIGNED', 'INVOICED'], [
    { type: 'MATERIAL', label: 'Tube multicouche 26 mm (ml)', quantityMilli: 18_000, unitPriceCents: 950, vatRateBp: 2000 },
    { type: 'LABOR', label: 'Dépose et pose', quantityMilli: 6000, unitPriceCents: 5_500, vatRateBp: 2000 },
  ], { depositRateBp: 0 });
  await createInvoice(org.id, overdue, { issuedAt: days(-40), dueAt: days(-10), reminderCount: 1, lastReminderAt: days(-3) });

  console.log(`Seed OK : ${org.name}. Comptes marc.durand@… (OWNER) et lucas.petit@… (COLLABORATOR), mot de passe « ${PASSWORD} ».`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
