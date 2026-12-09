// Photographs the Map fixture (visual/fixture.tsx, built into visual/out/) at the widths a container is drawn at,
// 380, 280 and 200 px, light and dark: eight sub-spaces with no links (the get-started panel above the cards, no
// legend) and the test fixture's linked tree (the legend, a card's line only where something is going on). Writes
// PNGs to visual/shots/ and fails when a page is wider than its window or the page threw.
//
//   node visual/shoot.mjs        (after `bunx vite build --config visual/vite.config.ts`; see .github/workflows/visual.yml)
//
// The built page is answered from visual/out/ by Playwright itself (`context.route`) under a made-up address: no
// server is started and no port is taken, and Chromium runs the module script it would refuse from a file:// address.
// Playwright makes visual/shots/ when it writes the first picture.

import { existsSync, statSync } from 'node:fs'
import { dirname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, 'out')
const shots = join(here, 'shots')
const origin = 'http://fixture.invalid/'

/** A request for the made-up address, answered from the build; anything outside it is refused. */
async function answer(route) {
  const path = normalize(join(out, decodeURIComponent(new URL(route.request().url()).pathname)))
  const file = path.endsWith(sep) ? join(path, 'index.html') : path
  if (!file.startsWith(out + sep) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404 })
  return route.fulfill({ path: file })
}

const WIDTHS = [380, 280, 200]
const THEMES = ['light', 'dark']
const CASES = [
  { name: 'unlinked', query: 'case=unlinked', wait: '[data-map-get-started]' },
  { name: 'unlinked-agent', query: 'case=unlinked&agent=1', wait: '[data-map-get-started]' },
  { name: 'linked', query: 'case=linked', wait: '[data-map-legend]' },
]

const browser = await chromium.launch()
const wrong = []
try {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      for (const shot of CASES) {
        const context = await browser.newContext({ viewport: { width, height: 640 }, deviceScaleFactor: 2, colorScheme: theme })
        await context.route(`${origin}**`, answer)
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', (error) => errors.push(String(error)))
        await page.goto(`${origin}?${shot.query}&theme=${theme}`)
        await page.waitForSelector(shot.wait)
        if (errors.length) wrong.push(`${shot.name} ${width} ${theme}: ${errors.join('; ')}`)
        const wide = await page.evaluate(() => document.documentElement.scrollWidth)
        if (wide > width) wrong.push(`${shot.name} at ${width}px ${theme}: ${wide}px wide`)
        const file = join(shots, `map-${shot.name}-${width}-${theme}.png`)
        await page.screenshot({ path: file, fullPage: true })
        console.log(file)
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
}
if (wrong.length) {
  console.error(`Not right:\n${wrong.join('\n')}`)
  process.exit(1)
}
