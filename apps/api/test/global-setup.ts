import { execSync } from 'node:child_process';

/**
 * Creates an isolated PostgreSQL schema for this test run and applies all
 * migrations to it, so integration tests exercise the real schema, constraints
 * and triggers. Requires TEST_DATABASE_URL (or DATABASE_URL) to point at a
 * PostgreSQL server; see README "Testing".
 */
export default async function globalSetup(): Promise<void> {
  const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!base) throw new Error('Integration tests need TEST_DATABASE_URL pointing to PostgreSQL');
  const schema = `test_${Date.now()}_${process.pid}`;
  const url = new URL(base);
  url.searchParams.set('schema', schema);
  process.env.DATABASE_URL = url.toString();
  process.env.TEST_SCHEMA = schema;
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: process.env, cwd: `${__dirname}/..` });
}
