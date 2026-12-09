// Photographs the Map fixture (visual/fixture.tsx, built into visual/out/) at the widths a container is drawn at,
// 380, 280 and 200 px, light and dark: eight sub-spaces with no links (the get-started panel above the cards, no
// legend) and the test fixture's linked tree (the legend, a card's line only where something is going on). Writes
// PNGs to visual/shots/ and fails when a page is wider than its window or the page threw.
//
//   node visual/shoot.mjs        (after `bunx vite build --config visual/vite.config.ts`; see .github/workflows/visual.yml)
//
// The built page is served from this process on a port the system picks, on 127.0.0.1 only: Chromium will not run a
// module script from a file:// address.

import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, 'out')
const shots = join(here, 'shots')
mkdirSync(shots, { recursive: true })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = createServer((request, response) => {
  const path = normalize(join(out, decodeURIComponent(new URL(request.url, 'http://x').pathname)))
  const file = path.endsWith(sep) ? join(path, 'index.html') : path
  if (!file.startsWith(out) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(response)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const origin = `http://127.0.0.1:${server.address().port}/`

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
  server.close()
}
if (wrong.length) {
  console.error(`Not right:\n${wrong.join('\n')}`)
  process.exit(1)
}
