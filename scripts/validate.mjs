import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import Ajv from 'ajv'
const read = (n) => JSON.parse(fs.readFileSync('content/' + n + '.json'))
const bank = read('questions'),
  concepts = read('concepts'),
  sources = Object.values(read('sources'))
const validate = new Ajv().compile(read('schema')),
  ids = new Set(),
  seen = [],
  hashes = {}
const words = (s) =>
  s
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    .join(' ')
for (const q of bank) {
  assert(validate(q), q.id + JSON.stringify(validate.errors))
  assert(!ids.has(q.id), q.id)
  ids.add(q.id)
  assert.equal(new Set(Object.values(q.options).map(words)).size, 4, q.id)
  const c = concepts[q.concept]
  assert(c && sources.includes(q.source))
  for (const k in c) assert.equal(q[k], c[k])
  assert.equal(q.section, q.category === 'Road signs' ? 'signs' : 'rules')
  if (q.asset) assert(fs.existsSync('public/art/' + q.asset + '.svg'))
  assert(new Date(q.verified).toISOString().startsWith(q.verified))
  const set = new Set(words(q.prompt).split(' '))
  for (const [p, s] of seen)
    assert(
      [...set].filter((w) => s.has(w)).length / new Set([...s, ...set]).size <
        0.82,
      'Check similar prompts ' + p + ' and ' + q.id,
    )
  seen.push([q.id, set])
  hashes[q.id + '@' + q.version] = createHash('sha256')
    .update(JSON.stringify(q))
    .digest('hex')
}
const path = 'content/versions.json',
  prev = fs.existsSync(path) ? read('versions') : {}
for (const k in prev)
  assert.equal(
    hashes[k] ??
      read('archive')
        .map((q) => [
          q.id + '@' + q.version,
          createHash('sha256').update(JSON.stringify(q)).digest('hex'),
        ])
        .find((x) => x[0] === k)?.[1],
    prev[k],
    k + ' changed. Archive and bump version.',
  )
if (process.argv.includes('--record'))
  fs.writeFileSync(path, JSON.stringify({ ...prev, ...hashes }, null, 2) + '\n')
else
  for (const k in hashes) assert.equal(prev[k], hashes[k], k + ' not recorded')
const verified = bank.filter((q) => q.status === 'verified')
for (const c in concepts)
  assert(verified.filter((q) => q.concept === c).length >= 2, c)
for (const s of ['signs', 'rules'])
  assert(verified.filter((q) => q.section === s).length >= 20)
const counts = Object.fromEntries(
  [...new Set(verified.map((q) => q.category))].map((c) => [
    c,
    verified.filter((q) => q.category === c).length,
  ]),
)
assert.equal(Object.keys(counts).length, 9)
console.log(verified.length, 'structurally valid published questions', counts)
