import { betterAuth } from 'better-auth'
import { sso } from '@better-auth/sso'
import { Pool } from 'pg'
import { attachDatabasePool } from '@vercel/functions'
import { matchesAdminIdentity } from './oidc.ts'

const databaseUrl = process.env.DATABASE_URL
const authSecret = process.env.BETTER_AUTH_SECRET
const baseURL = process.env.BETTER_AUTH_URL ?? 'http://localhost:5173'

if (!databaseUrl || !authSecret) {
  throw new Error('DATABASE_URL and BETTER_AUTH_SECRET are required')
}

export const pool = new Pool({ connectionString: databaseUrl, max: 2, idleTimeoutMillis: 5_000 })
if (process.env.VERCEL) attachDatabasePool(pool)

export const auth = betterAuth({
  appName: 'Cloakmail',
  baseURL,
  secret: authSecret,
  trustedOrigins: [baseURL, ...(process.env.OIDC_PROVIDER_ORIGIN ? [process.env.OIDC_PROVIDER_ORIGIN] : [])],
  database: pool,
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 7 * 24 * 60 * 60,
    updateAge: 0,
    disableSessionRefresh: true,
  },
  rateLimit: { enabled: true },
  disabledPaths: ['/sso/register', '/sso/update-provider', '/sso/delete-provider'],
  plugins: [
    sso({
      disableImplicitSignUp: true,
      trustEmailVerified: true,
      providersLimit: 1,
      resolveUser: async (input, { database }) => {
        const [stored] = await database.findMany<{ issuer: string }>({
          model: 'ssoProvider',
          where: [{ field: 'providerId', value: 'oidc-provider' }],
          limit: 1,
          select: ['issuer'],
        })
        const [adminUser] = await database.findMany<{ id: string; email: string }>({
          model: 'user',
          limit: 1,
          select: ['id', 'email'],
        })
        if (
          input.protocol !== 'oidc' ||
          input.providerId !== 'oidc-provider' ||
          input.providerUser.emailVerified !== true ||
          !stored?.issuer || !adminUser ||
          !matchesAdminIdentity(
            { issuer: input.accountKey.issuer, email: input.providerUser.email },
            { issuer: stored.issuer, email: adminUser.email },
          )
        ) {
          return { action: 'reject', code: 'ADMIN_IDENTITY_MISMATCH' }
        }
        return { action: 'link', userId: adminUser.id, profile: 'preserve' }
      },
      guardProviderMutation: async (input) => {
        if (input.action === 'delete' || input.isAuthenticationBoundaryChange) {
          throw new Error('Cannot change the configured OIDC authentication identity from Settings')
        }
      },
    }),
  ],
})
