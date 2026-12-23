// Against the real family deployment. Test only while there are NO enrolled families.
import { chromium, devices } from 'playwright'
import assert from 'node:assert/strict'
import { loadEnv } from 'vite'
import { lookup } from '../src/engine.ts'
const env = loadEnv('family', process.cwd(), '')
const url = 'https://g1-academy-family.kameron-m.chatgpt.site/'
const origin = new URL(env.VITE_SUPABASE_URL).origin
const accounts = ['A', 'B', 'SUP'].map((role) => {
  const handle = env['G1_' + role + '_HANDLE'],
    code = env['G1_' + role + '_CODE'],
    password = env['G1_' + role + '_PASSWORD']
  assert(
    /^g1-smoke-[a-f0-9]{14}$/.test(handle) &&
      /^[a-f0-9]{32}$/.test(code) &&
      password?.length >= 6,
    'Only synthetic accounts may be used',
  )
  return { handle, code, password, role }
})
const browser = await chromium.launch({
  executablePath: env.CHROMIUM || '/usr/bin/chromium',
})
const tap = (p, name) => p.getByRole('button', { name, exact: true }).tap()
const response = (p, action) =>
  p.waitForResponse(
    (r) =>
      r.url() === origin + '/rest/v1/rpc/g1' &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON().p.action === action,
  )
