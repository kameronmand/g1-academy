// Create a disposable candidate for review. Never write into the running bank.
import fs from 'node:fs'
import path from 'node:path'
import { readBank, combine, audit } from './bank.mjs'

const [dir, out] = process.argv.slice(2)
if (!dir || !out || fs.existsSync(out))
  throw Error('Supply an incoming directory and a NEW output directory')
const base = readBank()
const initial = audit(base)
if (initial.errors.length) throw Error(initial.errors.join('\n'))
const next = combine(base, dir)
const result = audit(next)
if (result.errors.length) throw Error(result.errors.join('\n'))
if (next.batch.some((q) => q.status !== 'verified'))
  throw Error('Pending questions cannot enter a release candidate')
fs.mkdirSync(out)
fs.cpSync('content', path.join(out, 'content'), { recursive: true })
const art = path.join(out, 'public/art')
fs.cpSync(base.art, art, { recursive: true })
for (const q of next.batch) {
  if (q.asset && !Object.hasOwn(base.alt, q.asset)) {
    const filename = q.asset + '.svg'
    fs.copyFileSync(
      path.join(next.extraArt, filename),
      path.join(art, filename),
    )
  }
}
for (const name of [
  'questions',
  'archive',
  'concepts',
  'sources',
  'alt',
  'versions',
  'metadata-overrides-by-version',
]) {
  const value =
    name === 'versions'
      ? { ...base.versions, ...result.hashes }
      : name === 'metadata-overrides-by-version'
        ? next.overrides
        : next[name]
  fs.writeFileSync(
    path.join(out, 'content', name + '.json'),
    JSON.stringify(value, null, 2) + '\n',
  )
}
const final = audit(readBank(out))
if (final.errors.length) throw Error(final.errors.join('\n'))
console.log(
  'Validated candidate saved in',
  out,
  'with',
  final.coverage.verified,
  'items. No deployment or database changes.',
)
