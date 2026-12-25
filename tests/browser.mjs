// Production build. Intercept only the Supabase transport, using the real migration in Postgres WASM.
// This is not a live GoTrue or PostgREST test.
import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { chooseTargeted } from '../supabase/functions/_shared/targeted.ts'
import { database } from './db.mjs'
const server = await preview({
  base: './',
  build: { outDir: 'test-results/app' },
  preview: { host: '127.0.0.1', port: 4190 },
})
const db = await database()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
const errors = []
const url = server.resolvedUrls.local[0]
const uid = (i) => '20000000-0000-4000-8000-00000000000' + i
let failNext = false
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
async function open(width = 390, fixture = true) {
  const p = await browser.newPage({ viewport: { width, height: 844 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7000)
  if (fixture)
    await p.route('https://fixture.supabase.co/**', async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname
      const ok = (json) => route.fulfill({ json })
      if (path === '/auth/v1/token') {
        const i = Number(req.postDataJSON().email[0])
        const user = {
          id: uid(i),
          aud: 'authenticated',
          role: 'authenticated',
          app_metadata: {},
          user_metadata: {},
        }
        return ok({
          access_token: 'fixture-' + i,
          refresh_token: 'fixture',
          expires_in: 3600,
          token_type: 'bearer',
          user,
        })
      }
      if (path === '/auth/v1/logout') return ok({})
      if (path === '/functions/v1/g1-targeted') {
        const i = Number(req.headers().authorization.at(-1))
        const packet = req.postDataJSON()
        try {
          const result = await db.transaction(async (tx) => {
            await tx.exec('set local role service_role')
            const context = (
              await tx.query(
                'select public.g1_targeted_context($1,$2) as result',
                [uid(i), packet],
              )
            ).rows[0].result
            const { proposal, why } = chooseTargeted(uid(i), packet.id, context)
            return (
              await tx.query(
                'select public.g1_targeted_commit($1,$2,$3,$4,$5) as result',
                [uid(i), packet, context.token, proposal, why],
              )
            ).rows[0].result
          })
          return ok(result)
        } catch (e) {
          errors.push(e.message)
          return route.fulfill({
            status: 400,
            json: { error: 'Selector failed' },
          })
        }
      }
      if (path === '/rest/v1/rpc/g1' || path === '/rest/v1/rpc/g1_readiness') {
        const i = Number(req.headers().authorization.at(-1))
        const { p: packet } = req.postDataJSON()
        if (failNext && packet.action === 'save') {
          failNext = false
          return route.fulfill({
            status: 400,
            json: { message: 'Test failure' },
          })
        }
        try {
          const r = await db.transaction(async (tx) => {
            await tx.exec(
              "set local role authenticated; set local request.jwt.claim.sub='" +
                uid(i) +
                "'",
            )
            const rpc = path.endsWith('_readiness') ? 'g1_readiness' : 'g1'
            return (
              await tx.query('select public.' + rpc + '($1) as state', [packet])
            ).rows[0].state
          })
          return ok(r)
        } catch (e) {
          errors.push(e.message)
          return route.fulfill({ status: 400, json: { message: e.message } })
        }
      }
      errors.push(path)
      await route.abort()
    })
  await p.goto(url)
  await p.waitForSelector('.hero')
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  )
  return p
}
async function login(p, i) {
  await click(p, 'Sign in')
  await p.locator('input[name=email]').fill(i + '@example.invalid')
  await p.locator('input[name=password]').fill('fixture')
  await p.locator('dialog .primary').click()
  await p.waitForSelector('dialog', { state: 'hidden' })
  await p
    .getByText(i === 3 ? 'Supervisor' : 'Fixture ' + i + ' ·', { exact: false })
    .first()
    .waitFor()
}
try {
  for (const i of [1, 2, 3])
    await db.exec(
      "insert into auth.users values ('" +
        uid(i) +
        "'); insert into academy.members(id,alias,supervisor) values ('" +
        uid(i) +
        "','Fixture " +
        i +
        "'," +
        (i === 3) +
        ');',
    )
  const p = await open(390, false)
  await click(p, 'Start quick practice')
  await p.locator('.option').first().click()
  await p.waitForSelector('.feedback')
  await p.reload()
  await p.waitForSelector('.feedback')
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await p.context().setOffline(true)
  await p.reload()
  await p.waitForSelector('.feedback')
  await p.context().setOffline(false)
  await click(p, 'Finish session')
  await click(p, 'Submit')
  await p.locator('nav').getByRole('button', { name: 'Progress' }).click()
  await p.getByText('Topic coverage').waitFor()
  assert.equal(await p.locator('.topic progress').count(), 9)
  await click(p, 'Practise unseen · Road signs')
  assert.equal(await p.getByLabel('Category').inputValue(), 'Road signs')
  assert.equal(await p.getByLabel('Question pool').inputValue(), 'Unseen')
  await click(p, 'Start 10 questions')
  await p.getByText('Question 1 of 10').waitFor()
  console.log('Topic coverage and filtered practice passed')
  console.log('Guest recovery and offline shell passed')
  const a = await open(1280)
  await login(a, 1)
  await click(a, 'Practice')
  await click(a, 'Timed test')
  await a.locator('input[type=number]').first().fill('2')
  await click(a, 'Start 2 questions')
  await a.waitForSelector('.timer')
  failNext = true
  await a.locator('.option').first().click()
  await click(a, 'Retry')
  await a.waitForSelector('.option.selected')
  assert.equal(await a.locator('.feedback').count(), 0)
  await click(a, 'Flag for review')
  await a.waitForSelector('[aria-label="Flag for review"][aria-pressed=true]')
  await click(a, 'Next')
  await a.getByText('Question 2 of 2').waitFor()
  const before = (await db.query('select deadline from academy.sessions'))
    .rows[0].deadline
  await a.reload()
  await a.getByText('Question 2 of 2').waitFor()
  assert.equal(
    (await db.query('select deadline from academy.sessions')).rows[0].deadline,
    before,
  )
  await db.exec(
    'update academy.sessions set deadline=(extract(epoch from now())*1000)::bigint-1',
  )
  await a.reload()
  await a.getByText(/Time expired/).waitFor()
  await a.getByText(/1 unanswered/).waitFor()
  const mobile = await open()
  await login(mobile, 1)
  await click(mobile, 'Practice')
  await mobile.getByLabel('Learning policy').selectOption('targeted')
  await click(mobile, 'Start 10 questions')
  await mobile.getByText('Question 1 of 10').waitFor()
  await mobile.locator('.option').first().click()
  await mobile.waitForSelector('.feedback')
  await click(mobile, 'Next')
  await mobile.getByText('Question 2 of 10').waitFor()
  await mobile.reload()
  await mobile.getByText('Question 2 of 10').waitFor()
  await click(mobile, 'Finish session')
  await click(mobile, 'Submit')
  await mobile.close()
  const b = await open()
  await login(b, 2)
  await click(b, 'Progress')
  await b.getByText(/No sessions/).waitFor()
  const sup = await open(1024)
  await login(sup, 3)
  await sup.locator('.entry').filter({ hasText: 'Timed' }).first().click()
  await sup.getByText(/Time expired/).waitFor()
  assert.equal(await sup.locator('h3').count(), 2)
  await click(sup, 'History')
  const download = sup.waitForEvent('download')
  await click(sup, 'CSV')
  assert((await download).suggestedFilename().endsWith('.csv'))
  await sup.getByLabel('Learner').selectOption(uid(2))
  await sup.getByText(/No sessions/).waitFor()
  console.log(
    'SQL-backed learner save, retry, timer, recovery, expiry, isolation, supervisor and export passed',
  )
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(errors, e.message)
  for (const c of browser.contexts())
    for (const p of c.pages())
      console.error((await p.locator('body').innerText()).slice(0, 550))
  process.exitCode = 1
} finally {
  await browser.close()
  server.httpServer.close()
  await db.close()
}