async function fits(p) {
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'horizontal overflow',
  )
}
const errors = []
async function open(i, device = 'iPhone 13', create = false) {
  const p = await browser.newPage({ ...devices[device], deviceScaleFactor: 1 })
  p.setDefaultTimeout(25000)
  p.on('pageerror', (e) => errors.push(e.name))
  const { handle, code, password, role } = accounts[i]
  assert.equal((await p.goto(url)).status(), 200)
  await p.getByText('Welcome back').waitFor()
  await fits(p)
  if (create) {
    await tap(p, 'Use a setup code')
    await p.locator('[name=code]').fill(code)
  } else await p.locator('[name=username]').fill(handle)
  await p.locator('[name=password]').fill(password)
  const rpc = response(p, 'load')
  if (create) {
    const activate = p.waitForResponse(
      (r) =>
        r.url() === origin + '/functions/v1/g1-activate' &&
        r.request().method() === 'POST',
    )
    await tap(p, 'Create account')
    const res = await activate
    assert.equal(res.status(), 201)
    assert((await res.json()).handle === handle)
  } else await tap(p, 'Sign in')
  const state = await (await rpc).json()
  assert.equal(state.supervisor, i === 2)
  if (i !== 2) assert.equal(state.alias, 'Smoke ' + role)
  else
    assert.deepEqual(
      state.people.map((x) => x.alias),
      ['Smoke A', 'Smoke B'],
    )
  await p
    .locator(i === 2 ? '[aria-label=Learner]' : '.hero,.quiz')
    .first()
    .waitFor()
  await fits(p)
  console.log(create ? 'Activated' : 'Signed in', role, device)
  return { p, state }
}
async function denied(p, packet, reason) {
  const result = await p.evaluate(
    async ({ origin, packet }) => {
      const entry = Object.keys(localStorage).find(
        (k) => k.startsWith('sb-') && k.endsWith('-auth-token'),
      )
      const session = JSON.parse(localStorage.getItem(entry))
      const r = await fetch(origin + '/rest/v1/rpc/g1', {
        method: 'POST',
        headers: {
          apikey: packet.key,
          authorization: 'Bearer ' + session.access_token,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ p: packet.body }),
      })
      return [r.status, (await r.json()).message]
    },
    {
      origin,
      packet: { body: packet, key: env.VITE_SUPABASE_PUBLISHABLE_KEY },
    },
  )
  assert(
    result[0] >= 400 && result[1] === reason,
    'Unexpected response to forbidden action',
  )
}
async function finish(p) {
  await tap(p, 'Finish session')
  const result = response(p, 'finish')
  await tap(p, 'Submit')
  const s = (await (await result).json()).sessions[0]
  await p.getByText('Review answers').waitFor()
  await fits(p)
  return s
}
async function answer(p, question, correct) {
  const text = question.options[question.correct]
  const options = p.locator('.option')
  const index = (await options.allTextContents()).findIndex(
    (x) => x.slice(1).trim() === text,
  )
  assert(index >= 0)
  const saved = response(p, 'save')
  await options.nth(correct ? index : (index + 1) % 4).tap()
  assert.equal((await saved).status(), 200)
}
try {
  const create = (role) => !env.G1_EXISTING?.split(',').includes(role)
  const { p: a, state: as } = await open(0, 'iPhone 13', create('A'))
  if (as.sessions.length && !as.sessions[0].ended) await finish(a)
  const { p: b, state: bs } = await open(1, 'Pixel 5', create('B'))
  if (bs.sessions.length && !bs.sessions[0].ended) await finish(b)
  assert(as.student !== bs.student)
  await denied(a, { action: 'load', student: bs.student }, 'Access denied')
  await denied(b, { action: 'load', student: as.student }, 'Access denied')
  console.log('Both cross-learner reads denied')
  await tap(a, 'Practice')
  await a.getByLabel('Concept').selectOption('full-stop')
  await a.locator('input[type=number]').first().fill('2')
  const start = response(a, 'start')
  await tap(a, 'Start 2 questions')
  const active = (await (await start).json()).sessions[0]
  if (!as.bookmarks.includes(active.ids[0])) await tap(a, 'Bookmark')
  await a.waitForSelector('[aria-label=Bookmark][aria-pressed=true]')
  await answer(a, lookup[active.ids[0]], false)
  await a.waitForSelector('.feedback')
  await a.reload()
  await a.waitForSelector('.feedback')
  await fits(a)
  const { p: second, state: restored } = await open(0, 'Pixel 5')
  assert.equal(restored.sessions[0].id, active.id)
  assert(restored.bookmarks.includes(active.ids[0]))
  await second.waitForSelector('.feedback')
  await tap(second, 'Next')
  await second.getByText('Question 2 of 2').waitFor()
  await answer(second, lookup[active.ids[1]], false)
  await second.waitForSelector('.feedback')
  assert.equal((await finish(second)).score.total, 0)
  console.log(
    'Reload and cross-device answer, bookmark and session recovery passed',
  )
  await tap(second, 'Overview')
  await second.locator('.card').filter({ hasText: 'Mock exam' }).tap()
  const mockStart = response(second, 'start')
  await tap(second, 'Start mock exam')
  const exam = (await (await mockStart).json()).sessions[0]
  assert.equal(exam.ids.length, 40)
  for (let i = 0; i < 40; i++) {
    await second
      .getByText('Question ' + (i + 1) + ' of 40', { exact: true })
      .waitFor()
    await answer(second, lookup[exam.ids[i]], i !== 0 && i !== 20)
    assert.equal(await second.locator('.feedback').count(), 0)
    if (i < 39) await tap(second, 'Next')
    if ((i + 1) % 10 === 0) console.log('Mock answers saved', i + 1)
  }
  const result = await finish(second)
  assert.deepEqual(result.score, {
    passed: true,
    total: 38,
    signs: 19,
    rules: 19,
    missing: 0,
  })
  await tap(second, 'Sign out')
  await second.getByText('Welcome back').waitFor()
  assert.equal(await second.locator('h3').count(), 0)
  const fresh = await open(0)
  assert.equal(fresh.state.sessions[0].id, result.id)
  assert.equal(fresh.state.sessions[0].score.total, 38)
  await tap(b, 'Practice')
  await tap(b, 'Timed test')
  await b.locator('input[type=number]').first().fill('1')
  await b.getByLabel('Training clock').selectOption('Each')
  await b.getByLabel('Seconds per question').fill('4')
  await tap(b, 'Start 1 question')
  await b.getByText(/Time expired/).waitFor()
  await b.getByText(/1 unanswered/).waitFor()
  const { p: sup } = await open(2, 'iPhone 13', create('SUP'))
  await denied(sup, { action: 'start', mode: 'Mock' }, 'Read only')
  await sup.getByText('Exam readiness').waitFor()
  assert.equal(await sup.locator('.topic').count(), 9)
  assert.equal(await sup.getByText(/concepts mastered/).count(), 9)
  await sup
    .locator('.recurring summary')
    .filter({ hasText: 'Stop signs' })
    .tap()
  await sup
    .locator('.recurring')
    .getByText(/Selected ·/)
    .first()
    .waitFor()
  await sup
    .locator('.exams')
    .getByText('Signs 19/20 · Rules 19/20')
    .first()
    .waitFor()
  await fits(sup)
  await sup.locator('.exams .entry').first().tap()
  await sup.getByText(/2 incorrect/).waitFor()
  assert.equal(await sup.locator('h3').count(), 40)
  const switchB = response(sup, 'load')
  await sup.getByLabel('Learner').selectOption(bs.student)
  const other = await (await switchB).json()
  assert.equal(other.student, bs.student)
  assert(other.sessions.every((s) => s.learner === bs.student))
  assert.equal(other.sessions[0].ended, other.sessions[0].deadline)
  assert.equal(other.sessions[0].score.missing, 1)
  await sup.getByText('No completed mock exams yet.').waitFor()
  await sup.getByText('No concepts missed twice yet.').waitFor()
  await sup.locator('.entry').first().tap()
  await sup.getByText(/Time expired/).waitFor()
  await tap(sup, 'History')
  await fits(sup)
  await tap(sup, 'Sign out')
  await sup.getByText('Welcome back').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Mock, sign-out, timed expiry, admin read-only review, learner switching and mobile layout passed',
  )
} finally {
  await browser.close()
}
