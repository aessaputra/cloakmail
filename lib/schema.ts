import type { getSchema } from 'better-auth/db'

type Schema = ReturnType<typeof getSchema>
type Field = Schema[keyof Schema]['fields'][string]

export const quoteIdentifier = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`

const sqlTypes: Record<string, string> = { string: 'text', date: 'timestamptz', boolean: 'boolean', number: 'integer' }

const sqlDefault = (field: { type: string; defaultValue?: unknown }) => {
  if (typeof field.defaultValue === 'function') return field.type === 'date' ? ' DEFAULT now()' : ''
  if (typeof field.defaultValue === 'boolean' || typeof field.defaultValue === 'number') return ` DEFAULT ${field.defaultValue}`
  if (typeof field.defaultValue === 'string') return ` DEFAULT '${field.defaultValue.replaceAll("'", "''")}'`
  return ''
}

const sqlField = (fieldName: string, field: Field) => {
  const type = sqlTypes[field.type] ?? 'text'
  const name = quoteIdentifier(field.fieldName ?? fieldName)
  const required = field.required ? ' NOT NULL' : ''
  const unique = field.unique ? ' UNIQUE' : ''
  const reference = field.references ? ` REFERENCES ${quoteIdentifier(field.references.model)}(${quoteIdentifier(field.references.field)})${field.references.onDelete ? ` ON DELETE ${field.references.onDelete.toUpperCase()}` : ''}` : ''
  return `${name} ${type}${required}${unique}${sqlDefault(field)}${reference}`
}

export const buildSchemaSql = (schema: Schema) => {
  const tables = Object.entries(schema).map(([tableName, table]) => {
    const id = table.fields.id ?? { type: 'string', required: true, fieldName: 'id' }
    const fields = [`  ${sqlField('id', id)} PRIMARY KEY`, ...Object.entries(table.fields).filter(([fieldName]) => fieldName !== 'id').map(([fieldName, field]) => `  ${sqlField(fieldName, field)}`)]
    return `CREATE TABLE IF NOT EXISTS ${quoteIdentifier(tableName)} (\n${fields.join(',\n')}\n);`
  }).join('\n\n')
  return `-- Generated from Better Auth getSchema(auth.options); review before applying.\n${tables}\n\nCREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());\n`
}
