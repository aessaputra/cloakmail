import { getMigrations } from 'better-auth/db/migration'
import { auth, pool } from '../lib/auth.ts'

if (!process.env.APPLY_AUTH_MIGRATIONS) {
  console.info('Set APPLY_AUTH_MIGRATIONS=true to apply Better Auth migrations.')
  await pool.end()
  process.exit(0)
}

try {
  const { runMigrations } = await getMigrations(auth.options)
  await runMigrations()
  await pool.query('CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())')
  console.info('Better Auth and app settings migrations applied.')
} finally {
  await pool.end()
}
