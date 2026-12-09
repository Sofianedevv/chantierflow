import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createStorageOptions } from '../src/common/storage/storage.config.js';
import { DEMO_SIRET, purgeOrganizations, seedDemoOrganization } from '../src/demo/demo-data.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const disk = createStorageOptions().disks?.files;
const PASSWORD = process.env.SEED_PASSWORD ?? 'chantierflow';

async function main() {
  if (!disk) throw new Error('Disque de stockage "files" introuvable');
  // Idempotent : repart d'une organisation de référence neuve et purge au passage les démos expirées (données + fichiers).
  await purgeOrganizations(prisma, disk, { OR: [{ siret: DEMO_SIRET }, { demoExpiresAt: { lt: new Date() } }] });
  const email = await seedDemoOrganization(prisma, disk, { password: PASSWORD });
  console.log(`Seed OK. Comptes ${email} (OWNER) et lucas.petit@… (COLLABORATOR), mot de passe « ${PASSWORD} ».`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
