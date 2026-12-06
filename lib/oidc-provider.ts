import { lookup } from 'node:dns/promises'
import type { LookupAddress } from 'node:dns'
import { request } from 'node:https'
import { auth, pool } from './auth.ts'
import { isPublicHostname, isValidOidcConfig } from './oidc.ts'

const providerId = 'oidc-provider'
const callbackPath = `/api/auth/sso/callback/${providerId}`

export type OidcSettings =
  | { configured: false; issuer: string }
  | { configured: true; issuer: string; clientId: string; callbackUrl: string }

export type OidcSettingsResult = { ok: true; settings: OidcSettings } | { ok: false; error: string }

export type SaveOidcInput = { issuer?: string; clientId?: string; clientSecret?: string }

export type SaveOidcResult = { ok: true; callbackUrl: string } | { ok: false; error: string }

const parseStoredConfig = (stored: unknown): { clientId: string } | null => {
  try {
    const parsed: unknown = typeof stored === 'string' ? JSON.parse(stored) : stored ?? null
    return isValidOidcConfig(parsed) ? parsed : null
  } catch {
    return null
  }
}

const fetchDiscovery = (endpoint: string, address: LookupAddress): Promise<string> =>
  new Promise((resolve, reject) => {
    const req = request(endpoint, {
      headers: { accept: 'application/json' },
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
      timeout: 10_000,
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error(`Discovery endpoint returned ${res.statusCode}`))
        return
      }
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        body += chunk
        if (body.length > 1_000_000) req.destroy(new Error('Discovery document is too large'))
      })
      res.on('end', () => resolve(body))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('Discovery request timed out')))
    req.on('error', reject)
    req.end()
  })

export const getOidcSettings = async (requestOrigin: string): Promise<OidcSettingsResult> => {
  const result = await pool.query<{ issuer: string; oidcConfig: unknown }>(
    'SELECT issuer, "oidcConfig" FROM "ssoProvider" WHERE "providerId" = $1 LIMIT 1',
    [providerId],
  )
  const row = result.rows[0]
  if (!row) return { ok: true, settings: { configured: false, issuer: process.env.OIDC_ISSUER ?? '' } }
  const config = parseStoredConfig(row.oidcConfig)
  if (!config) return { ok: false, error: 'Stored OIDC configuration is invalid' }
  return {
    ok: true,
    settings: {
      configured: true,
      issuer: row.issuer,
      clientId: config.clientId,
      callbackUrl: `${process.env.BETTER_AUTH_URL ?? requestOrigin}${callbackPath}`,
    },
  }
}

export const saveOidcSettings = async (input: SaveOidcInput, request: Request): Promise<SaveOidcResult> => {
  const issuer = input.issuer?.trim().replace(/\/$/, '')
  const clientId = input.clientId?.trim()
  const clientSecret = input.clientSecret?.trim()
  if (!issuer || !clientId || !clientSecret || issuer.length > 2048 || clientId.length > 512 || clientSecret.length > 4096) {
    return { ok: false, error: 'Issuer, client ID and client secret are required' }
  }
  if (!process.env.OIDC_ISSUER || !process.env.OIDC_SUBJECT || issuer !== process.env.OIDC_ISSUER) {
    return { ok: false, error: 'Issuer and subject must be bootstrapped before configuring OIDC provider' }
  }
  let parsedIssuer: URL
  try {
    parsedIssuer = new URL(issuer)
  } catch {
    return { ok: false, error: 'Issuer must be a valid URL' }
  }
  if (parsedIssuer.protocol !== 'https:') return { ok: false, error: 'Issuer must use HTTPS' }
  if (!isPublicHostname(parsedIssuer.hostname)) return { ok: false, error: 'Issuer must use a public hostname' }
  let addresses: LookupAddress[]
  try {
    addresses = await lookup(parsedIssuer.hostname, { all: true, order: 'verbatim' })
  } catch {
    return { ok: false, error: 'Issuer hostname could not be resolved' }
  }
  if (!addresses.length || addresses.some(({ address }) => !isPublicHostname(address))) {
    return { ok: false, error: 'Issuer must resolve only to public addresses' }
  }
  const discoveryEndpoint = `${issuer}/.well-known/openid-configuration`
  const address = addresses.find((candidate) => candidate.family === 4) ?? addresses[0]
  const discoveryBody = await fetchDiscovery(discoveryEndpoint, address).catch(() => null)
  if (discoveryBody === null) return { ok: false, error: 'OIDC provider discovery endpoint is unavailable' }
  let metadata: { issuer?: string }
  try {
    const body: unknown = JSON.parse(discoveryBody)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid discovery document')
    metadata = body as { issuer?: string }
  } catch {
    return { ok: false, error: 'OIDC provider discovery document is invalid' }
  }
  if (metadata.issuer !== issuer) return { ok: false, error: 'Discovery issuer does not match configured issuer' }
  const body = {
    providerId,
    issuer,
    domain: 'admin.invalid',
    oidcConfig: { clientId, clientSecret, discoveryEndpoint, scopes: ['openid', 'profile', 'email'], pkce: true },
  }
  const existing = await pool.query('SELECT id FROM "ssoProvider" WHERE "providerId" = $1 LIMIT 1', [providerId])
  if (existing.rows[0]) {
    await auth.api.updateSSOProvider({ body, headers: request.headers })
  } else {
    try {
      await auth.api.registerSSOProvider({ body, headers: request.headers })
    } catch (error) {
      const raced = await pool.query('SELECT id FROM "ssoProvider" WHERE "providerId" = $1 LIMIT 1', [providerId])
      if (!raced.rows[0]) throw error
      await auth.api.updateSSOProvider({ body, headers: request.headers })
    }
  }
  return { ok: true, callbackUrl: `${new URL(request.url).origin}${callbackPath}` }
}
