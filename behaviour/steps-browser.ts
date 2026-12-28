import { MESSAGE } from 'kehikot-module-protocol'
import { until } from 'kehikot-module-protocol/testing'
import { defineSteps } from 'kehikot-module-protocol/testing/gherkin'

import { BrowserWorld } from './browser.ts'
import type { MapWorld } from './world.ts'

/**
 * What the person does with the real page in Chromium, and what they can tell from it: keys pressed, where focus is,
 * and what fits in the container. Played only in the browser world (`@world:browser`, `browser.ts`).
 */

const names = (list: string): string[] => list.split(',').map((one) => one.trim()).filter(Boolean)

/** The world a browser step needs; a step from a feature not tagged `@world:browser` says so. */
const inBrowser = (w: MapWorld): BrowserWorld => {
  if (!(w instanceof BrowserWorld)) throw new Error('this step is played in the browser world only: tag its feature @world:browser')
  return w
}

/** The most Tab presses a walk through the Map takes before it is said to never leave it. */
const MOST_TABS = 80

/** Where every node and line of the Map stands in its container, and whether anything in the page scrolls. */
interface Seen {
  nodes: { name: string; width: number; inside: boolean }[]
  lines: { said: string; inside: boolean }[]
  scrolls: boolean
  button: string | null
  view: string | null
}

function seen(): Seen {
  const box = document.querySelector('[data-map-box]')?.getBoundingClientRect()
  const inside = (rect: DOMRect) =>
    !!box && rect.left >= box.left - 0.5 && rect.top >= box.top - 0.5 && rect.right <= box.right + 0.5 && rect.bottom <= box.bottom + 0.5 && rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5
  const scroller = document.scrollingElement
  const scrolls =
    (!!scroller && (scroller.scrollWidth > scroller.clientWidth || scroller.scrollHeight > scroller.clientHeight)) ||
    [...document.querySelectorAll<HTMLElement>('[data-map-page] *')].some((one) => {
      const style = getComputedStyle(one)
      return /(auto|scroll)/.test(style.overflowX + style.overflowY) && (one.scrollWidth > one.clientWidth + 1 || one.scrollHeight > one.clientHeight + 1)
    })
  return {
    nodes: [...document.querySelectorAll<HTMLElement>('[data-map-canvas] [data-map-node]')].map((node) => {
      const rect = node.getBoundingClientRect()
      return { name: node.querySelector('[data-map-name]')?.textContent ?? '', width: rect.width, inside: inside(rect) }
    }),
    lines: [...document.querySelectorAll<HTMLElement>('[data-map-edge]')].map((mark) => ({ said: mark.getAttribute('aria-label') ?? '', inside: inside(mark.getBoundingClientRect()) })),
    scrolls,
    button: document.querySelector('[data-map-button]')?.getAttribute('aria-label') ?? null,
    view: document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform ?? null,
  }
}

