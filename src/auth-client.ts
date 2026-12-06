import { createAuthClient } from 'better-auth/react'
import { ssoClient } from '@better-auth/sso/client'
import { usernameClient } from 'better-auth/client/plugins'

export const authClient = createAuthClient({ plugins: [ssoClient(), usernameClient()] })
