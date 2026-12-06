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
  console.info('Better Auth migrations applied.')
} finally {
  await pool.end()
}
