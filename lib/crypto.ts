import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export const encryptSetting = (value: string, key: Buffer) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return { ciphertext, iv, tag: cipher.getAuthTag() }
}

export const decryptSetting = (ciphertext: Buffer, iv: Buffer, tag: Buffer, key: Buffer) => {
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}
