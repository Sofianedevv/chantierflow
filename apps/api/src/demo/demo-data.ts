import { randomBytes, randomInt } from 'node:crypto';
import type { StorageDisk } from '@nestjs/storage';
import { computeQuoteTotals, transitionQuote, type QuoteItemInput, type QuoteStatus } from '@telio/shared';
import { hashPassword } from '../auth/password.js';
import { buildSnapshot, snapshotQuoteInclude } from '../common/pdf/commercial-document.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

/** Compte OWNER de l'organisation de référence (npm run db:seed), connectable par mot de passe en dev. */
export const DEMO_EMAIL = 'marc.durand@durand-plomberie.fr';
export const DEMO_SIRET = '84512345600017';
export const DEMO_TTL_MS = 24 * 60 * 60 * 1000;

/** Clé de Luhn, que respecte tout SIREN attribué par l'INSEE. */
export const luhnValid = (digits: string) =>
  [...digits].reverse().reduce((sum, d, i) => sum + (i % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][+d] : +d), 0) % 10 === 0;

/** SIRET unique d'une démo visiteur, avec un SIREN volontairement hors clé de Luhn : il ne peut appartenir à aucune entreprise réelle. */
export function demoSiret(): string {
  const siret = Array.from({ length: 14 }, () => randomInt(10)).join('');
  return luhnValid(siret.slice(0, 9)) ? demoSiret() : siret;
}

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

