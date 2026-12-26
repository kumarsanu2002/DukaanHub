import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

// Applies prisma/sql/001_postgis.sql when the database has PostGIS available.
// Local development databases without PostGIS keep working with decimal
// latitude/longitude and Haversine fallback queries.
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');

  const client = new Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis'");
  if (rows.length === 0) {
    console.warn('[spatial] PostGIS is not available on this database; skipped.');
    await client.end();
    return;
  }
  const file = join(__dirname, '001_postgis.sql');
  if (!existsSync(file)) throw new Error(`Missing ${file}`);
  const sql = await import('node:fs/promises').then((fs) => fs.readFile(file, 'utf8'));
  await client.query(sql);
  console.log('[spatial] PostGIS column, trigger and GiST index applied.');
  await client.end();
}

main().catch((error) => {
  console.error('[spatial] failed:', error);
  process.exit(1);
});
