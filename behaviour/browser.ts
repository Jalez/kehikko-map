import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, normalize, sep } from 'node:path'

import { MESSAGE, PROTOCOL } from 'kehikot-module-protocol'
import { buildModule } from 'kehikot-module-protocol/build'
import { fillPage } from 'kehikot-module-protocol/serve'
import { fakeHold, until } from 'kehikot-module-protocol/testing'
import type { ScenarioAbout } from 'kehikot-module-protocol/testing/gherkin'
import { chromium, type Browser, type Frame, type Page } from 'playwright'

import { MANIFEST } from '../doors.ts'
import { MapWorld } from './world.ts'

/**
 * The browser world (`@world:browser`): the real Map page, built as a release builds it (`buildModule`, the module's
 * own `vite.config.ts`) and served with the protocol's `fillPage`, framed by a page that greets it and answers it as
 * Kehikot does, with the protocol's stand-in Kehikot (`fakeKehikot`) behind every answer. Chromium (Playwright) drives
 * it, ALWAYS headless: a scenario presses keys and reads focus, sizes and what is shown, as the person would.
 *
 * Nothing listens on a port: both pages are answered by Playwright itself (`context.route`) under made-up addresses,
 * the module at `MODULE` and the frame at `FRAME`, each on its own origin as in the app.
 *
 * It needs a Chromium Playwright can launch, so it is played only where one is installed and `MAP_BROWSER=1` says so
 * (`.github/workflows/browser.yml`, or `bun run test:browser`). Everywhere else its scenarios are skipped by name,
 * saying where they are played (`gated`).
 */

const ROOT = join(import.meta.dir, '..')
const MODULE = 'http://map.invalid'
const FRAME = 'http://kehikot.invalid'
/** Under `node_modules`: never committed, and nothing else reads it. */
const OUT = 'node_modules/.cache/map-browser-page'
const DIST = join(ROOT, OUT)
/** The window Chromium draws in: room for the largest container a scenario asks for. */
export const WINDOW = { width: 1200, height: 800 }
/** A container's size when a scenario does not say: big enough for full nodes. */
const CONTAINER = { width: 900, height: 600 }

/** Whether this run plays the browser world. */
export const PLAYS_BROWSER = process.env.MAP_BROWSER === '1'
/** How long a browser scenario may take: the first one builds the page and starts Chromium. */
const BROWSER_TIMEOUT = 120_000

let page: Promise<string> | null = null
/** The page as `/app` serves it, built once per run. Allowed to be framed by `FRAME` only. */
function builtPage(): Promise<string> {
  page ??= buildModule({ dir: ROOT, page: { title: 'Map' }, outDir: OUT, logLevel: 'warn', log: () => {} }).then(() =>
    fillPage(readFileSync(join(DIST, 'index.html'), 'utf8'), { origins: [FRAME] }),
  )
  return page
}

let launched: Promise<Browser> | null = null
/** One headless Chromium per run. Never headed: no window ever opens on the person's screen. */
function browser(): Promise<Browser> {
  launched ??= chromium.launch({ headless: true })
  return launched
}

/** Close the browser, once every scenario has played. */
export async function closeBrowser(): Promise<void> {
  if (launched) await (await launched).close()
  launched = null
}

/**
 * The runner's `test`, gated for the browser world: played when `PLAYS_BROWSER`, with room for the build; otherwise
 * skipped under a name that says so, and said once as a notice on GitHub's run so a skip is never silent.
 */
export function gated(test: {
  (name: string, run: () => Promise<void> | void, timeout?: number): void
  skip(name: string, run: () => Promise<void> | void): void
}) {
  let told = false
  return (name: string, run: () => Promise<void> | void, timeout?: number, about?: ScenarioAbout) => {
    if (about?.world !== 'browser') return test(name, run, timeout)
    if (PLAYS_BROWSER) return test(name, run, BROWSER_TIMEOUT)
    if (!told) {
      told = true
      const why = 'The @world:browser scenarios need Chromium: they are played by the browser workflow (MAP_BROWSER=1), not here.'
      console.log(process.env.GITHUB_ACTIONS ? `::notice title=Browser scenarios skipped::${why}` : why)
    }
    return test.skip(`${name} (browser world: played by .github/workflows/browser.yml)`, run)
  }
}

