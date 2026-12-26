/**
 * Local development PostgreSQL without Docker.
 * Docker Compose (postgis/postgis) is the primary path; this script exists for
 * environments where Docker is not available. It downloads PostgreSQL binaries
 * from npm and keeps data in backend/.pgdata.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PORT = Number(process.env.DEV_DB_PORT ?? 55432);
const dataDir = resolve(__dirname, '../.pgdata');
const isWindows = process.platform === 'win32';

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'dukaanhub',
  password: 'dukaanhub',
  port: PORT,
  persistent: true,
  // On Windows the bundled initdb picks a Linux locale and shared memory type
  // by default, which Windows PostgreSQL rejects. Force the C locale.
  initdbFlags: isWindows ? ['--locale=C'] : [],
});

// The bundled Windows binaries write Linux-only values into postgresql.conf
// (dynamic_shared_memory_type = posix, lc_* = C.UTF-8). Fix them before start.
function fixWindowsConfig() {
  if (!isWindows) return;
  const confPath = resolve(dataDir, 'postgresql.conf');
  if (!existsSync(confPath)) return;
  const original = readFileSync(confPath, 'utf8');
  const fixed = original
    .replace(/^(\s*#?\s*)?dynamic_shared_memory_type\s*=\s*'?posix'?\s*$/gm, 'dynamic_shared_memory_type = windows')
    .replace(/^(lc_[a-z_]+)\s*=\s*'[^']*UTF-?8[^']*'\s*$/gm, "$1 = 'C'");
  if (fixed !== original) {
    writeFileSync(confPath, fixed, 'utf8');
    console.log('[dev-db] adjusted postgresql.conf for Windows');
  }
}

async function main() {
  const fresh = !existsSync(dataDir);
  if (fresh) await pg.initialise();
  fixWindowsConfig();
  await pg.start();

  for (const name of ['dukaanhub', 'dukaanhub_test']) {
    try {
      await pg.createDatabase(name);
      console.log(`[dev-db] created database ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/already exists/i.test(message)) console.warn(`[dev-db] database ${name}: ${message}`);
    }
  }

  console.log(`[dev-db] PostgreSQL ready on port ${PORT}`);
  console.log(`[dev-db] DATABASE_URL=postgresql://dukaanhub:dukaanhub@localhost:${PORT}/dukaanhub`);

  const stop = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : error ? String(error) : 'Postgres stopped before it was ready';
  console.error('[dev-db] failed:', message);
  process.exit(1);
});
