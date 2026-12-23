// Local-only exercise of a pending batch. Never call hosted Auth or run package code.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { build, preview } from 'vite'
import { chromium, devices } from 'playwright'
import { readBank, combine, audit, readJSON } from '../scripts/bank.mjs'
import { database } from './db.mjs'

const dir = process.argv[2]
if (!dir || process.argv.length !== 3)
  throw Error('Pass a normalized batch directory or --synthetic')
const base = readBank()
assert.deepEqual(audit(base).errors, [])
assert.equal(base.questions.length, 46, 'Recheck the integration baseline')
fs.mkdirSync('test-results', { recursive: true })
const root = fs.mkdtempSync(path.resolve('test-results', 'isolated-'))
let browser, server, db
const save = (file, obj) =>
  fs.writeFileSync(path.join(root, file), JSON.stringify(obj))
try {
  const synthetic = dir === '--synthetic'
  if (synthetic) {
    console.log('SYNTHETIC TEST ONLY. No author submission tested.')
    const rows = []
    for (const [category, { target }] of Object.entries(base.topics)) {
      const sample = base.questions.filter((q) => q.category === category)
      for (let n = 0; n < target; n++) {
        const i = rows.length
        rows.push({
          ...sample[n % sample.length],
          id: 'on-' + (10000 + i),
          prompt: 'Fixture ' + i + '?',
          status: 'pending',
          verified: null,
        })
      }
    }
    save('questions.json', rows)
  }
  const input = combine(base, synthetic ? root : dir)
  const { batch, questions, alt } = input
  const report = audit(input)
  const original = new Set(base.questions.map((x) => x.id))
  const issues = [...report.errors]
  if (batch.length !== 600)
    issues.push('Expected 600 additions, received ' + batch.length)
  for (const [i, item] of batch.entries()) {
    if (item?.status !== 'pending' || item?.verified !== null)
      issues.push('Item ' + i + ' must remain pending with a null review date')
    if (original.has(item?.id)) issues.push('Existing ID reused: ' + item.id)
  }
  console.log(
    JSON.stringify(
      {
        source: synthetic ? 'synthetic' : 'pending submission',
        incoming: batch.length,
        release: report.coverage.verified,
        byTopic: Object.fromEntries(
          Object.keys(base.topics).map((t) => [
            t,
            batch.filter((q) => q?.category === t).length,
          ]),
        ),
        artwork: Object.keys(alt).length,
        advisories: report.advisories,
        issues,
      },
      null,
      2,
    ),
  )
  assert.equal(
    issues.length,
    0,
    'Resolve all structural issues before exercising the batch',
  )
  assert.equal(questions.length, 646)
  assert.deepEqual(questions.slice(0, 46), base.questions)
  assert.equal(report.coverage.verified, 46)
  // Use a disposable copy of the client. Preserve every pending flag. No
  // production loader or build mode can opt into this test-only question pool.
  for (const f of ['index.html', 'src', 'public', 'content'])
    fs.cpSync(f, path.join(root, f), { recursive: true })
  save('content/questions.json', questions)
  save('content/alt.json', alt)
  const groupFile = path.join(dir, 'study-groups.json')
  const aliases =
    synthetic || !fs.existsSync(groupFile) ? {} : readJSON(groupFile)
  for (const [id, target] of Object.entries(aliases)) {
    assert(
      Object.hasOwn(input.concepts, id) && Object.hasOwn(base.concepts, target),
    )
    assert.equal(input.concepts[id].category, base.concepts[target].category)
    assert(!Object.hasOwn(aliases, target))
  }
  save('src/study-groups.json', aliases)
  for (const name of Object.keys(alt)) {
    if (!Object.hasOwn(base.alt, name))
      fs.copyFileSync(
        path.join(input.extraArt, name + '.svg'),
        path.join(root, 'public/art', name + '.svg'),
      )
  }
  const file = path.join(root, 'src/engine.ts')
  const engine = fs.readFileSync(file, 'utf8')
  const guard =
    "export const bank = data.filter((q) => q.status === 'verified')"
  assert(engine.includes(guard))
  fs.writeFileSync(file, engine.replace(guard, 'export const bank = data'))
  const e = await import(pathToFileURL(file))
  assert.equal(e.bank.length, 646)
  assert.equal(e.config.fullCurriculum, false)
  const first = e.key(base.questions[0])
  const wrong = (q) => (q.correct === 'a' ? 'b' : 'a')
  db = await database()
  const uid = randomUUID()
  await db.query('insert into auth.users(id) values($1)', [uid])
  await db.query(
    "insert into academy.members(id,alias) values($1,'Review fixture')",
    [uid],
  )
  const send = (p, caller = uid) =>
    db.transaction(async (tx) => {
      await tx.exec(
        "set local role authenticated; set local request.jwt.claim.sub='" +
          caller +
          "'",
      )
      return (await tx.query('select public.g1($1) as result', [p])).rows[0]
        .result
    })
  async function practice(k, choice) {
    const id = randomUUID()
    await send({
      action: 'start',
      id,
      mode: 'Practice',
      clock: 'Off',
      seconds: 0,
      ids: [k],
    })
    return send({ action: 'finish', id, q: k, rev: 0, choice })
  }
  const prior = (await practice(first, e.lookup[first].correct)).sessions[0]
  assert.equal(prior.score.total, 1)
  // Parameterized insert into an in-memory database only. No live SQL is emitted.
  await db.query(
    `insert into academy.bank(key,section,concept,correct,study_group)
 select id||'@'||version,section,concept,correct,coalesce($2::jsonb->>concept,concept) from jsonb_to_recordset($1::jsonb)
 as q(id text,version integer,section text,concept text,correct text)`,
    [JSON.stringify(batch), JSON.stringify(aliases)],
  )
  const keys = (
    await db.query('select * from academy.bank where current_version')
  ).rows
  assert.equal(keys.length, 646)
  for (const row of keys) {
    const q = e.lookup[row.key]
    assert.equal(row.correct, q.correct)
    assert.equal(row.concept, q.concept)
    assert.equal(row.study_group, e.groupOf(q))
    assert.equal(row.section, q.section)
    const s = { ids: [row.key], answers: { [row.key]: { choice: q.correct } } }
    e.grade(s, 1)
    assert.equal(s.score.total, 1)
    s.answers[row.key].choice = wrong(q)
    e.grade(s, 1)
    assert.equal(s.score.total, 0)
  }
  // Exercise the installed database marker on every key with both answer
  // outcomes. Keep these fixture sessions out of the simulated learner's history.
  const other = randomUUID(),
    admin = randomUUID()
  await db.query('insert into auth.users(id) values($1),($2)', [other, admin])
  await db.query(
    "insert into academy.members(id,alias,supervisor) values ($1,'Second',false),($2,'Admin',true)",
    [other, admin],
  )
  for (let start = 0; start < keys.length; start += 100) {
    const ids = keys.slice(start, start + 100).map((r) => r.key)
    for (const ok of [true, false]) {
      const id = randomUUID()
      const answers = Object.fromEntries(
        ids.map((k) => [
          k,
          { choice: ok ? e.lookup[k].correct : wrong(e.lookup[k]) },
        ]),
      )
      await db.query(
        "insert into academy.sessions(id,learner,mode,ids,clock,seconds,settings,started,answers) values($1,$2,'Practice',$3,'Off',0,'',1,$4)",
        [id, other, ids, JSON.stringify(answers)],
      )
      await db.query(
        'select academy.finish(s,2) from academy.sessions s where s.id=$1',
        [id],
      )
      const marked = (
        await db.query(
          'select score,answers from academy.sessions where id=$1',
          [id],
        )
      ).rows[0]
      assert.equal(marked.score.total, ok ? ids.length : 0)
      assert.equal(marked.score.missing, 0)
      for (const key of ids) assert.equal(marked.answers[key].ok, ok)
    }
  }
  await assert.rejects(
    send({ action: 'load', student: other }),
    /Access denied/,
  )
  await assert.rejects(
    send({ action: 'load', student: uid }, other),
    /Access denied/,
  )
  await assert.rejects(
    send({ action: 'start', mode: 'Mock' }, admin),
    /Read only/,
  )
  assert.equal(
    (await send({ action: 'load', student: other }, admin)).sessions.length,
    14,
  )
  console.log(
    'Database grading accepted and rejected the expected choices for all keys. Role boundaries passed.',
  )
  const q = batch[0],
    k = e.key(q)
  const after = await practice(k, wrong(q))
  assert.deepEqual(
    after.sessions.find((x) => x.id === prior.id),
    prior,
  )
  assert.equal(after.sessions[0].score.total, 0)
  const viewed = await send({ action: 'load', student: uid }, admin)
  assert.deepEqual(viewed.sessions, after.sessions)
  const stats = e.analyse(after)
  assert.equal(stats.seen, 2)
  assert(stats.focus.some((x) => x.id === e.groupOf(q)))
  assert(e.pool(after, 'Weak & due').includes(k))
  if (!synthetic) {
    assert.equal(e.groupOf(q), e.groupOf(e.lookup[first]))
    assert(e.pool(after, 'Weak & due').includes(first))
    assert.equal(
      stats.byConcept.find((x) => x.id === e.groupOf(q)).list.length,
      2,
    )
  }
  const seen = { sql: new Set(), guest: new Set() }
  let guest = e.blank()
  const rounds = Math.ceil(Math.max(...Object.values(e.sectionSizes)) / 20) + 1
  for (let n = 1; n <= rounds; n++) {
    const start = { action: 'start', mode: 'Mock', id: randomUUID() }
    const mock = (await send(start)).sessions[0]
    guest = e.local(guest, start, Date.now() + n)
    for (const [kind, s] of [
      ['sql', mock],
      ['guest', guest.sessions[0]],
    ]) {
      assert.equal(new Set(s.ids).size, 40)
      if (!synthetic)
        assert.equal(
          new Set(s.ids.map((id) => e.groupOf(e.lookup[id]))).size,
          40,
        )
      for (const [i, id] of s.ids.entries()) {
        assert.equal(e.lookup[id].section, i < 20 ? 'signs' : 'rules')
        seen[kind].add(id)
      }
      for (const [section, total] of Object.entries(e.sectionSizes)) {
        const count = [...seen[kind]].filter(
          (id) => e.lookup[id].section === section,
        ).length
        assert.equal(
          count,
          Math.min(n * 20, total),
          kind + ' rotation in ' + section,
        )
      }
    }
    e.grade(guest.sessions[0], Date.now() + n)
    const saved = (
      await send({
        action: 'finish',
        id: mock.id,
        q: mock.ids[0],
        rev: 0,
        choice: e.lookup[mock.ids[0]].correct,
      })
    ).sessions[0]
    assert.equal(saved.score.total, 1)
    assert.equal(saved.score.missing, 39)
  }
  console.log(
    'Both mock selectors covered all 646 keys. Scoring, prior history and weak-topic review passed.',
  )
  const config = {
    root,
    base: './',
    mode: 'demo',
    configFile: false,
    envDir: false,
    logLevel: 'error',
  }
  await build(config)
  server = await preview({ ...config, preview: { host: '127.0.0.1' } })
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  })
  for (const profile of ['iPhone 13', 'Pixel 5']) {
    const p = await browser.newPage({
      ...devices[profile],
      serviceWorkers: 'block',
    })
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    await p.route('**/*', (route) =>
      new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue()
        : route.abort(),
    )
    p.setDefaultTimeout(10000)
    const tap = (name) => p.getByRole('button', { name, exact: true }).tap()
    const fits = async () =>
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
    await p.goto(server.resolvedUrls.local[0])
    await p.locator('.card').filter({ hasText: 'Mock exam' }).tap()
    await tap('Start mock exam')
    await p.getByText('Question 1 of 40').waitFor()
    await p.locator('.option').first().tap()
    await p.waitForSelector('.option.selected')
    await fits()
    await p.reload()
    await p.waitForSelector('.option.selected')
    await tap('Finish session')
    await tap('Submit')
    await p.getByText(/39 unanswered/).waitFor()
    assert.equal(await p.locator('h3').count(), 40)
    await fits()
    await p.locator('nav').getByRole('button', { name: 'Progress' }).tap()
    await p.getByText('1 / 646', { exact: true }).waitFor()
    const total = await p
      .locator('.topic progress')
      .evaluateAll((ns) => ns.reduce((sum, n) => sum + n.max, 0))
    assert.equal(total, 646)
    await fits()
    await p.evaluate(async (names) => {
      for (const name of names) {
        const img = new Image()
        img.src = './art/' + name + '.svg'
        await img.decode()
      }
    }, Object.keys(alt))
    assert.deepEqual(errors, [])
    await p.close()
    console.log(
      profile,
      'touch mock, reload, grading, coverage, layout and SVG decoding passed in Chromium',
    )
  }
} finally {
  await browser?.close()
  if (server) await server.close()
  await db?.close()
  fs.rmSync(root, { recursive: true, force: true })
}
