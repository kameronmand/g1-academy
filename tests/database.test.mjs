import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { database } from './db.mjs'
test('RLS, roles, marking, timers and atomic answer-key sync', async () => {
  const db = await database()
  try {
    for (const file of [
      'tests/roles.sql',
      'tests/timers.sql',
      'tests/invites.sql',
    ])
      await db.exec('begin;' + readFileSync(file, 'utf8') + 'rollback;')
    const seed = execFileSync('node', ['scripts/seed.mjs']).toString()
    await db.exec(seed)
    await db.exec(
      "update academy.bank set concept='mismatch' where key=(select min(key) from academy.bank)",
    )
    await assert.rejects(db.exec(seed), /Answer key collision/)
    assert.equal(
      (
        await db.query(
          'select count(*)::int as n from academy.bank where not current_version',
        )
      ).rows[0].n,
      231,
    )
  } finally {
    await db.close()
  }
})
