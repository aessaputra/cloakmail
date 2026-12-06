import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { auth } from '../lib/auth.ts'
import { buildSchemaSql } from '../lib/schema.ts'
import { getSchema } from 'better-auth/db'

const output = resolve(process.argv[2] ?? 'db/auth_schema.generated.sql')
await writeFile(output, buildSchemaSql(getSchema(auth.options)), { flag: 'wx' })
console.info(`Schema written to ${output}`)
