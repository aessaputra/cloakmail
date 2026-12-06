import { neon } from '@neondatabase/serverless'
import { Hono } from 'hono'
import { auth } from '../lib/auth.ts'
import { getAddySettings, removeAddyKey, requireAdmin, requireSameOrigin, saveAddyKey, verifyAddyKey } from '../lib/settings.ts'
import { pool } from '../lib/auth.ts'

const app = new Hono()

app.get('/api/health', async (c) => {
  if (!process.env.DATABASE_URL) {
    return c.json({ ok: false, error: 'DATABASE_URL is not set' }, 500)
  }
  const sql = neon(process.env.DATABASE_URL)
  const [row] = await sql`select now() as time`
  return c.json({ ok: true, time: row.time })
})

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))

app.use('/api/settings/*', requireAdmin)
app.use('/api/settings/*', async (c, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method) && !requireSameOrigin(c)) {
    return c.json({ error: 'Invalid origin' }, 403)
  }
  await next()
})
app.get('/api/settings/addy', async (c) => {
  const { configured } = await getAddySettings()
  return c.json({ configured })
})
app.put('/api/settings/addy', async (c) => {
  if (!requireSameOrigin(c)) return c.json({ error: 'Invalid origin' }, 403)
  const body = await c.req.json<{ apiKey?: string }>().catch((): { apiKey?: string } => ({}))
  const apiKey = body.apiKey?.trim()
  if (!apiKey || apiKey.length > 4096) return c.json({ error: 'API key is required' }, 400)
  if (!(await verifyAddyKey(apiKey))) return c.json({ error: 'Addy.io rejected this API key' }, 400)
  await saveAddyKey(apiKey)
  return c.json({ configured: true })
})
app.delete('/api/settings/addy', async (c) => {
  if (!requireSameOrigin(c)) return c.json({ error: 'Invalid origin' }, 403)
  await removeAddyKey()
  return c.json({ configured: false })
})
app.post('/api/settings/addy/test', async (c) => {
  if (!requireSameOrigin(c)) return c.json({ error: 'Invalid origin' }, 403)
  const { apiKey } = await getAddySettings()
  if (!apiKey) return c.json({ error: 'No Addy.io API key configured' }, 400)
  return c.json({ valid: await verifyAddyKey(apiKey) })
})
app.get('/api/settings/oidc', async (c) => {
  const result = await pool.query('SELECT id, "providerId", issuer, domain, "oidcConfig" FROM "ssoProvider" WHERE "providerId" = $1 LIMIT 1', ['oidc-provider'])
  if (!result.rows[0]) return c.json({ configured: false, issuer: process.env.OIDC_ISSUER ?? '' })
  const config = result.rows[0].oidcConfig as { clientId?: string }
  return c.json({ configured: true, issuer: result.rows[0].issuer, clientId: config.clientId ?? '', callbackUrl: `${new URL(c.req.url).origin}/api/auth/sso/callback/oidc-provider` })
})
app.put('/api/settings/oidc', async (c) => {
  if (!requireSameOrigin(c)) return c.json({ error: 'Invalid origin' }, 403)
  const body = await c.req.json<{ issuer?: string; clientId?: string; clientSecret?: string }>().catch((): { issuer?: string; clientId?: string; clientSecret?: string } => ({}))
  const issuer = body.issuer?.trim().replace(/\/$/, '')
  const clientId = body.clientId?.trim()
  const clientSecret = body.clientSecret?.trim()
  if (!issuer || !clientId || !clientSecret || issuer.length > 2048 || clientId.length > 512 || clientSecret.length > 4096) {
    return c.json({ error: 'Issuer, client ID and client secret are required' }, 400)
  }
  if (!process.env.OIDC_ISSUER || !process.env.OIDC_SUBJECT || issuer !== process.env.OIDC_ISSUER) {
    return c.json({ error: 'Issuer and subject must be bootstrapped before configuring OIDC provider' }, 400)
  }
  let parsedIssuer: URL
  try { parsedIssuer = new URL(issuer) } catch { return c.json({ error: 'Issuer must be a valid URL' }, 400) }
  if (parsedIssuer.protocol !== 'https:' && parsedIssuer.hostname !== 'localhost') return c.json({ error: 'Issuer must use HTTPS' }, 400)
  const discoveryEndpoint = `${issuer}/.well-known/openid-configuration`
  const discovery = await fetch(discoveryEndpoint, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (!discovery?.ok) return c.json({ error: 'OIDC provider discovery endpoint is unavailable' }, 400)
  const metadata = await discovery.json() as { issuer?: string }
  if (metadata.issuer !== issuer) return c.json({ error: 'Discovery issuer does not match configured issuer' }, 400)
  const existing = await pool.query('SELECT id FROM "ssoProvider" WHERE "providerId" = $1 LIMIT 1', ['oidc-provider'])
  if (existing.rows[0]) {
    await auth.api.updateSSOProvider({
      body: { providerId: 'oidc-provider', issuer, domain: 'admin.invalid', oidcConfig: { clientId, clientSecret, discoveryEndpoint, scopes: ['openid', 'profile', 'email'], pkce: true } },
      headers: c.req.raw.headers,
    })
  } else {
    await auth.api.registerSSOProvider({
      body: { providerId: 'oidc-provider', issuer, domain: 'admin.invalid', oidcConfig: { clientId, clientSecret, discoveryEndpoint, scopes: ['openid', 'profile', 'email'], pkce: true } },
      headers: c.req.raw.headers,
    })
  }
  return c.json({ configured: true, callbackUrl: `${new URL(c.req.url).origin}/api/auth/sso/callback/oidc-provider` })
})

export default { fetch: app.fetch }
