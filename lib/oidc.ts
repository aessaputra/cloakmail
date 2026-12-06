import ipaddr from 'ipaddr.js'

export const isValidOidcConfig = (value: unknown): value is { clientId: string } =>
  !!value && typeof value === 'object' && !Array.isArray(value) &&
  'clientId' in value && typeof value.clientId === 'string' && value.clientId.length > 0

export const isOidcStatusResponse = (value: unknown): value is { configured: boolean } =>
  !!value && typeof value === 'object' && !Array.isArray(value) && 'configured' in value && typeof value.configured === 'boolean'

export const isPublicHostname = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
  try {
    const address = ipaddr.parse(host)
    if (address instanceof ipaddr.IPv6 && address.isIPv4MappedAddress()) return isPublicHostname(address.toIPv4Address().toString())
    const range = address.range()
    return range === 'unicast' && !(address instanceof ipaddr.IPv6 && address.match(ipaddr.parse('fc00::'), 7)) &&
      !(address instanceof ipaddr.IPv4 && address.match(ipaddr.parse('169.254.0.0'), 16))
  } catch {
    return /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)*$/i.test(host)
  }
}
