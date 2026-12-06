import { auth, pool } from '../lib/auth.ts'
import { seedAdmin } from '../lib/admin-seed.ts'

try {
  const context = await auth.$context
  await seedAdmin({
    query: async (sql, values) => pool.query(sql, values),
    hashPassword: (password) => context.password.hash(password),
    createUser: (input) => context.internalAdapter.createUser(input),
    linkAccount: (input) => context.internalAdapter.linkAccount(input),
    log: console.info,
    adminId: process.env.ADMIN_USER_ID,
    email: process.env.ADMIN_EMAIL ?? '',
    password: process.env.ADMIN_PASSWORD ?? '',
  })
} finally {
  await pool.end()
}
