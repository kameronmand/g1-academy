// Exercise the deployed guest app without intercepting requests or using credentials.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const url = 'https://g1-academy-demo.kameron-m.chatgpt.site/'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
const errors = []
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
try {
  for (const width of [390, 1280]) {
    const p = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width < 500,
    })
    p.setDefaultTimeout(18000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (new URL(r.url()).hostname.endsWith('.supabase.co'))
        errors.push('Unexpected account request')
    })
    p.on('response', (r) => {
      if (r.status() >= 400 && r.url().startsWith(url))
        errors.push([r.status(), r.url()])
    })
    assert.equal((await p.goto(url)).status(), 200)
    await p.waitForSelector('.hero')
    await p.waitForFunction(() => !!navigator.serviceWorker?.controller)
    assert.equal((await p.reload()).status(), 200)
    await p.waitForSelector('.hero')
    assert.equal(await p.getByText('Sign in', { exact: true }).count(), 0)
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    console.log(
      'Guest page loaded',
      width,
      await p
        .locator('script[src*="/assets/index-"]')
        .first()
        .getAttribute('src'),
    )
    if (width < 500) {
      await click(p, 'Start quick practice')
      await p.locator('.option').first().click()
      await p.waitForSelector('.feedback')
      await click(p, 'Bookmark')
      await p.reload()
      await p.waitForSelector('.feedback')
      await p.waitForSelector('[aria-label=Bookmark][aria-pressed=true]')
      for (let i = 1; i < 5; i++) {
        await click(p, 'Next')
        await p.locator('.option').first().click()
        await p.waitForSelector('.feedback')
      }
      await click(p, 'Finish session')
      await click(p, 'Submit')
      await p.getByText(/0 unanswered/).waitFor()
      assert.equal(await p.locator('h3').count(), 5)
      console.log('Quick practice, bookmark, recovery and report passed')
    } else {
      await click(p, 'Switch colour theme')
      await p.locator('.card').filter({ hasText: 'Mock exam' }).click()
      await click(p, 'Start mock exam')
      await p.getByText('Question 1 of 40').waitFor()
      await p.locator('.option').first().click()
      assert.equal(await p.locator('.feedback').count(), 0)
      await click(p, 'Finish session')
      await click(p, 'Submit')
      await p.getByText(/39 unanswered/).waitFor()
      assert.equal(await p.locator('h3').count(), 40)
      await p.waitForFunction(() =>
        Array.from(document.images).every(
          (img) => img.complete && img.naturalWidth > 0,
        ),
      )
      console.log(
        'Mock exam, delayed feedback, unanswered items and rendered images passed',
      )
    }
    await p.locator('nav').getByRole('button', { name: 'Progress' }).click()
    await p.getByText('Topic coverage').waitFor()
    const meters = await p
      .locator('.topic progress')
      .evaluateAll((nodes) => nodes.map((n) => n.value))
    assert.equal(meters.length, 9)
    assert.equal(
      meters.reduce((sum, n) => sum + n, 0),
      width < 500 ? 5 : 1,
    )
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await click(p, 'Practise unseen · Road signs')
    assert.equal(await p.getByLabel('Category').inputValue(), 'Road signs')
    assert.equal(await p.getByLabel('Question pool').inputValue(), 'Unseen')
    console.log('Topic totals and unseen practice passed', width)
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
