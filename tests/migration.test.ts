import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../db/migrations/001_auth_settings.sql', import.meta.url), 'utf8')

test('base migration creates tables used by auth and settings', () => {
  for (const table of ['"user"', '"session"', '"account"', '"verification"', '"ssoProvider"', 'app_settings']) {
    assert.ok(migration.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `missing table ${table}`)
  }
  assert.match(migration, /"oidcConfig" text/)
  assert.match(migration, /"samlConfig" text/)
  assert.match(migration, /value jsonb NOT NULL/)
})
