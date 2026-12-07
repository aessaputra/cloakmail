type AddySettingsResponse = { configured: boolean }
type OidcSettingsResponse = { configured: boolean; issuer: string; clientId?: string; callbackUrl?: string }

export const isOidcStatusResponse = (value: unknown): value is { configured: boolean } =>
  !!value && typeof value === 'object' && !Array.isArray(value) && 'configured' in value && typeof value.configured === 'boolean'

export const isAddySettingsResponse = (value: unknown): value is AddySettingsResponse =>
  !!value && typeof value === 'object' && 'configured' in value && typeof value.configured === 'boolean'

export const isOidcSettingsResponse = (value: unknown): value is OidcSettingsResponse =>
  !!value && typeof value === 'object' && 'configured' in value && typeof value.configured === 'boolean' &&
  'issuer' in value && typeof value.issuer === 'string' &&
  (!('clientId' in value) || typeof value.clientId === 'string') &&
  (!('callbackUrl' in value) || typeof value.callbackUrl === 'string')

export const call = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || 'Request failed')
  return data
}