/** What has focus in the Map, in the words a step uses: `node Build`, `line Build waits for Design. …`, `tile Open`. */
function focusedIn(): string | null {
  if (!document.hasFocus()) return null
  const at = document.activeElement as HTMLElement | null
  if (!at || at === document.body) return null
  if (at.hasAttribute('data-map-open-menu')) return `node ${at.querySelector('[data-map-name]')?.textContent ?? ''}`
  if (at.hasAttribute('data-map-edge')) return `line ${at.getAttribute('aria-label') ?? ''}`
  if (at.hasAttribute('data-map-tile')) return `tile ${at.textContent?.trim() ?? ''}`
  return `${at.tagName.toLowerCase()} ${at.getAttribute('aria-label') ?? at.textContent?.trim() ?? ''}`
}

export class BrowserWorld extends MapWorld {
  drawsHeader = true
  private tab: Page | null = null
  /** The container's size, as Kehikot draws it. */
  size = { ...CONTAINER }
  /** How many times the page asked Kehikot to show it large (`view.expand`). */
  expanded = 0
  /** What each Tab reached, in order, the last time the person tabbed through the Map. */
  tabbed: string[] = []
  /** The width of a node each time the whole Map was seen to fit, in order. */
  widths: number[] = []
  private readonly errors: string[] = []

