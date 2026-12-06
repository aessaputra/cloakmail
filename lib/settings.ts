import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { Context, MiddlewareHandler } from 'hono'
import { auth, pool } from './auth.ts'

const encryptionKey = () => {
  const value = process.env.SETTINGS_ENCRYPTION_KEY
  if (!value || !/^[a-f\d]{64}$/i.test(value)) throw new Error('SETTINGS_ENCRYPTION_KEY must be 32-byte hex')
  return Buffer.from(value, 'hex')
}

const encrypt = (value: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return { ciphertext, iv, tag: cipher.getAuthTag() }
}

const decrypt = (ciphertext: Buffer, iv: Buffer, tag: Buffer) => {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

export const requireAdmin: MiddlewareHandler = async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session || !process.env.ADMIN_USER_ID || session.user.id !== process.env.ADMIN_USER_ID) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  c.set('adminId', session.user.id)
  await next()
}

export const requireSameOrigin = (c: Context) => {
  const origin = c.req.header('origin')
  return !!origin && origin === new URL(c.req.url).origin
}

export const getAddySettings = async () => {
  const result = await pool.query(
    'SELECT value FROM app_settings WHERE key = $1',
    ['addy_api_key'],
  )
  if (!result.rows[0]) return { configured: false }
  const { ciphertext, iv, tag } = result.rows[0].value as { ciphertext: string; iv: string; tag: string }
  return { configured: true, apiKey: decrypt(Buffer.from(ciphertext, 'base64'), Buffer.from(iv, 'base64'), Buffer.from(tag, 'base64')) }
}

export const saveAddyKey = async (apiKey: string) => {
  const encrypted = encrypt(apiKey)
  await pool.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    ['addy_api_key', JSON.stringify({
      ciphertext: encrypted.ciphertext.toString('base64'),
      iv: encrypted.iv.toString('base64'),
      tag: encrypted.tag.toString('base64'),
    })],
  )
}

export const removeAddyKey = async () => {
  await pool.query('DELETE FROM app_settings WHERE key = $1', ['addy_api_key'])
}

export const verifyAddyKey = async (apiKey: string) => {
  const response = await fetch('https://app.addy.io/api/v1/api-token-details', {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  })
  return response.ok
}
