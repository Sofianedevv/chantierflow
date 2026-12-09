import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

// DATABASE_URL pointe déjà sur la base de test (vitest.config.e2e.ts) ; migrate deploy la crée si besoin.
export function setup() {
  execSync('npx prisma migrate deploy', { stdio: 'inherit' });
}

/** Base dédiée : on la vide entièrement, même si un test a échoué avant son propre afterAll. */
export async function teardown() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  await prisma.organization.deleteMany();
  await prisma.stripeEvent.deleteMany();
  await prisma.$disconnect();
  rmSync(process.env.STORAGE_ROOT!, { recursive: true, force: true });
}
