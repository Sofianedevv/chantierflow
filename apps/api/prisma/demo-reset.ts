import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createStorageOptions } from '../src/common/storage/storage.config.js';
import { purgeOrganizations } from '../src/demo/demo-data.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

// npm run demo:reset          → supprime les démos visiteurs expirées (données + fichiers), à planifier (cron) en prod.
// npm run demo:reset -- --all → supprime toutes les démos visiteurs, même actives.
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const disk = createStorageOptions().disks?.files;

async function main() {
  if (!disk) throw new Error('Disque de stockage "files" introuvable');
  const demoExpiresAt = process.argv.includes('--all') ? { not: null } : { lt: new Date() };
  console.log(`${await purgeOrganizations(prisma, disk, { demoExpiresAt })} organisation(s) de démo supprimée(s).`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
