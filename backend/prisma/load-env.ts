/**
 * Load backend/.env first, then the monorepo root .env if present.
 * Values already set in the process environment (Docker, CI, shell) win.
 * Same order as src/config/env.ts, so every script uses the same settings.
 */
import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

for (const candidate of [resolve(__dirname, '../.env'), resolve(__dirname, '../../.env')]) {
  if (existsSync(candidate)) loadDotenv({ path: candidate, override: false });
}
