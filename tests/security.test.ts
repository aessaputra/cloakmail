import assert from 'node:assert/strict'
import { test } from 'node:test'
import { seedAdmin } from '../lib/admin-seed.ts'
import { decryptSetting, encryptSetting } from '../lib/crypto.ts'
import { loginRoute } from '../lib/login-route.ts'
import { isPublicHostname, isValidOidcConfig, matchesAdminIdentity } from '../lib/oidc.ts'
import { isOidcStatusResponse } from '../src/api.ts'
import { requireSameOrigin } from '../lib/origin.ts'
import { buildSchemaSql, quoteIdentifier } from '../lib/schema.ts'

test('login route rejects bad origins and oversized bodies', async () => {
  let calls = 0
  const app = loginRoute(async () => {
    calls++
    return new Response('ok')
  })
  const post = (headers: Record<string, string>, body: string) =>
    app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body })
  assert.equal((await post({ origin: 'https://evil.example' }, '{"password":"x"}')).status, 403)
  assert.equal((await post({ origin: 'http://localhost' }, 'x'.repeat(2049))).status, 413)
  assert.equal((await post({ origin: 'http://localhost' }, '{}')).status, 400)
  assert.equal((await post({ origin: 'http://localhost' }, '{"password":"x"}')).status, 200)
  assert.equal(calls, 1)
})


test('same-origin check accepts only exact origins', () => {
  assert.equal(requireSameOrigin('https://cloakmail.example', 'https://cloakmail.example/api'), true)
  assert.equal(requireSameOrigin('https://evil.example', 'https://cloakmail.example/api'), false)
  assert.equal(requireSameOrigin(undefined, 'https://cloakmail.example/api'), false)
})

test('public hostname check rejects local and private IP literals', () => {
  for (const host of ['localhost', 'app.localhost', '127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.2', '169.254.169.254', '100.64.0.1', '192.0.2.1', '198.18.0.1', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicHostname(host), false, `${host} must be rejected`)
  }
  assert.equal(isPublicHostname('login.example.com'), true)
  assert.equal(isPublicHostname('bad host.example'), false)
})

test('OIDC status payload requires a configured boolean', () => {
  assert.equal(isOidcStatusResponse({ configured: true }), true)
  assert.equal(isOidcStatusResponse({ configured: 'true' }), false)
  assert.equal(isOidcStatusResponse({ error: 'offline' }), false)
})

test('encrypted settings round-trip and reject tampering', () => {
  const key = Buffer.alloc(32, 7)
  const encrypted = encryptSetting('secret-value', key)
  assert.equal(decryptSetting(encrypted.ciphertext, encrypted.iv, encrypted.tag, key), 'secret-value')
  const tampered = Buffer.from(encrypted.ciphertext)
  tampered[0] ^= 1
  assert.throws(() => decryptSetting(tampered, encrypted.iv, encrypted.tag, key))
})

test('SQL identifiers escape embedded quotes', () => {
  assert.equal(quoteIdentifier('good"; DROP TABLE users; --'), '"good""; DROP TABLE users; --"')
})

test('schema builder quotes identifiers and appends app settings', () => {
  const sql = buildSchemaSql({
    'user"x': { fields: { id: { type: 'string', required: true, fieldName: 'id' }, email: { type: 'string', unique: true, fieldName: 'email' } } },
  } as Parameters<typeof buildSchemaSql>[0])
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "user""x"/)
  assert.match(sql, /"email" text UNIQUE/)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS app_settings/)
})

test('admin seed removes created user if linking credentials fails', async () => {
  const calls: string[] = []
  await assert.rejects(seedAdmin({
    query: async (sql) => { calls.push(sql); return { rows: [], rowCount: 0 } },
    hashPassword: async () => 'hash',
    createUser: async ({ id }) => ({ id }),
    linkAccount: async () => { throw new Error('link failed') },
    log: () => {},
    adminId: 'admin-id',
    email: 'admin@example.com',
    password: 'long-enough-password',
  }), /link failed/)
  assert.equal(calls.some((sql) => sql.startsWith('DELETE FROM "user"')), true)
})

test('admin seed preserves original and cleanup errors when compensation fails', async () => {
  const original = new Error('link failed')
  const cleanup = new Error('cleanup failed')
  await assert.rejects(seedAdmin({
    query: async (sql) => {
      if (sql.startsWith('DELETE')) throw cleanup
      return { rows: [], rowCount: 0 }
    },
    hashPassword: async () => 'hash',
    createUser: async ({ id }) => ({ id }),
    linkAccount: async () => { throw original },
    log: () => {},
    adminId: 'admin-id',
    email: 'admin@example.com',
    password: 'long-enough-password',
  }), (error: unknown) => {
    assert.ok(error instanceof AggregateError)
    assert.deepEqual(error.errors, [original, cleanup])
    return true
  })
})

test('admin seed never logs the email address', async () => {
  const logs: string[] = []
  await seedAdmin({
    query: async () => ({ rows: [], rowCount: 0 }),
    hashPassword: async () => 'hash',
    createUser: async ({ id }) => ({ id }),
    linkAccount: async () => {},
    log: (message) => logs.push(message),
    adminId: 'admin-id',
    email: 'admin@example.com',
    password: 'long-enough-password',
  })
  assert.deepEqual(logs, ['Created admin (admin-id)'])
})

test('admin OIDC identity requires stored issuer and matching admin email', () => {
  const expected = { issuer: 'https://id.example.com', email: 'admin@example.com' }
  assert.equal(matchesAdminIdentity({ issuer: 'https://id.example.com', email: ' Admin@Example.com ' }, expected), true)
  assert.equal(matchesAdminIdentity({ issuer: 'https://evil.example', email: 'admin@example.com' }, expected), false)
  assert.equal(matchesAdminIdentity({ issuer: 'https://id.example.com', email: 'other@example.com' }, expected), false)
  assert.equal(matchesAdminIdentity({ issuer: 'https://id.example.com' }, expected), false)
})

test('OIDC config accepts a non-empty string clientId', () => {
  assert.equal(isValidOidcConfig({ clientId: 'client' }), true)
})

test('OIDC config rejects missing, empty, and non-string clientId', () => {
  for (const value of [null, [], 'config', {}, { clientId: '' }, { clientId: null }, { clientId: 1 }]) {
    assert.equal(isValidOidcConfig(value), false)
  }
})
