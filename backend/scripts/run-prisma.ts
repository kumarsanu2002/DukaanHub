/**
 * Run the Prisma CLI with the same .env loading as the API.
 * The Prisma CLI only reads backend/.env when it runs inside backend/.
 * This wrapper also reads the monorepo root .env, so both layouts work.
 * Usage: tsx scripts/run-prisma.ts migrate deploy
 */
import '../prisma/load-env';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

if (!process.env.DATABASE_URL) {
  console.error(
    '[prisma] DATABASE_URL is not set. Add it to backend/.env or the root .env, or set it in your shell.',
  );
  process.exit(1);
}

const require = createRequire(__filename);
const prismaCli = require.resolve('prisma/build/index.js');
const result = spawnSync(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  console.error('[prisma] failed to start:', result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