// Illustrations vectorielles (pas de photo réelle à héberger) : mur carrelé + scène de salle de bain.
const tiles = '<defs><pattern id="t" width="50" height="50" patternUnits="userSpaceOnUse"><rect width="50" height="50" fill="#dde6ea"/><path d="M50 0H0V50" fill="none" stroke="#b7c5cc" stroke-width="2"/></pattern></defs><rect width="400" height="300" fill="url(#t)"/><rect y="250" width="400" height="50" fill="#a8a29e"/>';
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${tiles}${body}</svg>`;
const demoPhotos = [
  {
    file: 'baignoire.svg',
    caption: 'Baignoire avant dépose',
    svg: svg('<rect x="40" y="150" width="320" height="100" rx="18" fill="#f5f5f4" stroke="#d6d3d1" stroke-width="4"/><ellipse cx="120" cy="200" rx="40" ry="14" fill="#e7e0c9"/><path d="M310 150v-45h28" fill="none" stroke="#78716c" stroke-width="8" stroke-linecap="round"/>'),
  },
  {
    file: 'faience.svg',
    caption: 'Faïence fissurée',
    svg: svg('<rect x="250" y="100" width="50" height="50" fill="#9ca3a8"/><path d="M110 20l30 60-15 45 45 55-10 70" fill="none" stroke="#44403c" stroke-width="3"/>'),
  },
];

/** Devis au statut atteint en rejouant `path` dans la machine à états (jamais de statut impossible). */
async function createQuote(
  prisma: PrismaClient,
  organizationId: string,
  clientId: string,
  title: string,
  path: QuoteStatus[],
  items: QuoteItemInput[],
  opts: { globalDiscountBp?: number; depositRateBp?: number } = {},
) {
  const depositRateBp = opts.depositRateBp ?? 3000;
  const totals = computeQuoteTotals({ items, globalDiscountBp: opts.globalDiscountBp, depositRateBp });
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
  prisma: PrismaClient,
  organizationId: string,
  quote: { id: string; totalHtCents: number; totalVatCents: number; totalTtcCents: number },
  data: { issuedAt: Date; dueAt: Date; paidAt?: Date; reminderCount?: number; lastReminderAt?: Date },
) {
  const { invoiceSequence } = await prisma.organization.update({ where: { id: organizationId }, data: { invoiceSequence: { increment: 1 } } });
  const snapshot = buildSnapshot(await prisma.quote.findUniqueOrThrow({ where: { id: quote.id }, include: snapshotQuoteInclude }));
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
      snapshot,
      eInvoiceStatus: snapshot.client.type === 'COMPANY' ? 'READY' : 'NOT_APPLICABLE',
      ...data,
    },
  });
}

/**
 * Crée une organisation d'artisan complète (équipe, clients, catalogue, devis à chaque statut, chantier photographié, factures).
 * Avec `demoExpiresAt` : copie jetable d'un visiteur (emails uniques, SIRET fictif unique, mot de passe aléatoire).
 * Sans : organisation de référence du seed, connectable avec `password`. Renvoie l'email du OWNER.
 */
export async function seedDemoOrganization(prisma: PrismaClient, disk: StorageDisk, { demoExpiresAt, password }: { demoExpiresAt?: Date; password?: string } = {}) {
  const tag = demoExpiresAt && randomBytes(4).toString('hex');
  const mail = (local: string) => `${local}${tag ? `+${tag}` : ''}@durand-plomberie.fr`;
  const passwordHash = await hashPassword(password ?? randomBytes(32).toString('base64url'));

  const org = await prisma.organization.create({
    data: {
      name: 'Durand Plomberie & Rénovation',
      siret: demoExpiresAt ? demoSiret() : DEMO_SIRET,
      demoExpiresAt,
      phone: '04 72 00 12 34',
      email: 'contact@durand-plomberie.fr',
      address: '27 rue Paul Bert, 69003 Lyon',
      legalForm: 'SARL',
      vatNumber: 'FR94845123456',
      decennialInsurer: 'Mutuelle Bâtiment Assurances',
      decennialPolicyNumber: 'DEC-2026-458712',
      decennialCoverageZone: 'France métropolitaine',
      users: {
        create: [
          { email: mail('marc.durand'), name: 'Marc Durand', role: 'OWNER', passwordHash, emailVerifiedAt: new Date() },
          { email: mail('lucas.petit'), name: 'Lucas Petit', role: 'COLLABORATOR', passwordHash, emailVerifiedAt: new Date() },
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
  await createQuote(prisma, org.id, bernard.id, 'Remplacement chauffe-eau 200 L', [], [
    { type: 'MATERIAL', label: 'Chauffe-eau électrique 200 L', quantityMilli: 1000, unitPriceCents: 68_900, vatRateBp: 1000 },
    { type: 'LABOR', label: 'Dépose et pose, raccordements', quantityMilli: 1000, unitPriceCents: 32_000, vatRateBp: 1000 },
  ]);

  // Envoyé : recherche de fuite, sans acompte
  await createQuote(prisma, org.id, sci.id, 'Recherche de fuite colonne B', ['SENT'], [
    { type: 'LABOR', label: 'Recherche de fuite non destructive', quantityMilli: 1000, unitPriceCents: 39_000, vatRateBp: 2000 },
    { type: 'LABOR', label: 'Déplacement', quantityMilli: 1000, unitPriceCents: 4_500, vatRateBp: 2000 },
  ], { depositRateBp: 0 });

  // Envoyé : rénovation énergétique à 5,5 %
  await createQuote(prisma, org.id, martin.id, 'Calorifugeage du réseau de chauffage', ['SENT'], [
    { type: 'MATERIAL', label: 'Isolant calorifuge tuyauterie (ml)', quantityMilli: 35_000, unitPriceCents: 1_250, vatRateBp: 550 },
    { type: 'LABOR', label: 'Pose de l’isolant', quantityMilli: 4000, unitPriceCents: 5_500, vatRateBp: 550 },
  ]);

  // Refusé par le client
  await createQuote(prisma, org.id, bernard.id, 'Adoucisseur d’eau', ['SENT', 'DECLINED'], [
    { type: 'MATERIAL', label: 'Adoucisseur 20 L', quantityMilli: 1000, unitPriceCents: 89_000, vatRateBp: 1000 },
    { type: 'LABOR', label: 'Pose et mise en service', quantityMilli: 1000, unitPriceCents: 25_000, vatRateBp: 1000 },
  ]);

  // Signé, acompte attendu
  await createQuote(prisma, org.id, sci.id, 'Mise aux normes chaufferie', ['SENT', 'SIGNED'], [
    { type: 'MATERIAL', label: 'Vase d’expansion 50 L', quantityMilli: 1000, unitPriceCents: 21_500, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Groupe de sécurité', quantityMilli: 2000, unitPriceCents: 4_890, vatRateBp: 1000 },
    { type: 'LABOR', label: 'Main d’œuvre', quantityMilli: 7500, unitPriceCents: 5_500, vatRateBp: 1000 },
  ]);

  // Chantier en cours : salle de bain, acompte payé
  const bathroom = await createQuote(prisma, org.id, martin.id, 'Rénovation salle de bain', ['SENT', 'SIGNED', 'DEPOSIT_PAID', 'IN_PROGRESS'], [
    { type: 'LABOR', label: 'Dépose baignoire et faïence', quantityMilli: 1000, unitPriceCents: 45_000, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Receveur extra-plat 90x120', quantityMilli: 1000, unitPriceCents: 32_990, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Faïence murale', quantityMilli: 12_750, unitPriceCents: 3_890, vatRateBp: 1000, discountBp: 1000 },
    { type: 'LABOR', label: 'Pose faïence', quantityMilli: 12_750, unitPriceCents: 4_500, vatRateBp: 1000 },
    { type: 'MATERIAL', label: 'Sèche-serviettes électrique', quantityMilli: 1000, unitPriceCents: 24_900, vatRateBp: 2000 },
  ], { globalDiscountBp: 300 });

  // Fichiers écrits avant les lignes Photo : une ligne sans fichier donnerait une image cassée (404).
  const photos = await Promise.all(
    demoPhotos.map(async ({ file, caption, svg }) => {
      const storageKey = `${org.id}/interventions/sdb-martin/${file}`;
      await disk.put(storageKey, Buffer.from(svg), { contentType: 'image/svg+xml' });
      return { type: 'BEFORE' as const, storageKey, caption };
    }),
  );
  await prisma.intervention.create({
    data: {
      organizationId: org.id,
      clientId: martin.id,
      quoteId: bathroom.id,
      scheduledAt: days(-3),
      startedAt: days(-3),
      notes: { create: { content: 'Dépose terminée. Arrivée d’eau à reprendre en PER, prévoir 2 coudes supplémentaires.', createdAt: days(-3) } },
      photos: { create: photos },
    },
  });

  // Facturé et payé : débouchage, sans acompte
  const paid = await createQuote(prisma, org.id, bernard.id, 'Débouchage canalisation cuisine', ['SENT', 'SIGNED', 'IN_PROGRESS', 'INVOICED', 'PAID'], [
    { type: 'LABOR', label: 'Débouchage haute pression', quantityMilli: 1000, unitPriceCents: 18_000, vatRateBp: 1000 },
  ], { depositRateBp: 0 });
  await createInvoice(prisma, org.id, paid, { issuedAt: days(-8), dueAt: days(22), paidAt: days(-2) });

  // Facturé, échéance dépassée, déjà relancé une fois
  const overdue = await createQuote(prisma, org.id, sci.id, 'Remplacement colonne d’eau froide', ['SENT', 'SIGNED', 'INVOICED'], [
    { type: 'MATERIAL', label: 'Tube multicouche 26 mm (ml)', quantityMilli: 18_000, unitPriceCents: 950, vatRateBp: 2000 },
    { type: 'LABOR', label: 'Dépose et pose', quantityMilli: 6000, unitPriceCents: 5_500, vatRateBp: 2000 },
  ], { depositRateBp: 0 });
  await createInvoice(prisma, org.id, overdue, { issuedAt: days(-40), dueAt: days(-10), reminderCount: 1, lastReminderAt: days(-3) });

  return mail('marc.durand');
}

/** Supprime les organisations ciblées et leurs fichiers (clés préfixées par leur id) ; la cascade SQL emporte le reste. */
export async function purgeOrganizations(prisma: PrismaClient, disk: StorageDisk, where: Prisma.OrganizationWhereInput) {
  const orgs = await prisma.organization.findMany({ where, select: { id: true } });
  for (const { id } of orgs) {
    const keys: string[] = [];
    for await (const { key } of disk.listAll({ prefix: `${id}/` })) keys.push(key);
    // Fichiers d'abord : si leur suppression échoue, l'organisation reste et sera purgée au prochain passage.
    await disk.delete(keys);
    await prisma.organization.deleteMany({ where: { id } });
  }
  return orgs.length;
}
