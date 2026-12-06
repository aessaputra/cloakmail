type SeedUser = { id: string }
type SeedDependencies = {
  query: (sql: string, values?: unknown[]) => Promise<{ rows: SeedUser[]; rowCount: number | null }>
  hashPassword: (password: string) => Promise<string>
  createUser: (input: { id: string; name: string; email: string; emailVerified: true }) => Promise<SeedUser>
  linkAccount: (input: { userId: string; providerId: string; accountId: string; password: string }) => Promise<unknown>
  log: (message: string) => void
  adminId?: string
  email: string
  password: string
}

export const seedAdmin = async ({ query, hashPassword, createUser, linkAccount, log, adminId, email, password }: SeedDependencies) => {
  if (!email || !password || password.length < 12) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (minimum 12 characters)')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('ADMIN_EMAIL format is invalid')
  if (!adminId) throw new Error('Set ADMIN_USER_ID before seeding; OIDC allowlist must bind to this stable ID')
  const existing = await query('SELECT id FROM "user" LIMIT 1')
  if (existing.rowCount) throw new Error('An auth user already exists; refusing to add another admin')
  const hash = await hashPassword(password)
  let createdUserId: string | undefined
  try {
    const user = await createUser({ id: adminId, name: email.split('@')[0], email, emailVerified: true })
    createdUserId = user.id
    await linkAccount({ userId: user.id, providerId: 'credential', accountId: user.id, password: hash })
  } catch (error) {
    if (createdUserId) {
      try {
        await query('DELETE FROM "user" WHERE id = $1', [createdUserId])
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], `Admin seed failed and cleanup of user ${createdUserId} also failed`)
      }
    }
    throw error
  }
  log(`Created admin (${adminId})`)
}
