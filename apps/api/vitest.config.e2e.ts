import 'dotenv/config';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defineConfig } from 'vitest/config';

// Les e2e ne touchent jamais la base de dev ni son stockage : base dédiée `<base>_test` (ou TEST_DATABASE_URL),
// fichiers dans un dossier temporaire, S3/R2 désactivé. Appliqué ici pour que globalSetup et les workers en héritent.
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '');
if (!process.env.TEST_DATABASE_URL) url.pathname += '_test';
if (!url.pathname.endsWith('_test')) throw new Error(`Base e2e refusée (${url.pathname}) : son nom doit finir par _test`);
Object.assign(process.env, {
  DATABASE_URL: url.toString(),
  STORAGE_ROOT: join(tmpdir(), `chantierflow-e2e-${process.pid}`),
  S3_BUCKET: '',
  RESEND_API_KEY: '',
  B2BROUTER_API_KEY: '',
});

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
  },
});
