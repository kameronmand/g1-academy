import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { visit } from 'jsonc-parser'
import { SaxesParser } from 'saxes'
import Ajv from 'ajv'
import { knownSingletons, reviewedPair } from './release-rules.mjs'

const nonempty = (v) => typeof v === 'string' && v.trim().length > 0
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const idOf = (q) => q.id + '@' + q.version
const hash = (q) => createHash('sha256').update(JSON.stringify(q)).digest('hex')
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const fail = (m) => {
  throw new Error(m)
}

// JSON.parse silently drops all but the last duplicate property.
export function readJSON(file) {
  const text = fs.readFileSync(file, 'utf8')
  try {
    const value = JSON.parse(text),
      stack = []
    visit(text, {
      onObjectBegin() {
        stack.push(new Set())
      },
      onObjectProperty(name, offset, length, line) {
        const keys = stack.at(-1)
        if (keys.has(name))
          fail('duplicate JSON property ' + name + ' at line ' + (line + 1))
        keys.add(name)
      },
      onObjectEnd() {
        stack.pop()
      },
    })
    return value
  } catch (e) {
    fail(file + ': ' + e.message)
  }
}

export function verifySvg(file) {
  const st = fs.lstatSync(file)
  if (!st.isFile() || !st.size) fail('expected a nonempty SVG file')
  const xml = new SaxesParser({ xmlns: true })
  let root = false,
    drawn = false
  const shapes = [
    'path',
    'polygon',
    'polyline',
    'line',
    'rect',
    'circle',
    'ellipse',
    'text',
  ]
  xml.on('doctype', () => fail('DOCTYPE is not permitted'))
  xml.on('processinginstruction', () =>
    fail('processing instructions are not permitted'),
  )
  xml.on('opentag', (tag) => {
    if (!root) {
      root = true
      const box =
        tag.attributes.viewBox?.value.trim().split(/[ ,]+/).map(Number) ?? []
      if (
        tag.local !== 'svg' ||
        box.length !== 4 ||
        !box.every(Number.isFinite) ||
        box[2] <= 0 ||
        box[3] <= 0
      )
        fail('SVG needs a valid viewBox')
    }
    if (
      tag.uri !== 'http://www.w3.org/2000/svg' ||
      ![...shapes, 'svg', 'g', 'title', 'desc', 'tspan'].includes(tag.local)
    )
      fail('unsupported SVG element ' + tag.name)
    if (shapes.includes(tag.local)) drawn = true
    for (const attr of Object.values(tag.attributes)) {
      if (
        /^(on|href$|style$|src$|base$)/i.test(attr.local) ||
        /url\s*\(/i.test(attr.value)
      )
        fail('unsupported SVG attribute ' + attr.name)
    }
  })
  xml.write(fs.readFileSync(file, 'utf8')).close()
  if (!drawn) fail('no drawable SVG element')
}

export function readBank(root = '.') {
  const get = (name) => readJSON(path.join(root, 'content', name + '.json'))
  return {
    schema: get('schema'),
    topics: get('topics'),
    questions: get('questions'),
    archive: get('archive'),
    versions: get('versions'),
    crosswalk: fs.existsSync(path.join(root, 'content/version-crosswalk.json'))
      ? get('version-crosswalk')
      : [],
    overrides: fs.existsSync(
      path.join(root, 'content/metadata-overrides-by-version.json'),
    )
      ? get('metadata-overrides-by-version')
      : {},
    concepts: get('concepts'),
    sources: get('sources'),
    alt: get('alt'),
    art: path.join(root, 'public', 'art'),
  }
}

// Incoming files overlay metadata only by adding new keys. A revised item replaces
// its predecessor for comparison, while the original is kept for historical reports.
export function combine(base, dir) {
  const read = (name) => readJSON(path.join(dir, name + '.json'))
  const items = read('questions')
  if (!Array.isArray(items) || !items.length)
    fail('Expected a nonempty questions.json array')
  const merged = {
    ...base,
    archive: [...base.archive],
    batch: items,
    extraArt: path.join(dir, 'public', 'art'),
  }
  for (const field of ['concepts', 'sources', 'alt']) {
    const extra = fs.existsSync(path.join(dir, field + '.json'))
      ? read(field)
      : {}
    if (!record(extra)) fail(field + '.json must be an object')
    for (const k in extra)
      if (Object.hasOwn(base[field], k))
        fail(field + ' entry already exists: ' + k + '. Send additions only.')
    merged[field] = { ...base[field], ...extra }
  }
  const ids = new Set(items.map((q) => q?.id))
  merged.overrides = Object.fromEntries(
    Object.entries(base.overrides ?? {}).filter(
      ([key]) => !ids.has(key.split('@')[0]),
    ),
  )
  for (const current of base.questions)
    if (ids.has(current.id)) merged.archive.push(current)
  merged.questions = [...base.questions.filter((q) => !ids.has(q.id)), ...items]
  return merged
}

export function audit(input, { recordVersions = false } = {}) {
  const {
    schema,
    topics,
    questions,
    archive,
    versions,
    overrides = {},
    crosswalk = [],
    concepts,
    sources,
    alt,
    art,
    extraArt,
    batch,
  } = input
  const examiner = new Map(
    crosswalk
      .filter((row) => row.published_key)
      .map((row) => [row.published_key, row]),
  )
  const errors = [],
    hashes = {},
    seen = new Map(),
    appliedOverrides = new Set(),
    byId = new Map(),
    images = new Set(),
    imageDigests = new Map()
  const problem = (id, msg) => errors.push(id + ': ' + msg)
  const validate = new Ajv({ allErrors: true }).compile(schema)
  for (const [name, obj] of Object.entries({
    topics,
    concepts,
    sources,
    alt,
    versions,
  }))
    if (!record(obj)) fail(name + ' must be an object')
  if (!Array.isArray(questions) || !Array.isArray(archive))
    fail('Questions and archive must be arrays')
  const names = Object.keys(topics)
  if (
    names.length !== 9 ||
    names.some((c) => !schema.properties.category.enum.includes(c)) ||
    schema.properties.category.enum.length !== names.length
  )
    problem('topics', 'category list differs from schema')
  const counts = new Map(names.map((c) => [c, 0])),
    sections = { signs: 0, rules: 0 },
    variants = new Map(Object.keys(concepts).map((c) => [c, 0]))
  for (const [name, t] of Object.entries(topics))
    if (
      t?.section !== (name === 'Road signs' ? 'signs' : 'rules') ||
      !Number.isInteger(t.target) ||
      t.target <= 0
    )
      problem(name, 'invalid topic section or target')
  for (const [slug, url] of Object.entries(sources)) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(slug) ||
      !nonempty(url) ||
      !/^https:\/\/www\.ontario\.ca\/\S+$/.test(url) ||
      !URL.canParse(url)
    )
      problem('sources.' + slug, 'invalid source URL or key')
  }
  for (const [c, v] of Object.entries(concepts)) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(c) ||
      !record(v) ||
      Object.keys(v).length !== 4 ||
      !counts.has(v.category) ||
      !nonempty(v.subcategory) ||
      !nonempty(v.reference) ||
      !Object.values(sources).includes(v.source)
    )
      problem('concepts.' + c, 'invalid category, topic, reference or source')
  }
  const checkArt = (name, id) => {
    if (images.has(name)) return
    images.add(name)
    if (!Object.hasOwn(alt, name) || !nonempty(alt[name]))
      problem(id, 'missing alt text for ' + name)
    const file = name + '.svg'
    const original = path.join(art, file),
      incoming = extraArt && path.join(extraArt, file)
    const hasIncoming = incoming && fs.existsSync(incoming)
    if (hasIncoming && fs.existsSync(original))
      problem(id, 'asset already exists, use a new filename: ' + file)
    try {
      const file = hasIncoming ? incoming : original
      verifySvg(file)
      imageDigests.set(
        name,
        createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
      )
    } catch (e) {
      problem(id, 'broken image ' + file + ' — ' + e.message)
    }
  }
  for (const [rows, historic] of [
    [archive, true],
    [questions, false],
  ]) {
    for (const [i, q] of rows.entries()) {
      const name =
        (historic ? 'archive' : 'questions') + '[' + i + '] ' + (q?.id ?? '')
      if (!validate(q)) {
        for (const e of validate.errors)
          problem(name + e.instancePath, e.message)
        continue
      }
      const id = idOf(q)
      if (Object.hasOwn(hashes, id))
        problem(name, 'duplicate ID and version ' + id)
      hashes[id] = hash(q)
      const sequence = byId.get(q.id) ?? { current: 0, old: [] }
      if (historic) sequence.old.push(q.version)
      else {
        if (sequence.current) problem(id, 'duplicate current question ID')
        sequence.current = q.version
      }
      byId.set(q.id, sequence)
      if (['Weak & due', q.category, q.concept].join(' · ').length > 250)
        problem(id, 'topic slug exceeds session settings limit')
      if (q.status === 'pending' && (!batch || historic || !batch.includes(q)))
        problem(id, 'pending material must stay outside release files')
      if (q.status === 'verified') {
        const d = new Date(q.verified)
        if (
          !Number.isFinite(d.valueOf()) ||
          d.toISOString().slice(0, 10) !== q.verified ||
          d > Date.now()
        )
          problem(id, 'invalid or future verification date')
      }
      const answers = Object.values(q.options).map(normalize)
      if (answers.some((v) => !v) || new Set(answers).size !== 4)
        problem(id, 'need four distinct, nonempty answers')
      if (q.asset !== null) checkArt(q.asset, id)
      if (historic) continue
      const c = concepts[q.concept]
      if (!Object.hasOwn(concepts, q.concept) || !record(c))
        problem(id, 'unknown concept ' + q.concept)
      else {
        const differences = Object.fromEntries(
          ['category', 'subcategory', 'source', 'reference']
            .filter((field) => q[field] !== c[field])
            .map((field) => [field, q[field]]),
        )
        const entry = Object.hasOwn(overrides, id) && overrides[id]
        if (Object.keys(differences).length || entry) {
          if (
            !entry ||
            !record(entry.override) ||
            Object.keys(entry).length !== 3 ||
            entry.reviewed_key !== examiner.get(id)?.examiner_key ||
            examiner.get(id)?.published_sha256 !== hashes[id] ||
            entry.published_sha256 !== hashes[id] ||
            !Object.keys(differences).length ||
            Object.keys(entry.override).length !==
              Object.keys(differences).length ||
            !Object.entries(differences).every(
              ([field, value]) =>
                (field === 'reference' || field === 'source') &&
                Object.hasOwn(entry.override, field) &&
                entry.override[field] === value,
            ) ||
            !Object.values(sources).includes(q.source)
          ) {
            problem(id, 'invalid or missing version-bound metadata override')
          } else appliedOverrides.add(id)
        }
      }
      const prompt = normalize(q.prompt)
      if (!prompt) problem(id, 'empty prompt')
      const tokens = new Set(prompt.split(' '))
      for (const [other, v] of seen) {
        if (v.prompt === prompt) {
          problem(id, 'duplicate prompt of ' + other)
          continue
        }
        let intersection = 0
        for (const t of tokens) if (v.tokens.has(t)) intersection++
        if (
          intersection / (tokens.size + v.tokens.size - intersection) >= 0.82 &&
          !reviewedPair(
            id,
            hashes[id],
            imageDigests.get(q.asset),
            other,
            hashes[other],
            v.art,
          )
        )
          problem(id, 'near-duplicate prompt of ' + other)
      }
      seen.set(id, { tokens, prompt, art: imageDigests.get(q.asset) })
      if (q.status === 'verified') {
        counts.set(q.category, (counts.get(q.category) ?? 0) + 1)
        sections[q.section]++
        if (variants.has(q.concept))
          variants.set(q.concept, variants.get(q.concept) + 1)
      }
    }
  }
  for (const id of Object.keys(overrides))
    if (!appliedOverrides.has(id)) problem(id, 'unused metadata override')
  for (const [id, { current, old }] of byId) {
    const revisions = old.sort((a, b) => a - b)
    if (
      revisions.some((v, i) => v !== i + 1) ||
      (current && current !== old.length + 1)
    )
      problem(
        id,
        'revisions must start at 1 and advance by one with prior versions archived',
      )
    if (
      batch &&
      old.length &&
      !old.every((v) => Object.hasOwn(versions, id + '@' + v))
    )
      problem(id, 'cannot replace an unrecorded revision')
  }
  for (const [k, expected] of Object.entries(versions))
    if (hashes[k] !== expected)
      problem(
        k,
        'recorded question changed or absent; archive the original and increment version',
      )
  if (!recordVersions && !batch)
    for (const k of Object.keys(hashes))
      if (!Object.hasOwn(versions, k)) problem(k, 'unrecorded version')
  for (const [k, v] of Object.entries(alt))
    if (!/^[a-z-]+$/.test(k) || !nonempty(v) || !images.has(k))
      problem(k, 'invalid or unused image description')
  if (extraArt && fs.existsSync(extraArt))
    for (const file of fs.readdirSync(extraArt)) {
      if (!file.endsWith('.svg') || !images.has(file.slice(0, -4)))
        problem(file, 'unexpected or unreferenced artwork')
    }
  const coverageErrors = [],
    coverageWarnings = []
  for (const [k, n] of variants)
    if (n < 2)
      (n === 1 && knownSingletons.has(k)
        ? coverageWarnings
        : coverageErrors
      ).push(k + ' needs two verified variants (has ' + n + ')')
  for (const [k, n] of counts)
    if (!n) coverageErrors.push(k + ' has no verified questions')
  for (const [k, n] of Object.entries(sections))
    if (n < 20)
      coverageErrors.push(k + ' needs 20 verified questions (has ' + n + ')')
  // Pending batches may introduce a concept before its paired variation is ready.
  const draft = batch?.some((q) => q?.status === 'pending')
  if (!draft) errors.push(...coverageErrors)
  const coverage = {
    sections,
    verified: sections.signs + sections.rules,
    topics: Object.fromEntries(
      [...counts].map(([k, n]) => [k, { count: n, target: topics[k]?.target }]),
    ),
    concepts: Object.fromEntries(variants),
  }
  return {
    errors,
    coverage,
    hashes,
    advisories: [...coverageWarnings, ...(draft ? coverageErrors : [])],
  }
}
