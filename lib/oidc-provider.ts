import { lookup } from 'node:dns/promises'
import type { LookupAddress } from 'node:dns'
import { request } from 'node:https'
import { auth, pool } from './auth.ts'
import { isPublicHostname, isValidOidcConfig } from './oidc.ts'

const providerId = 'oidc-provider'
const callbackPath = `/api/auth/sso/callback/${providerId}`
const getCallbackUrl = (origin: string) => `${process.env.BETTER_AUTH_URL ?? origin}${callbackPath}`

export type OidcSettings =
  | { configured: false; issuer: string; callbackUrl: string }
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
      lookup: (_hostname, options, callback) => options.all
        ? callback(null, [address])
        : callback(null, address.address, address.family),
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
  if (!row) return { ok: true, settings: { configured: false, issuer: '', callbackUrl: getCallbackUrl(requestOrigin) } }
  const config = parseStoredConfig(row.oidcConfig)
  if (!config) return { ok: false, error: 'Stored OIDC configuration is invalid' }
  return {
    ok: true,
    settings: {
      configured: true,
      issuer: row.issuer,
      clientId: config.clientId,
      callbackUrl: getCallbackUrl(requestOrigin),
    },
  }
}

export const saveOidcSettings = async (input: SaveOidcInput, request: Request): Promise<SaveOidcResult> => {
  const issuer = input.issuer?.trim()
  const clientId = input.clientId?.trim()
  const clientSecret = input.clientSecret?.trim()
  if (!issuer || !clientId || !clientSecret || issuer.length > 2048 || clientId.length > 512 || clientSecret.length > 4096) {
    return { ok: false, error: 'Issuer, client ID and client secret are required' }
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
  const discoveryEndpoint = `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  const address = addresses.find((candidate) => candidate.family === 4) ?? addresses[0]
  const discoveryBody = await fetchDiscovery(discoveryEndpoint, address).catch(() => null)
  if (discoveryBody === null) return { ok: false, error: 'OIDC provider discovery endpoint is unavailable' }
  let metadata: Record<string, unknown>
  try {
    const body: unknown = JSON.parse(discoveryBody)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid discovery document')
    metadata = body as Record<string, unknown>
  } catch {
    return { ok: false, error: 'OIDC provider discovery document is invalid' }
  }
  const endpoint = (key: string): string | undefined =>
    typeof metadata[key] === 'string' && metadata[key] ? metadata[key] as string : undefined
  const authorizationEndpoint = endpoint('authorization_endpoint')
  const tokenEndpoint = endpoint('token_endpoint')
  const jwksEndpoint = endpoint('jwks_uri')
  if (metadata.issuer !== issuer) return { ok: false, error: 'Discovery issuer does not match configured issuer' }
  if (!authorizationEndpoint || !tokenEndpoint || !jwksEndpoint) {
    return { ok: false, error: 'Discovery document is missing required OIDC endpoints' }
  }
  const methods = Array.isArray(metadata.token_endpoint_auth_methods_supported)
    ? metadata.token_endpoint_auth_methods_supported.filter((method): method is string => typeof method === 'string')
    : []
  const tokenEndpointAuthentication: 'client_secret_basic' | 'client_secret_post' | 'private_key_jwt' = methods.includes('client_secret_basic') || methods.length === 0
    ? 'client_secret_basic'
    : methods.includes('client_secret_post')
      ? 'client_secret_post'
      : methods.includes('private_key_jwt') ? 'private_key_jwt' : 'client_secret_basic'
  const body = {
    providerId,
    issuer,
    domain: 'admin.invalid',
    oidcConfig: {
      clientId,
      clientSecret,
      skipDiscovery: true,
      discoveryEndpoint,
      authorizationEndpoint,
      tokenEndpoint,
      jwksEndpoint,
      userInfoEndpoint: endpoint('userinfo_endpoint'),
      tokenEndpointAuthentication,
      scopes: ['openid', 'profile', 'email'],
      pkce: true,
    },
  }
  const existing = await pool.query('SELECT id FROM "ssoProvider" WHERE "providerId" = $1 LIMIT 1', [providerId])
  try {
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
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.message ? error.message : 'OIDC provider could not be saved' }
  }
  return { ok: true, callbackUrl: getCallbackUrl(new URL(request.url).origin) }
}
