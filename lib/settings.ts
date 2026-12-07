import type { MiddlewareHandler } from 'hono'
import { auth, pool } from './auth.ts'
import { decryptSetting, encryptSetting } from './crypto.ts'

const encryptionKey = () => {
  const value = process.env.SETTINGS_ENCRYPTION_KEY
  if (!value || !/^[a-f\d]{64}$/i.test(value)) throw new Error('SETTINGS_ENCRYPTION_KEY must be 32-byte hex')
  return Buffer.from(value, 'hex')
}

export const requireAdmin: MiddlewareHandler = async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session || !process.env.ADMIN_USER_ID || session.user.id !== process.env.ADMIN_USER_ID) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  c.set('adminId', session.user.id)
  await next()
}

export const isAddyConfigured = async () => {
  const result = await pool.query('SELECT 1 FROM app_settings WHERE key = $1', ['addy_api_key'])
  return result.rowCount === 1
}

export const getAddyKey = async (): Promise<string | null> => {
  const result = await pool.query('SELECT value FROM app_settings WHERE key = $1', ['addy_api_key'])
  if (!result.rows[0]) return null
  const { ciphertext, iv, tag } = result.rows[0].value as { ciphertext: string; iv: string; tag: string }
  return decryptSetting(Buffer.from(ciphertext, 'base64'), Buffer.from(iv, 'base64'), Buffer.from(tag, 'base64'), encryptionKey())
}

export const saveAddyKey = async (apiKey: string) => {
  const encrypted = encryptSetting(apiKey, encryptionKey())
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
  try {
    const response = await fetch('https://app.addy.io/api/v1/api-token-details', {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok
  } catch {
    return false
  }
}
