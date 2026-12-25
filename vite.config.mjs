import { defineConfig } from 'vite'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

// The guest deployment is a sample even after the family catalog expands.
export default defineConfig(({ mode }) => {
  if (mode !== 'demo') return {}
  const root = process.cwd()
  const read = (name) =>
    JSON.parse(readFileSync(path.join(root, 'content', name + '.json')))
  const { guest, held } = read('release')
  const current = read('questions').filter(
    (q) =>
      q.status === 'verified' && !Object.hasOwn(held, q.id + '@' + q.version),
  )
  const counts = new Map()
  for (const q of current)
    counts.set(q.concept, (counts.get(q.concept) ?? 0) + 1)
  const sample = current.filter(
    (q) => guest.includes(q.id) && counts.get(q.concept) >= 2,
  )
  const archive = read('archive').filter((q) => guest.includes(q.id))
  const assets = new Set(
    [...sample, ...archive].filter((q) => q.asset).map((q) => q.asset),
  )
  const sources = {
    'questions.json': sample,
    'archive.json': archive,
    'alt.json': Object.fromEntries(
      Object.entries(read('alt')).filter(([k]) => assets.has(k)),
    ),
    'release.json': { guest, held: {} },
  }
  return {
    publicDir: false,
    define: {
      'import.meta.env.VITE_G1_GUEST_SAMPLE': JSON.stringify(
        String(sample.length),
      ),
    },
    plugins: [
      {
        name: 'guest-sample',
        load(id) {
          const name = path.basename(id)
          if (
            path.dirname(id) === path.join(root, 'content') &&
            Object.hasOwn(sources, name)
          )
            return JSON.stringify(sources[name])
        },
        generateBundle() {
          for (const name of readdirSync('public', { withFileTypes: true })
            .filter((e) => e.isFile())
            .map((e) => e.name))
            this.emitFile({
              type: 'asset',
              fileName: name,
              source: readFileSync('public/' + name),
            })
          for (const name of assets)
            this.emitFile({
              type: 'asset',
              fileName: 'art/' + name + '.svg',
              source: readFileSync('public/art/' + name + '.svg'),
            })
        },
      },
    ],
  }
})