export const browserSteps = defineSteps<MapWorld>((define) => {
  define('the host leaves the menus to Map', world => {
    inBrowser(world).drawsHeader = false
  })

  define('the person chooses Tree in the fallback menu', async world => {
    const frame = inBrowser(world).frame()
    await frame.locator('[data-header-fallback] button[aria-haspopup]').click()
    await frame.locator('[data-item="view"][data-option="tree"]').click()
  })

  define('the tree shows both Design and Build under Root', async world => {
    const box = inBrowser(world).frame().locator('[data-map-tree]')
    await box.locator('strong:text-is("Root")').waitFor()
    for (const name of ['Design', 'Build']) await box.getByText(name, { exact: true }).waitFor()
  })

  define('the person chooses Tree in the header', async world => {
    const w = inBrowser(world)
    await w.sendToMap({ type: MESSAGE.PRESS, id: 'tree-choice', item: 'view', value: 'tree' })
    await w.frame().locator('[data-map-tree]').waitFor()
  })

  define('the person folds Ship with the keyboard', async world => {
    const w = inBrowser(world)
    const toggle = w.frame().locator('[aria-expanded]').and(w.frame().getByRole('button', { name: 'Ship', exact: true }))
    await w.frame().getByText('Release', { exact: true }).waitFor()
    const before = w.host.asked.length
    await toggle.focus()
    await w.key('Space')
    await w.frame().getByText('Release', { exact: true }).waitFor({ state: 'hidden' })
    await w.key('Enter')
    await w.frame().getByText('Release', { exact: true }).waitFor()
    await w.key('Space')
    await w.frame().getByText('Release', { exact: true }).waitFor({ state: 'hidden' })
    if (w.host.asked.slice(before).some(call => /^(spaces\.(link|unlink|edit|move)|view\.goto|services\.call)$/.test(call.method))) {
      throw new Error('folding a branch changed the project')
    }
  })

  define('the Build branch stays open through changes of size and theme', async world => {
    const w = inBrowser(world)
    for (const theme of ['light', 'dark']) {
      await w.refreshMap(theme)
      await w.frame().locator('html.' + theme).waitFor()
      for (const [layout, width, height] of [['across', 1190, 290], ['down', 610, 760], ['outline', 290, 330]] as const) {
        await w.resize(width, height)
        const box = w.frame().locator('[data-map-tree]')
        const actual = await box.getAttribute('data-layout')
        if (actual !== layout) throw new Error(`wanted ${layout}, saw ${actual}`)
        if (!await box.locator('[aria-label="Ship"][aria-expanded=false]:focus').count()) throw new Error('Ship lost its focus or folded state')
        if (!await box.getByText('Working', { exact: true }).isVisible()) throw new Error('lost Returns status')
        if (layout !== 'outline' && await box.evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)) throw new Error('branches overflow')
        if (process.env.TREE_SHOTS) await w.page().locator('iframe').screenshot({ path: `${process.env.TREE_SHOTS}/${theme}-${layout}.png` })
      }
    }
  })

  define('the project grows many more branches', async world => {
    const w = inBrowser(world)
    for (let n = 1; n <= 24; n++) w.host.add([], 'Team ' + n)
    w.host.stamp++
    await w.refreshMap()
  })

  define('the tree scrolls to the new spaces', async world => {
    const w = inBrowser(world)
    const box = w.frame().locator('[data-map-tree]')
    await box.getByText('Team 24', { exact: true }).waitFor()
    for (const [width, height] of [[1150, 340], [560, 740], [290, 330]] as const) {
      await w.resize(width, height)
      if (await box.getAttribute('data-layout') !== 'outline') throw new Error('crowded branches should scroll')
    }
    await box.getByText('Team 24', { exact: true }).focus()
    if (!await box.evaluate(el => el.scrollTop > 0)) throw new Error('no vertical scroll')
    if (process.env.TREE_SHOTS) await w.page().locator('iframe').screenshot({ path: process.env.TREE_SHOTS + '/broad.png' })
  })

  define('the kehikko moves to Build', async world => {
    const w = inBrowser(world)
    w.followed = w.host.pathOf('Build')
    await w.refreshMap()
  })

  define('the tree starts at Build', async world => {
    const box = inBrowser(world).frame().locator('[data-map-tree]')
    await box.locator('strong:text-is("Build")').waitFor()
    if (await box.getByText('Ship', { exact: true }).count()) throw new Error('Ship is outside Build')
  })

  define('Not done keeps the path to Returns', async world => {
    const w = inBrowser(world)
    await w.sendToMap({ type: MESSAGE.PRESS, id: 'hide-done', item: 'show', value: 'not-done' })
    const box = w.frame().locator('[data-map-tree]')
    await box.getByText('Archive', { exact: true }).waitFor({ state: 'hidden' })
    if (!await box.getByText('API', { exact: true }).isVisible()) throw new Error('lost the parent of Orders')
  })

  define('the person opens Returns with the keyboard', async world => {
    const w = inBrowser(world)
    await w.frame().getByRole('button', { name: 'Open Returns', exact: true }).focus()
    await w.key('Enter')
    await until(() => w.host.went.length > 0, { within: 3000, what: 'open Returns' })
  })

  /* ------------------------------------------------------------ the container */

  define("the Map's container is {int} by {int} pixels", (w, width, height) => inBrowser(w).resize(Number(width), Number(height)))

  /* ------------------------------------------------------------ the keyboard */

  define('the person tabs through the Map', async (world) => {
    const w = inBrowser(world)
    w.tabbed = []
    await w.page().focus('body')
    for (let tab = 0; tab < MOST_TABS; tab++) {
      await w.key('Tab')
      const now = await w.focused()
      if (now === null && w.tabbed.length) return
      if (now !== null) w.tabbed.push(now)
    }
    throw new Error(`Tab never left the Map after ${MOST_TABS} presses: ${w.tabbed.join(' | ')}`)
  })
  define('Tab reaches the nodes {string}, in that order', (world, list) => {
    const w = inBrowser(world)
    const reached = w.tabbed.filter((one) => one.startsWith('node ')).map((one) => one.slice('node '.length))
    if (reached.join(', ') !== names(String(list)).join(', ')) throw new Error(`Tab reached the nodes ${reached.join(', ') || 'none'}; wanted ${list}. It reached: ${w.tabbed.join(' | ')}`)
  })
  define('Tab reaches the line {string}', (world, said) => {
    const w = inBrowser(world)
    if (!w.tabbed.some((one) => one.startsWith(`line ${said}`))) throw new Error(`Tab reached no line saying "${said}". It reached: ${w.tabbed.join(' | ')}`)
  })

  define('the person tabs to {string}', async (world, name) => {
    const w = inBrowser(world)
    await w.page().focus('body')
    const passed: string[] = []
    for (let tab = 0; tab < MOST_TABS; tab++) {
      await w.key('Tab')
      const now = await w.focused()
      if (now === `node ${name}`) return
      if (now === null && passed.length) break
      if (now !== null) passed.push(now)
    }
    throw new Error(`Tab never reached the node ${name}: ${passed.join(' | ')}`)
  })
  define('the person tabs to the line {string}', async (world, said) => {
    const w = inBrowser(world)
    await w.page().focus('body')
    const passed: string[] = []
    for (let tab = 0; tab < MOST_TABS; tab++) {
      await w.key('Tab')
      const now = await w.focused()
      if (now?.startsWith(`line ${said}`)) return
      if (now === null && passed.length) break
      if (now !== null) passed.push(now)
    }
    throw new Error(`Tab never reached a line saying "${said}": ${passed.join(' | ')}`)
  })

  define('the person presses {word}', (w, key) => inBrowser(w).key(String(key)))
  define('the person presses {word} {int} times', async (world, key, times) => {
    const w = inBrowser(world)
    for (let one = 0; one < Number(times); one++) await w.key(String(key))
  })

  define('the menu of {string} is open, focus on its tile {string}', async (world, name, tile) => {
    const w = inBrowser(world)
    await w.frame().waitForSelector(`[role="dialog"][aria-label="${String(name)}: what you can do"]`)
    await w.focusIs(`tile ${tile}`)
  })
  define('focus is on the tile {string}', (w, tile) => inBrowser(w).focusIs(`tile ${tile}`))
  define('the menu shows {string}', async (world, title) => {
    const w = inBrowser(world)
    await until(async () => (await w.frame().locator('[data-map-menu-page] > div p').first().textContent().catch(() => null)) === title, { within: 3000, what: `the menu headed ${title}` })
  })
  define('the menu is closed and focus is back on {string}', async (world, name) => {
    const w = inBrowser(world)
    await until(async () => (await w.frame().locator('[data-map-node-menu]').count()) === 0, { within: 3000, what: 'the menu to close' })
    await w.focusIs(`node ${name}`)
  })
  define("the line's menu offers {string}", async (world, list) => {
    const w = inBrowser(world)
    const menu = w.frame().locator('[data-map-edge-menu]')
    await menu.waitFor()
    const offered = (await menu.locator('[role="menuitem"]').allTextContents()).map((one) => one.trim())
    if (offered.join(', ') !== names(String(list)).join(', ')) throw new Error(`the line's menu offers ${offered.join(', ') || 'nothing'}; wanted ${list}`)
  })
  define('the Map draws the line {string}', async (world, said) => {
    const w = inBrowser(world)
    await until(async () => (await w.frame().evaluate(seen)).lines.some((line) => line.said.startsWith(String(said))), { within: 5000, what: `a line saying "${said}"` })
  })

  /* ------------------------------------------------------------ fitting */

  define('every one of {string} is wholly in view, and nothing scrolls', async (world, list) => {
    const w = inBrowser(world)
    const want = names(String(list))
    let last: Seen | null = null
    const fits = (now: Seen) => now.nodes.length === want.length && want.every((name) => now.nodes.some((node) => node.name === name && node.inside)) && now.lines.every((line) => line.inside) && !now.scrolls
    await until(async () => fits((last = await w.frame().evaluate(seen))), { within: 5000, what: 'the Map to fit' }).catch(() => {
      throw new Error(`the Map does not fit its ${w.size.width} × ${w.size.height} container: ${JSON.stringify(last)}`)
    })
    w.widths.push(last!.nodes[0]!.width)
  })
  define('its nodes are drawn smaller than before', (world) => {
    const w = inBrowser(world)
    const [before, now] = w.widths.slice(-2)
    if (before === undefined || now === undefined || !(now < before)) throw new Error(`a node is ${now} pixels wide in the ${w.size.width} × ${w.size.height} container; before it was ${before}`)
  })
  define('the wheel, a pinch and a drag over the Map leave it where it is', async (world) => {
    const w = inBrowser(world)
    const page = w.page()
    const before = (await w.frame().evaluate(seen)).view
    /* The frame is at the window's top left: the middle of the container is the middle of the Map. */
    const x = w.size.width / 2
    const y = w.size.height - 8
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, 400)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -400)
    await page.keyboard.up('Control')
    await page.mouse.down()
    await page.mouse.move(x - 120, y - 80, { steps: 5 })
    await page.mouse.up()
    const after = (await w.frame().evaluate(seen)).view
    if (before === null || after !== before) throw new Error(`the Map moved: ${before} became ${after}`)
  })
  define('the Map is one button saying {string}', async (world, said) => {
    const w = inBrowser(world)
    let last: Seen | null = null
    await until(async () => (last = await w.frame().evaluate(seen)).button === said && last.nodes.length === 0, { within: 5000, what: 'the one button' }).catch(() => {
      throw new Error(`the Map is not one button saying "${said}": ${JSON.stringify(last)}`)
    })
  })
  define("the person presses the Map's one button", async (world) => {
    const w = inBrowser(world)
    w.host.pressed = true
    await w.frame().locator('[data-map-button]').click()
  })
  define('Kehikot is asked to show the Map large', async (world) => {
    const w = inBrowser(world)
    await until(() => w.expanded === 1, { within: 3000, what: 'view.expand' })
  })
})
