import { betterAuth } from 'better-auth'
import { sso } from '@better-auth/sso'
import { username } from 'better-auth/plugins'
import { Pool } from 'pg'
import { attachDatabasePool } from '@vercel/functions'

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
  plugins: [
    username({ displayUsername: false, immutableUsername: true }),
    sso({
      disableImplicitSignUp: true,
      providersLimit: 1,
      resolveUser: async (input) => {
        const userId = process.env.ADMIN_USER_ID
        if (
          input.protocol !== 'oidc' ||
          input.providerId !== 'oidc-provider' ||
          !userId ||
          input.accountKey.issuer !== process.env.OIDC_ISSUER ||
          input.accountKey.accountId !== process.env.OIDC_SUBJECT
        ) {
          return { action: 'reject', code: 'ADMIN_IDENTITY_MISMATCH' }
        }
        return { action: 'link', userId, profile: 'preserve' }
      },
      guardProviderMutation: async (input) => {
        if (input.action === 'delete' || input.isAuthenticationBoundaryChange) {
          throw new Error('Cannot change the configured OIDC authentication identity from Settings')
        }
      },
    }),
  ],
})