  /** The page, framed and greeted, showing the Map of `path`. */
  override async lookAt(path: string[]): Promise<void> {
    this.followed = [...path]
    this.at = [...path]
    const html = await builtPage()
    const context = await (await browser()).newContext({ viewport: WINDOW, reducedMotion: 'reduce' })
    await context.route(`${MODULE}/**`, (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === '/app') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      const file = normalize(join(DIST, decodeURIComponent(path)))
      if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404 })
      return route.fulfill({ path: file })
    })
    await context.route(`${FRAME}/**`, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: this.framePage() }))
    const tab = await context.newPage()
    this.tab = tab
    tab.on('pageerror', (error) => this.errors.push(`the page threw: ${error.message}`))
    await tab.exposeFunction('kehikotAsk', (method: string, params: Record<string, unknown>) => this.ask(method, params))
    await tab.goto(`${FRAME}/`)
    await this.frame().waitForSelector('[data-map-canvas] [data-map-node], [data-map-button], [data-map-next-step]')
    this.mark = this.host.asked.length
  }

  /** The Map's own document, inside the frame. */
  frame(): Frame {
    const found = this.tab?.frames().find((one) => one.url().startsWith(MODULE))
    if (!found) throw new Error('the Map is not on the page: a step looks at it before "the person is looking at the Map of …"')
    return found
  }

  /** The tab Chromium draws the frame in. */
  page(): Page {
    if (!this.tab) throw new Error('the Map is not on the page yet')
    return this.tab
  }

  /** The person presses a key, where focus is: a press of theirs, as Kehikot tells a page's edit from one. */
  async key(key: string): Promise<void> {
    this.host.pressed = true
    await this.page().keyboard.press(key)
  }

  /** What has focus in the Map, or null when it is outside it. */
  focused(): Promise<string | null> {
    return this.frame().evaluate(focusedIn)
  }

  /** Until what has focus is `want`, or fail saying what had it. */
  async focusIs(want: string): Promise<void> {
    let last: string | null = null
    await until(async () => (last = await this.focused()) === want, { within: 3000, what: `focus on ${want}` }).catch(() => {
      throw new Error(`focus is not on ${want}; it is on ${last ?? 'nothing in the Map'}`)
    })
  }

  /** Kehikot draws the container at another size; the Map refits once it has seen it. */
  async resize(width: number, height: number): Promise<void> {
    this.size = { width, height }
    if (!this.tab) return
    await this.tab.evaluate(([w, h]) => (window as unknown as { kehikotSize(w: number, h: number): void }).kehikotSize(w!, h!), [width, height])
    await this.frame().waitForFunction(([w, h]) => window.innerWidth === w && window.innerHeight === h, [width, height])
    /* The Map measures its area (a ResizeObserver), then fits and draws again: a few frames, until it stands still. */
    const drawn = () => this.frame().evaluate(() => new Promise<string>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(document.querySelector('[data-map-page]')?.innerHTML ?? '')))))
    let before = await drawn()
    await until(async () => before === (before = await drawn()), { within: 5000, what: 'the Map to stand still at its new size' })
  }

  /** What the frame answers the page: what Kehikot holds a module to, then the stand-in's answer. */
  private async ask(method: string, params: Record<string, unknown>): Promise<{ ok: true; data: unknown } | { ok: false; reason: string; error: string }> {
    if (method === 'state.set') return { ok: true, data: null }
    if (method === 'view.expand') {
      const held = fakeHold(method, MANIFEST.declares?.uses ?? [])
      if (held) return { ok: false, reason: 'not-granted', error: held }
      this.expanded += 1
      await this.resize(WINDOW.width, WINDOW.height)
      return { ok: true, data: { outcome: 'expanded', why: '' } }
    }
    try {
      return { ok: true, data: await this.host.request(method, params) }
    } catch (error) {
      const refusal = (error as { refusal?: { reason: string; error: string } }).refusal
      return { ok: false, reason: refusal?.reason ?? 'failed', error: refusal?.error ?? String(error) }
    }
  }

  /** The context Kehikot sends the page: the project, and the space the canvas stands in. */
  private context(): Record<string, unknown> {
    const path = this.followed
    const space = path.length ? { id: path.at(-1), path: path.map((id, index) => ({ id, name: this.host.node(path.slice(0, index + 1))?.name ?? id })), picked: [] } : null
    const at = new Date(Date.parse('2026-12-10T08:00:00.000Z') + this.host.stamp * 1000).toISOString()
    return { epic: null, project: 'Shop', projectPath: this.dir, projectId: 'shop-0001', theme: 'light', parts: [], selection: [], content: [{ source: 'spaces', epic: null, at }], space }
  }

  async sendToMap(message: Record<string, unknown>) {
    await this.page().evaluate(({ message, origin }) => {
      document.querySelector('iframe')!.contentWindow!.postMessage(message, origin)
    }, { message: { ...message, protocol: PROTOCOL }, origin: MODULE })
  }

  async refreshMap(theme = 'light') {
    await this.sendToMap({ type: MESSAGE.CONTEXT, ...this.context(), theme })
  }

  /** The frame's page: one container holding the Map, greeting it on load and answering what it asks. */
  private framePage(): string {
    const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')
    return `<!doctype html>
<html><head><meta charset="utf-8"><title>Kehikot</title>
<style>html, body { margin: 0 } iframe { display: block; border: 0 }</style></head>
<body>
<iframe id="frame" title="Map" sandbox="allow-scripts allow-forms allow-same-origin" src="${MODULE}/app" style="width: ${this.size.width}px; height: ${this.size.height}px"></iframe>
<script>
  const frame = document.getElementById('frame');
  const send = (message) => frame.contentWindow.postMessage(message, ${json(MODULE)});
  window.kehikotSize = (width, height) => { frame.style.width = width + 'px'; frame.style.height = height + 'px'; };
  frame.addEventListener('load', () => send({ type: ${json(MESSAGE.HELLO)}, protocol: ${json(PROTOCOL)}, session: 'browser-world', context: ${json(this.context())}, state: null, header: ${this.drawsHeader} }));
  addEventListener('message', async (event) => {
    if (event.source !== frame.contentWindow) return;
    const asked = event.data;
    if (!asked || asked.type !== ${json(MESSAGE.REQUEST)}) return;
    const said = await window.kehikotAsk(asked.method, asked.params || {});
    send(said.ok ? { type: ${json(MESSAGE.RESPONSE)}, id: asked.id, ok: true, data: said.data } : { type: ${json(MESSAGE.RESPONSE)}, id: asked.id, ok: false, reason: said.reason, error: said.error });
  });
</script>
</body></html>`
  }

  problems(): string[] {
    return [...this.errors]
  }

  override async end(): Promise<void> {
    await this.tab?.context().close()
    await super.end()
  }
}
