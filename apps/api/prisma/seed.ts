import 'dotenv/config';
import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { computeQuoteTotals, transitionQuote, type QuoteItemInput, type QuoteStatus } from '@chantierflow/shared';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const SIRET = '84512345600017';
const PASSWORD = process.env.SEED_PASSWORD ?? 'chantierflow';

// shortcut: format "scrypt$sel$hash" provisoire, à aligner sur le module d'auth quand il existera.
function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, 64).toString('base64')}`;
}

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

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

async function main() {
  // Idempotent : la suppression de l'organisation cascade sur toutes ses données.
  await prisma.organization.deleteMany({ where: { siret: SIRET } });

  const org = await prisma.organization.create({
    data: {
      name: 'Durand Plomberie & Rénovation',
      siret: SIRET,
      users: {
        create: [
          { email: 'marc.durand@durand-plomberie.fr', name: 'Marc Durand', role: 'OWNER', passwordHash: hashPassword(PASSWORD) },
          { email: 'lucas.petit@durand-plomberie.fr', name: 'Lucas Petit', role: 'COLLABORATOR', passwordHash: hashPassword(PASSWORD) },
        ],
      },
    },
  });

  const [martin, bernard, sci] = await prisma.client.createManyAndReturn({
    data: [
      { organizationId: org.id, name: 'Sophie Martin', email: 'sophie.martin@example.fr', phone: '06 12 34 56 78', address: '12 rue des Lilas, 69003 Lyon' },
      { organizationId: org.id, name: 'Jean Bernard', email: 'j.bernard@example.fr', phone: '06 98 76 54 32', address: '4 impasse du Moulin, 69500 Bron' },
      { organizationId: org.id, name: 'SCI Les Tilleuls', email: 'gestion@sci-tilleuls.example.fr', phone: '04 78 00 11 22', address: '88 avenue Jean Jaurès, 69007 Lyon' },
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
      notes: 'Dépose terminée. Arrivée d’eau à reprendre en PER, prévoir 2 coudes supplémentaires.',
      photos: {
        create: [
          { type: 'BEFORE', storageKey: `${org.id}/interventions/sdb-martin/before-1.jpg`, caption: 'Baignoire avant dépose' },
          { type: 'BEFORE', storageKey: `${org.id}/interventions/sdb-martin/before-2.jpg`, caption: 'Faïence fissurée' },
        ],
      },
    },
  });

  // Facturé et payé : débouchage, sans acompte
  const paid = await createQuote(org.id, bernard.id, 'Débouchage canalisation cuisine', ['SENT', 'SIGNED', 'IN_PROGRESS', 'INVOICED', 'PAID'], [
    { type: 'LABOR', label: 'Débouchage haute pression', quantityMilli: 1000, unitPriceCents: 18_000, vatRateBp: 1000 },
  ], { depositRateBp: 0 });

  const { invoiceSequence } = await prisma.organization.update({
    where: { id: org.id },
    data: { invoiceSequence: { increment: 1 } },
  });
  await prisma.invoice.create({
    data: {
      organizationId: org.id,
      quoteId: paid.id,
      number: invoiceSequence,
      status: 'PAID',
      totalHtCents: paid.totalHtCents,
      totalVatCents: paid.totalVatCents,
      totalTtcCents: paid.totalTtcCents,
      depositPaidCents: 0,
      amountDueCents: paid.totalTtcCents,
      issuedAt: days(-8),
      dueAt: days(22),
      paidAt: days(-2),
    },
  });

  console.log(`Seed OK : ${org.name}. Comptes marc.durand@… (OWNER) et lucas.petit@… (COLLABORATOR), mot de passe « ${PASSWORD} ».`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
