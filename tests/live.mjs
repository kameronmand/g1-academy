// Use three dedicated synthetic Auth accounts only. No interception and no privileged key.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { loadEnv } from 'vite'
const env = loadEnv('production', process.cwd(), '')
const url = new URL(env.VITE_SUPABASE_URL)
assert(url.protocol === 'https:' && url.hostname.endsWith('.supabase.co'))
const accounts = ['A', 'B', 'SUP'].map((role) => {
  const email = env['G1_' + role + '_EMAIL'],
    password = env['G1_' + role + '_PASSWORD']
  assert(
    email && password && /^g1-smoke-[a-z0-9-]+@example\.invalid$/i.test(email),
    'Provide dedicated synthetic accounts in .env.local',
  )
  return { email, password }
})
assert.equal(new Set(accounts.map((a) => a.email)).size, 3)
const browser = await chromium.launch({
  executablePath: env.CHROMIUM || '/usr/bin/chromium',
})
const server = await preview({ base: './', preview: { host: '127.0.0.1' } })
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
async function login(i) {
  const p = await browser.newPage({
    viewport: { width: i === 2 ? 1024 : 390, height: 850 },
  })
  p.setDefaultTimeout(15000)
  await p.goto(server.resolvedUrls.local[0])
  await click(p, 'Sign in')
  await p.locator('[name=email]').fill(accounts[i].email)
  await p.locator('[name=password]').fill(accounts[i].password)
  const rpc = p.waitForResponse(
    (r) => r.url() === url.origin + '/rest/v1/rpc/g1',
  )
  await p.locator('dialog .primary').click()
  const state = await (await rpc).json()
  assert.equal(state.supervisor, i === 2)
  if (i !== 2) assert.equal(state.alias, 'Smoke ' + ['A', 'B'][i])
  return { p, state }
}
try {
  const { p: a, state } = await login(0)
  assert(
    !state.sessions.some((s) => !s.ended),
    'Finish the synthetic open session before testing',
  )
  await click(a, 'Practice')
  await click(a, 'Timed test')
  await a.locator('input[type=number]').first().fill('2')
  await click(a, 'Start 2 questions')
  await a.locator('.option').first().click()
  await a.waitForSelector('.selected.option')
  await a.reload()
  await a.waitForSelector('.selected.option')
  assert.equal(await a.locator('.feedback').count(), 0)
  await click(a, 'Finish session')
  const result = a.waitForResponse(
    (r) =>
      r.url().endsWith('/rpc/g1') &&
      r.request().postDataJSON().p.action === 'finish',
  )
  await click(a, 'Submit')
  const report = (await (await result).json()).sessions[0]
  assert.equal(report.score.missing, 1)
  const second = await login(0)
  assert.equal(second.state.sessions[0].id, report.id)
  const b = await login(1)
  assert(!b.state.sessions.some((s) => s.id === report.id))
  const sup = await login(2)
  if (sup.state.student !== state.student) {
    const loaded = sup.p.waitForResponse((r) => r.url().endsWith('/rpc/g1'))
    await sup.p.getByLabel('Learner').selectOption(state.student)
    await loaded
  }
  await sup.p.locator('.entry').first().click()
  await sup.p.getByText(/1 unanswered/).waitFor()
  // Exercise the real server clock. No simulated time or direct database updates.
  await click(b.p, 'Practice')
  await click(b.p, 'Timed test')
  await b.p.locator('input[type=number]').first().fill('1')
  await b.p.getByLabel('Training clock').selectOption('Each')
  await b.p.getByLabel('Seconds per question').fill('4')
  const start = b.p.waitForResponse(
    (r) =>
      r.url().endsWith('/rpc/g1') &&
      r.request().postDataJSON().p.action === 'start',
  )
  await click(b.p, 'Start 1 question')
  const timed = (await (await start).json()).sessions[0]
  assert.equal(timed.deadline - timed.started, 4000)
  await b.p.getByText(/Time expired/).waitFor()
  await b.p.getByText(/1 unanswered/).waitFor()
  const reload = sup.p.waitForResponse(
    (r) =>
      r.url().endsWith('/rpc/g1') &&
      r.request().postDataJSON().p.student === b.state.student,
  )
  await sup.p.getByLabel('Learner').selectOption(b.state.student)
  const expired = (await (await reload).json()).sessions[0]
  assert.equal(expired.id, timed.id)
  assert.equal(expired.ended, timed.deadline)
  assert.equal(expired.score.missing, 1)
  assert.equal(expired.score.total, 0)
  console.log('Live automatic expiry and supervisor confirmation passed.')
  console.log(
    'Live authentication, save, recovery, second device, learner isolation and supervisor report passed.',
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
