import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
for (const width of [192, 512]) {
  const page = await b.newPage({ viewport: { width, height: width } })
  await page.setContent(
    '<style>body{margin:0}</style>' + readFileSync('public/icon.svg'),
  )
  await page.screenshot({
    path: 'public/icon-' + width + '.png',
    omitBackground: true,
  })
}
await b.close()
