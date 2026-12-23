import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { readJSON, readBank, combine, audit } from '../scripts/bank.mjs'

const batchDir = 'review/pending'
const base = readBank()
const incoming = combine(base, batchDir)
const provenance = readJSON('review/intake/provenance.json')
const manifest = readJSON('review/intake/sha256.json')
const hash = (data) => createHash('sha256').update(data).digest('hex')
const count = (values) =>
  Object.fromEntries(
    Object.entries(Object.groupBy(values, (x) => x)).map(([k, v]) => [
      k,
      v.length,
    ]),
  )
test('all 600 original records recover byte-for-byte from the pending JSON and the stated draft date', () => {
  const { batch } = incoming
  assert.equal(batch.length, 600)
  assert(
    batch.every(
      (q) => q.status === 'pending' && q.verified === null && q.version === 1,
    ),
  )
  assert.deepEqual(
    batch.map((q) => q.id).sort(),
    Array.from(
      { length: 600 },
      (_, i) => 'on-' + String(i + 47).padStart(3, '0'),
    ),
  )
  // Reconstruct the vendor serialization in memory only, to compare its digest.
  const raw =
    JSON.stringify(
      batch.map((q) => ({ ...q, verified: provenance.draftSourcePassDate })),
      null,
      2,
    ) + '\n'
  assert.equal(hash(raw), manifest['questions.json'])
  assert.deepEqual(
    count(batch.map((q) => q.source)),
    readJSON('review/intake/source-index.json'),
  )
  assert.deepEqual(count(batch.map((q) => q.correct)), {
    a: 150,
    b: 150,
    c: 150,
    d: 150,
  })
  assert.deepEqual(count(batch.map((q) => q.section)), {
    signs: 160,
    rules: 440,
  })
  assert.equal(new Set(batch.map((q) => q.concept)).size, 190)
  assert.equal(batch.filter((q) => q.asset).length, 40)
  for (const f of ['sources.json', 'concepts.json'])
    assert.equal(hash(readFileSync(batchDir + '/' + f)), manifest[f])
  for (const f of ['schema.json', 'source-index.json'])
    assert.equal(hash(readFileSync('review/intake/' + f)), manifest[f])
  const images = Object.keys(manifest).filter((k) =>
    k.startsWith('public/art/'),
  )
  assert.equal(images.length, 33)
  for (const name of images) {
    const bytes = name.startsWith('public/art/qa-')
      ? readFileSync(batchDir + '/' + name)
      : readFileSync(name, 'utf8') + '\n'
    assert.equal(hash(bytes), manifest[name], name)
  }
})
test('combined intake passes the app schema and leaves all pending questions outside the operational seed and release', () => {
  const report = audit(incoming)
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.coverage.sections, { signs: 20, rules: 26 })
  assert.equal(report.coverage.verified, 46)
  assert.deepEqual(incoming.questions.slice(0, 46), base.questions)
  assert.equal(incoming.questions.length, 646)
  assert.equal(report.advisories.length, 190)
  const sql = spawnSync(process.execPath, ['scripts/seed.mjs'], {
    encoding: 'utf8',
  })
  assert.equal(sql.status, 0)
  for (const q of incoming.batch) assert(!sql.stdout.includes(q.id + '@1'))
  const staged = spawnSync(
    process.execPath,
    ['scripts/stage.mjs', batchDir, 'test-results/rejected-' + process.pid],
    { encoding: 'utf8' },
  )
  assert.notEqual(staged.status, 0)
  assert.match(staged.stderr, /Pending questions cannot enter/)
})
