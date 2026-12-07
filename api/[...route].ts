import { Hono } from 'hono'
import { auth, pool } from '../lib/auth.ts'
import { signInAdmin } from '../lib/admin-login.ts'
import { loginRoute } from '../lib/login-route.ts'
import { requireSameOriginRequest } from '../lib/origin.ts'
import { getAddyKey, isAddyConfigured, removeAddyKey, requireAdmin, saveAddyKey, verifyAddyKey } from '../lib/settings.ts'
import { getOidcSettings, saveOidcSettings, type SaveOidcInput } from '../lib/oidc-provider.ts'

const app = new Hono()

app.route('/', loginRoute(signInAdmin))

app.get('/api/health', async (c) => {
  if (!process.env.DATABASE_URL) {
    return c.json({ ok: false, error: 'DATABASE_URL is not set' }, 500)
  }
  try {
    const { rows: [row] } = await pool.query('select now() as time')
    return c.json({ ok: true, time: row.time })
  } catch {
    return c.json({ ok: false, error: 'Database is unavailable' }, 503)
  }
})

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))

app.use('/api/settings/*', requireAdmin)
app.use('/api/settings/*', async (c, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)) return requireSameOriginRequest(c, next)
  await next()
})
app.get('/api/oidc/status', async (c) => {
  const result = await getOidcSettings(new URL(c.req.url).origin)
  return c.json({ configured: result.ok && result.settings.configured })
})
app.get('/api/settings/addy', async (c) => {
  return c.json({ configured: await isAddyConfigured() })
})
app.put('/api/settings/addy', async (c) => {
  const body = await c.req.json<{ apiKey?: string }>().catch((): { apiKey?: string } => ({}))
  const apiKey = body.apiKey?.trim()
  if (!apiKey || apiKey.length > 4096) return c.json({ error: 'API key is required' }, 400)
  if (!(await verifyAddyKey(apiKey))) return c.json({ error: 'Addy.io rejected this API key' }, 400)
  await saveAddyKey(apiKey)
  return c.json({ configured: true })
})
app.delete('/api/settings/addy', async (c) => {
  await removeAddyKey()
  return c.json({ configured: false })
})
app.post('/api/settings/addy/test', async (c) => {
  const apiKey = await getAddyKey()
  if (!apiKey) return c.json({ error: 'No Addy.io API key configured' }, 400)
  if (!(await verifyAddyKey(apiKey))) return c.json({ error: 'Addy.io rejected this API key' }, 400)
  return c.json({ valid: true })
})
app.get('/api/settings/oidc', async (c) => {
  const result = await getOidcSettings(new URL(c.req.url).origin)
  return result.ok ? c.json(result.settings) : c.json({ error: result.error }, 500)
})
app.put('/api/settings/oidc', async (c) => {
  const body = await c.req.json<SaveOidcInput>().catch((): SaveOidcInput => ({}))
  const result = await saveOidcSettings(body, c.req.raw)
  return result.ok ? c.json({ configured: true, callbackUrl: result.callbackUrl }) : c.json({ error: result.error }, 400)
})

export default { fetch: app.fetch }
