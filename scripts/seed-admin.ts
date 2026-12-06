import { auth, pool } from '../lib/auth.ts'

const username = process.env.ADMIN_USERNAME
const email = process.env.ADMIN_EMAIL
const password = process.env.ADMIN_PASSWORD

try {
  if (!username || !email || !password || password.length < 12) {
    throw new Error('Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD (minimum 12 characters)')
  }
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_USERNAME or ADMIN_EMAIL format is invalid')
  }
  const context = await auth.$context
  const existing = await pool.query('SELECT id FROM "user" LIMIT 1')
  if (existing.rowCount) throw new Error('An auth user already exists; refusing to add another admin')
  const hash = await context.password.hash(password)
  if (!process.env.ADMIN_USER_ID) throw new Error('Set ADMIN_USER_ID before seeding; OIDC allowlist must bind to this stable ID')
  const user = await context.internalAdapter.createUser({
    id: process.env.ADMIN_USER_ID,
    name: username,
    email,
    emailVerified: true,
    username,
  })
  await context.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: hash,
  })
  console.info(`Created admin ${username} (${user.id})`)
} finally {
  await pool.end()
}
