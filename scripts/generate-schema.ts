import { writeFile } from 'node:fs/promises'
import { auth } from '../lib/auth.ts'
import { getSchema } from 'better-auth/db'

const schema = getSchema(auth.options)
const sqlTypes: Record<string, string> = { string: 'text', date: 'timestamptz', boolean: 'boolean', number: 'integer' }
const tables = Object.entries(schema).filter(([tableName]) => tableName !== 'user').map(([tableName, table]) => {
  const columns = Object.entries(table.fields).filter(([fieldName]) => fieldName !== 'id').map(([fieldName, field]) => {
    const fieldType = sqlTypes[field.type] ?? 'text'
    const name = `"${field.fieldName ?? fieldName}"`
    const required = field.required ? ' NOT NULL' : ''
    const unique = field.unique ? ' UNIQUE' : ''
    const reference = field.references ? ` REFERENCES "${field.references.model}"("${field.references.field}")${field.references.onDelete ? ` ON DELETE ${field.references.onDelete.toUpperCase()}` : ''}` : ''
    const defaultValue = field.defaultValue === false ? ' DEFAULT false' : field.defaultValue === true ? ' DEFAULT true' : ''
    return `  ${name} ${fieldType}${required}${unique}${defaultValue}${reference}`
  })
  return `CREATE TABLE IF NOT EXISTS "${tableName}" (\n  id text PRIMARY KEY,\n${columns.join(',\n')}\n);`
}).join('\n\n')

const userFields = Object.entries(schema.user.fields).map(([fieldName, field]) => {
  const name = `"${field.fieldName ?? fieldName}"`
  return `  ${name} ${sqlTypes[field.type] ?? 'text'}${field.required ? ' NOT NULL' : ''}${field.unique ? ' UNIQUE' : ''}${field.defaultValue === false ? ' DEFAULT false' : ''}`
}).join(',\n')
const sql = `-- Generated from Better Auth getSchema(auth.options); review before applying.\nCREATE TABLE IF NOT EXISTS "user" (\n  id text PRIMARY KEY,\n${userFields}\n);\n\n${tables}\n\nCREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());\n`
await writeFile('db/migrations/001_auth_settings.sql', sql)
