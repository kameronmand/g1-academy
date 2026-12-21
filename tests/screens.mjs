import { chromium } from 'playwright'
import { preview } from 'vite'
const srv = await preview({
  base: './',
  preview: { host: '127.0.0.1', port: 4181 },
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
for (const width of [1360, 390, 800, 1024]) {
  const p = await browser.newPage({ viewport: { width, height: 930 } })
  p.on('pageerror', (e) => console.error(e))
  await p.goto(srv.resolvedUrls.local[0])
  await p.waitForSelector('.hero')
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({
    path: 'test-results/home' + width + '.png',
    fullPage: true,
  })
}
await browser.close()
srv.httpServer.close()
