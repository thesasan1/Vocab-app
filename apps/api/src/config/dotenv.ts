import { existsSync } from 'node:fs';

/**
 * Reads `.env` from the working directory (apps/api/.env when started with `pnpm start`).
 * Values already set in the environment win, so Docker and CI configuration is unchanged.
 */
export function loadDotEnv(path = '.env'): boolean {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}
