import test from 'node:test'
import { readFileSync } from 'node:fs'
import { database } from './db.mjs'
test('RLS, roles, marking and replay', async () => {
  const db = await database()
  try {
    for (const file of ['tests/roles.sql', 'tests/timers.sql'])
      await db.exec('begin;' + readFileSync(file, 'utf8') + 'rollback;')
  } finally {
    await db.close()
  }
})
