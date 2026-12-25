import test from 'node:test'
import assert from 'node:assert/strict'
import { readBank, audit, readJSON, combine } from '../scripts/bank.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const fixture = readBank()
function issues(mutate) {
  const data = structuredClone(fixture)
  mutate(data.questions, data)
  return audit(data, { recordVersions: true }).errors.join('\n')
}
function temp(t) {
  fs.mkdirSync('test-results', { recursive: true })
  const dir = fs.mkdtempSync('test-results/incoming-')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const save = (dir, name, value) =>
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(value))
test('current release meets all named topic and section floors', () => {
  const { errors, coverage } = audit(fixture)
  assert.deepEqual(errors, [])
  assert.equal(coverage.verified, fixture.questions.length)
  assert.equal(Object.keys(coverage.topics).length, 9)
  assert.equal(
    Object.values(coverage.topics).reduce((n, t) => n + t.target, 0),
    600,
  )
  assert.match(
    issues((rows) => rows.splice(0, 1)),
    /signs needs 20|recorded question/,
  )
  assert.match(
    issues((rows) => {
      for (const q of rows)
        if (q.category === 'Penalties')
          ((q.status = 'pending'), (q.verified = null))
    }),
    /Penalties has no verified questions/,
  )
  assert.match(
    issues((rows, b) => (b.concepts.newtopic = { ...b.concepts.flash })),
    /newtopic needs two/,
  )
})
test('malformed schema, answer keys, empty text and repeated options fail', () => {
  for (const edit of [
    (q) => delete q.prompt,
    (q) => (q.unknown = true),
    (q) => (q.version = 0),
    (q) => (q.asset = '../x'),
    (q) => (q.difficulty = 4),
    (q) => (q.status = 'draft'),
    (q) => (q.section = 'rules'),
    (q) => (q.verified = null),
    (q) => delete q.correct,
    (q) => (q.correct = 'e'),
    (q) => delete q.options.b,
    (q) => (q.options.b = '   '),
    (q) => (q.options.e = 'extra'),
  ]) {
    assert.match(
      issues((rows) => edit(rows[0])),
      /questions\[0\]/,
    )
  }
  assert.match(
    issues(
      (rows) => (rows[0].options.b = rows[0].options.a.toUpperCase() + '!'),
    ),
    /distinct/,
  )
  assert.match(
    issues((rows) => (rows[0].verified = '2026-02-30')),
    /verification date/,
  )
})
test('duplicate JSON properties are rejected before validation', (t) => {
  const dir = temp(t)
  const p = path.join(dir, 'test.json')
  fs.writeFileSync(p, '[{"options":{"a":1,"a":2}}]')
  assert.throws(() => readJSON(p), /duplicate JSON property a/)
})
test('ID, normalized text and near duplicates are reported', () => {
  assert.match(
    issues(([a, b]) => (b.id = a.id)),
    /duplicate current/,
  )
  assert.match(
    issues(([a, b]) => (b.prompt = a.prompt.toUpperCase() + '!')),
    /duplicate prompt of/,
  )
  assert.match(
    issues(([a, b]) => (b.prompt = 'Now ' + a.prompt)),
    /near-duplicate/,
  )
})
test('metadata and version integrity', () => {
  assert.match(
    issues(([q]) => (q.concept = 'no-such-concept')),
    /unknown concept/,
  )
  assert.match(
    issues(([q]) => (q.reference = 'different')),
    /metadata override/,
  )
  assert.match(
    issues((rows, b) => delete b.sources.s),
    /invalid category, topic, reference or source/,
  )
  assert.match(
    issues(([q]) => (q.correct = q.correct === 'b' ? 'c' : 'b')),
    /recorded question changed/,
  )
  assert.match(
    issues(([q], b) => b.archive.push(q)),
    /duplicate ID and version/,
  )
})
test('missing alt text, absent images, invalid SVG and unsafe references are rejected', (t) => {
  assert.match(
    issues((rows, b) => delete b.alt.stop),
    /missing alt text/,
  )
  assert.match(
    issues(([q]) => (q.asset = 'missing')),
    /broken image/,
  )
  const dir = temp(t)
  for (const svg of [
    '',
    '<svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect onclick="bad()"/></svg>',
  ]) {
    fs.writeFileSync(path.join(dir, 'bad.svg'), svg)
    assert.match(
      issues(([q], b) => {
        q.asset = 'bad'
        b.alt.bad = 'sample'
        b.extraArt = dir
      }),
      /broken image bad.svg/,
    )
  }
})
test('draft does not replace live data or count toward release coverage', (t) => {
  const dir = temp(t)
  const q = {
    ...fixture.questions[0],
    ...fixture.concepts[fixture.questions[0].concept],
    id: 'on-99001',
    version: 1,
    prompt: 'Synthetic draft for testing the file reader only?',
    status: 'pending',
    verified: null,
  }
  save(dir, 'questions', [q])
  const candidate = combine(fixture, dir)
  const result = audit(candidate)
  assert.deepEqual(result.errors, [])
  assert.equal(result.coverage.verified, fixture.questions.length)
  const out = path.join(dir, 'candidate')
  const run = spawnSync(process.execPath, ['scripts/stage.mjs', dir, out])
  assert.notEqual(run.status, 0)
  assert.match(run.stderr.toString(), /Pending questions/)
  assert(!fs.existsSync(out))
  save(dir, 'questions', [{ ...q, prompt: fixture.questions[0].prompt }])
  assert.match(
    audit(combine(fixture, dir)).errors.join(' '),
    /duplicate prompt/,
  )
})
test('approved revision is staged separately and retains immutable originals', (t) => {
  const dir = temp(t),
    out = path.join(dir, 'candidate')
  const q = fixture.questions[0]
  save(dir, 'questions', [
    {
      ...q,
      ...fixture.concepts[q.concept],
      version: q.version + 1,
      explanation: q.explanation + ' (fixture)',
    },
  ])
  const run = spawnSync(process.execPath, ['scripts/stage.mjs', dir, out])
  assert.equal(run.status, 0, run.stderr.toString())
  const next = readBank(out)
  assert.deepEqual(audit(next).errors, [])
  assert.deepEqual(next.archive.at(-1), q)
  assert.equal(next.questions.at(-1).version, q.version + 1)
  assert.deepEqual(readBank().questions[0], q)
})
