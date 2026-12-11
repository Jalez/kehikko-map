// Photographs the Map fixture (visual/fixture.tsx, built into visual/out/) at the widths a container is drawn at,
// 380, 280 and 200 px, light and dark: the flow canvas at Root and with a branch, a line's tooltip on keyboard focus,
// an agent's line with its menu open, the menu a drawn link opens, a running sub-space, a blocked one, the list view,
// an unlinked space, an empty one, and an error state (`CASES`); and the module at sizes from 1200×800 down to 80×80,
// where the Map steps down from full nodes to compact, minimal and one button (`FITS`). Writes PNGs to visual/shots/
// and fails when a page is wider than its window, the page threw, a line on the canvas is missing, a line's mark lies
// on a node or on another mark, a node is not wholly in view, words on a node are smaller on screen than their floor
// (name 14 px full, 12 compact; the rest 11), the nodes of a step differ in height, or something frames the page.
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
/* Where the build puts the page: under the path of visual/index.html in the module (visual/vite.config.ts). */
const fixture = `${origin}visual/index.html`

/** A request for the made-up address, answered from the build; anything outside it is refused. */
async function answer(route) {
  const path = normalize(join(out, decodeURIComponent(new URL(route.request().url()).pathname)))
  const file = path.endsWith(sep) ? join(path, 'index.html') : path
  if (!file.startsWith(out + sep) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404 })
  return route.fulfill({ path: file })
}

/* The sizes a container is drawn at: three widths, 640 tall. */
const SIZES = [380, 280, 200].map((width) => [width, 640])
/* A wide container, for the shots of a space's columns at full size. */
const WIDE = [[1200, 800]]
/* The module at sizes from big to tiny: full nodes, compact, minimal, and the one button (`fitOf`). */
const FITS = [
  [1200, 800],
  [600, 400],
  [300, 600],
  [200, 200],
  [120, 120],
  [80, 80],
]
const THEMES = ['light', 'dark']
/*
 * `press`: what the shot presses first (a selector), as the person would, and `then` what it presses next; `into`: what it double-clicks to go into;
 * `focus`: what it moves keyboard focus to;
 * `drag`: from one selector to another with the mouse, as the person draws a link; then it waits for `wait`.
 * `lines`: how many lines the canvas must draw. `sizes`: the [width, height]s it is taken at, when not `SIZES`.
 */
const CASES = [
  { name: 'fit', query: 'case=linked', wait: '[data-map-canvas] [data-map-node], [data-map-button]', sizes: FITS },
  { name: 'fit-long', query: 'case=long', wait: '[data-map-canvas] [data-map-node], [data-map-button]', sizes: FITS.slice(0, 4) },
  { name: 'fit-sections', query: 'case=sections', wait: '[data-map-canvas] [data-map-node], [data-map-button]', sizes: [...FITS.slice(0, 4), [380, 640], [280, 640]] },
  /* Ten unlinked sub-spaces, as the person met them: a grid of named nodes filling the module; the button only when tiny. */
  /* "No summary" pressed: the node's menu opens at its Summary editor, with the limit as a quiet hint and no error; then
     Save pressed on the empty field, which says why it is not taken. */
  { name: 'no-summary', query: 'case=ten', press: '[data-map-no-summary="desktop"]', wait: '[data-map-summary-field="desktop"]', sizes: [[1200, 800], [380, 640]] },
  { name: 'no-summary-saved', query: 'case=ten', press: '[data-map-no-summary="desktop"]', then: '[data-map-node-menu="desktop"] [data-map-tile="save"]', wait: '[data-map-summary-field="desktop"][aria-invalid="true"]', sizes: [[380, 640]] },
  /* Runs (2.161.0): Host's "Queued · 2nd" with its title and why in its tooltip; Map's menu, Cancel pressable. */
  { name: 'queued-tip', query: 'case=ten', focus: '[data-map-queued="host"]', wait: '[data-map-queued-tip="host"]', sizes: [[1200, 800], [600, 400]] },
  { name: 'queued-menu', query: 'case=ten', press: '[data-map-open-menu="map"]', wait: '[data-map-node-menu="map"] [data-map-tile="cancel"]:not([aria-disabled])', sizes: [[1200, 800], [380, 640]] },
  { name: 'fit-ten', query: 'case=ten', wait: '[data-map-canvas] [data-map-node], [data-map-button]', sizes: [[1200, 800], [600, 400], [380, 640], [280, 640], [280, 400], [120, 120]] },
  { name: 'legend', query: 'case=linked', press: '[data-map-legend-toggle]', wait: '[data-map-legend-panel]', lines: 3, sizes: [[600, 400], SIZES[0]] },
  { name: 'fit-button', query: 'case=linked', focus: '[data-map-button]', wait: '[data-slot="tooltip-content"]', sizes: [[80, 80]] },
  /* Gone into Build: the up button and the path, top left; at the minimal step the button alone, its tooltip saying the path. */
  { name: 'drilled', query: 'case=linked', into: '[data-map-open-menu="build"]', wait: '[data-map-back-bar] [data-map-up]', sizes: [[1200, 800], [380, 640]] },
  { name: 'drilled-narrow', query: 'case=linked', into: '[data-map-open-menu="build"]', focus: '[data-map-up]', wait: '[data-map-up-tip]', sizes: [[240, 240]] },
  { name: 'linked', query: 'case=linked', wait: '[data-map-mid]', lines: 3 },
  /* The catalog's branch is two named tiles across: at 200 px wide it is the one button (fit-button shows that). */
  { name: 'branched', query: 'case=branched', wait: '[data-map-mid]', lines: 3, sizes: SIZES.slice(0, 2) },
  { name: 'line-tip', query: 'case=linked', focus: '[data-map-edge]', wait: '[data-map-edge-tip]', lines: 3 },
  { name: 'agent-menu', query: 'case=agent-menu', press: '[data-map-mark="agent"]', wait: '[data-map-edge-menu]', lines: 3, sizes: SIZES.slice(0, 2) },
  {
    name: 'connect',
    query: 'case=connect',
    drag: ['[data-map-node="catalog/skills"] .react-flow__handle.source', '[data-map-node="catalog/migration"] .react-flow__handle.target'],
    wait: '[data-map-connect]',
    lines: 3,
    sizes: SIZES.slice(0, 2),
  },
  { name: 'running', query: 'case=running', press: '[data-map-node="build"] [data-map-action="start"]', wait: '[data-map-node="build"] [data-map-action="stop"]', lines: 3 },
  { name: 'blocked', query: 'case=blocked', wait: '[data-map-node="build/ui"][data-map-tone="blocked"]', lines: 1 },
  /* API needs the person: its yellow border, and its question sign's tooltip on keyboard focus. */
  /* A node's menu as tiles (0.1.12), then its links page with the Early start switch; tiles wrap where it is narrow. */
  { name: 'node-menu', query: 'case=linked', press: '[data-map-open-menu="ship"]', wait: '[data-map-node-menu="ship"] [data-map-tile]', lines: 3, sizes: [[1200, 800], [380, 640], [200, 400]] },
  { name: 'node-menu-links', query: 'case=linked', press: '[data-map-open-menu="ship"]', then: '[data-map-node-menu="ship"] [data-map-tile="links"]', wait: '[data-map-link-row]', lines: 3, sizes: [[1200, 800], [280, 640]] },
  { name: 'needs', query: 'case=blocked', focus: '[data-map-needs="build/api"]', wait: '[data-map-needs-tip]', lines: 1, sizes: [[600, 400], [280, 640]] },
  { name: 'list', query: 'case=linked&view=list', wait: '[data-map-list]' },
  /* Where full columns do not fit, they squeeze with their nodes: never a cut column, never the list unasked. */
  { name: 'sections-narrow', query: 'case=sections', wait: '[data-map-canvas] [data-map-column="section:later"], [data-map-button]' },
  { name: 'sections', query: 'case=sections', wait: '[data-map-canvas] [data-map-column="section:later"]', lines: 3, sizes: WIDE },
  { name: 'section-menu', query: 'case=section-menu', press: '[data-map-column-menu="section:make"]', wait: '[data-map-column-items="section:make"]', lines: 3, sizes: WIDE },
  { name: 'unlinked', query: 'case=unlinked&agent=1', wait: '[data-map-next-step="unlinked"]' },
  { name: 'empty', query: 'case=empty', wait: '[data-map-next-step="empty"]' },
  { name: 'error', query: 'case=error', press: '[data-map-node="build"] [data-map-action="start"]', wait: '[data-map-read-failed]' },
  /* A parent with one own and one linked sub-space (2.160.0): dashed, muted, the link icon at every step, its tooltip, the legend. */
  { name: 'linked-space', query: 'case=linked-space', wait: '[data-map-node="web/signin"] [data-map-linked]', sizes: [[600, 400], ...SIZES] },
  { name: 'linked-space-fit', query: 'case=linked-space', wait: '[data-map-canvas] [data-map-node], [data-map-button]', sizes: FITS.slice(0, 5) },
  { name: 'linked-space-tip', query: 'case=linked-space', focus: '[data-map-linked]', wait: '[data-map-linked-tip]', sizes: [[600, 400], SIZES[0]] },
  { name: 'linked-space-legend', query: 'case=linked-space', press: '[data-map-legend-toggle]', wait: '[data-map-legend-linked]', sizes: [[600, 400], SIZES[0]] },
  { name: 'linked-space-list', query: 'case=linked-space&view=list', wait: '[data-map-list] [data-map-linked]' },
]

/**
 * Every line the canvas should draw is there with its path, no words on it at rest, and no mark at a line's middle
 * (an icon in a small round button) lies on a node or on another mark.
 */
async function linesSeen(page) {
  return page.evaluate(() => {
    const wrong = []
    const mids = [...document.querySelectorAll('[data-map-mid]')]
    for (const mid of mids) {
      const key = mid.getAttribute('data-map-mid')
      if (!document.querySelector(`path[data-map-line="${CSS.escape(key)}"]`)) wrong.push(`${key}: no line`)
      if (mid.textContent.trim()) wrong.push(`${key}: words on the line at rest`)
    }
    const marks = mids.map((mid) => mid.querySelector('[data-map-edge]')).filter((button) => button.querySelector('svg'))
    const boxes = [
      ...marks.map((button) => [`mark ${button.getAttribute('data-map-edge')}`, button.getBoundingClientRect()]),
      ...[...document.querySelectorAll('[data-map-node]')].map((node) => [`node ${node.getAttribute('data-map-node')}`, node.getBoundingClientRect()]),
    ]
    const on = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) if (on(boxes[a][1], boxes[b][1])) wrong.push(`${boxes[a][0]} lies on ${boxes[b][0]}`)
    }
    return { count: mids.length, wrong }
  })
}

const browser = await chromium.launch()
const wrong = []
try {
  for (const theme of THEMES) {
    for (const shot of CASES) {
      for (const [width, height] of shot.sizes ?? SIZES) {
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: theme })
        await context.route(`${origin}**`, answer)
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', (error) => errors.push(String(error)))
        await page.goto(`${fixture}?${shot.query}&theme=${theme}`)
        if (shot.press) {
          await page.waitForSelector(shot.press)
          /*
           * A press never moves the canvas: where it stood before, it stands after — unless what it said took more of
           * the band at the top the Map is fitted below (a note under the notes), which is the Map making room.
           */
          const stood = () =>
            page.evaluate(() => `${document.querySelector('.react-flow__viewport')?.getAttribute('style') ?? ''} ${document.querySelector('[data-map-notes]')?.clientHeight ?? 0}`)
          const before = await stood()
          await page.click(shot.press)
          await page.waitForTimeout(300)
          const after = await stood()
          if (after !== before && after.split(' ').at(-1) === before.split(' ').at(-1)) wrong.push(`${shot.name} at ${width}×${height} ${theme}: the press moved the canvas`)
          if (shot.then) await (await page.waitForSelector(shot.then)).click()
        }
        if (shot.into) {
          await page.waitForSelector(shot.into)
          await page.dblclick(shot.into)
          await page.waitForSelector('[data-map-back-bar]')
        }
        if (shot.focus) {
          await page.waitForSelector(shot.focus)
          await page.focus(shot.focus)
        }
        if (shot.drag) {
          const [from, to] = await Promise.all(shot.drag.map(async (selector) => (await page.waitForSelector(selector)).boundingBox()))
          await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
          await page.mouse.down()
          await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
          await page.mouse.up()
        }
        await page.waitForSelector(shot.wait)
        /* Let a press's note and the news after it settle before the picture. */
        await page.waitForTimeout(300)
        if (errors.length) wrong.push(`${shot.name} ${width} ${theme}: ${errors.join('; ')}`)
        if (shot.lines !== undefined) {
          const seen = await linesSeen(page)
          if (seen.count !== shot.lines) wrong.push(`${shot.name} ${width} ${theme}: ${seen.count} lines drawn, ${shot.lines} expected`)
          for (const one of seen.wrong) wrong.push(`${shot.name} ${width} ${theme}: ${one}`)
        }
        /* Nobody pans: every node, and every column's header, is wholly in the window, whatever its size. */
        const out = await page.evaluate(() =>
          [...document.querySelectorAll('[data-map-canvas] [data-map-node], [data-map-canvas] [data-map-column]')]
            .map((one) => [one.getAttribute('data-map-node') ?? one.getAttribute('data-map-column'), one.getBoundingClientRect()])
            .filter(([, box]) => box.left < -0.5 || box.top < -0.5 || box.right > window.innerWidth + 0.5 || box.bottom > window.innerHeight + 0.5)
            .map(([key]) => key),
        )
        for (const key of out) wrong.push(`${shot.name} at ${width}×${height} ${theme}: ${key} is not wholly in view`)
        /* Words big enough on screen: a full node's name 14 px or more, a compact one's 12, the smaller words 11; and
           every node of a step as tall as the next. */
        const small = await page.evaluate(() => {
          const canvas = document.querySelector('[data-map-canvas]')
          if (!canvas) return []
          const floor = { full: [14, 11], compact: [12, 11], minimal: [11, 0] }[canvas.getAttribute('data-map-step')]
          const zoom = Number(/scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport')?.getAttribute('style') ?? '')?.[1] ?? 1)
          const px = (one) => parseFloat(getComputedStyle(one).fontSize) * zoom
          const said = []
          for (const node of canvas.querySelectorAll('[data-map-node]')) {
            const key = node.getAttribute('data-map-node')
            const name = node.querySelector('[data-map-name]')
            /* Every node, at every step, shows its name: never an initial alone (0.1.10 drew ten letters). */
            if (!name || name.textContent.trim().length < 2) said.push(`${key}: no name on the node`)
            if (name && px(name) < floor[0] - 0.01) said.push(`${key}: its name ${px(name).toFixed(1)}px on screen`)
            for (const words of node.querySelectorAll('[data-map-summary], [data-map-no-summary], [data-map-kehikko], [data-map-under], [data-map-held-item], [data-state-badge]')) {
              if (px(words) < floor[1] - 0.01) said.push(`${key}: small words ${px(words).toFixed(1)}px on screen`)
            }
            /* A node is fixed in size and cuts what overflows: its kehikko chip and its footer must be inside it, whole. */
            const box = node.getBoundingClientRect()
            for (const part of node.querySelectorAll('[data-map-kehikko], [data-map-footer]')) {
              if (part.getBoundingClientRect().bottom > box.bottom + 0.5) said.push(`${key}: ${part.hasAttribute('data-map-footer') ? 'its footer' : 'its kehikko'} cut off at the bottom`)
            }
          }
          const heights = new Set([...canvas.querySelectorAll('[data-map-node]')].map((node) => Math.round(node.getBoundingClientRect().height)))
          if (heights.size > 1) said.push(`nodes of different heights: ${[...heights].join(', ')}`)
          return said
        })
        for (const one of small) wrong.push(`${shot.name} at ${width}×${height} ${theme}: ${one}`)
        /* A node's icon controls have one look (`CONTROL`): the lock, Start and Stop the same size and colour, with no
           fill and no border — away from the pointer, which a press leaves on one. */
        await page.mouse.move(0, 0)
        /* Let the hover leave, and its 150 ms colour transition finish, before reading the colours. */
        await page.waitForTimeout(250)
        const looks = await page.evaluate(() => {
          const look = (one) => {
            const style = getComputedStyle(one)
            const icon = getComputedStyle(one.querySelector('svg'))
            const box = one.getBoundingClientRect()
            /* To a tenth of a pixel: a zoomed flow places the same box a few millionths apart. */
            return [box.width.toFixed(1), box.height.toFixed(1), style.color, style.backgroundColor, style.borderTopWidth, icon.width, icon.strokeWidth].join(' ')
          }
          const all = [...document.querySelectorAll('[data-map-node] [data-map-lock], [data-map-node] [data-map-needs], [data-map-node] [data-map-action="start"], [data-map-node] [data-map-action="stop"]')]
          const seen = new Set(all.map(look))
          const said = seen.size > 1 ? [`node controls differ: ${[...seen].join(' | ')}`] : []
          for (const one of all) {
            const style = getComputedStyle(one)
            if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(style.borderTopWidth)) said.push(`a control is filled or bordered: ${look(one)}`)
          }
          return said
        })
        for (const one of looks) wrong.push(`${shot.name} at ${width}×${height} ${theme}: ${one}`)
        /* Nothing frames the Map: the first thing in the body has no border, padding, radius or background of its own,
           and fills the window. */
        const framed = await page.evaluate(() => {
          const first = document.getElementById('root')?.firstElementChild
          if (!first) return 'no page'
          const style = getComputedStyle(first)
          const body = getComputedStyle(document.body)
          const sides = ['Top', 'Right', 'Bottom', 'Left']
          const said = []
          if (parseFloat(body.marginTop) || parseFloat(body.marginLeft) || parseFloat(body.paddingTop) || parseFloat(body.paddingLeft)) said.push('the body has a margin or padding')
          if (sides.some((side) => parseFloat(style[`border${side}Width`]))) said.push('a border')
          if (sides.some((side) => parseFloat(style[`padding${side}`]))) said.push('padding')
          if (parseFloat(style.borderTopLeftRadius)) said.push('rounded corners')
          if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== body.backgroundColor) said.push(`a background ${style.backgroundColor}`)
          if (Math.abs(first.getBoundingClientRect().height - window.innerHeight) > 1) said.push(`${first.getBoundingClientRect().height}px tall in a ${window.innerHeight}px window`)
          return said.join(', ')
        })
        if (framed) wrong.push(`${shot.name} at ${width}×${height} ${theme}: the page is framed: ${framed}`)
        const wide = await page.evaluate(() => document.documentElement.scrollWidth)
        if (wide > width) wrong.push(`${shot.name} at ${width}px ${theme}: ${wide}px wide`)
        /* An open menu is portaled out of the page, so the page's width does not show it running off the side. */
        const menus = await page.evaluate(() =>
          [...document.querySelectorAll('[role="menu"], [data-map-node-menu], [data-slot="tooltip-content"]')].map((menu) => menu.getBoundingClientRect()).filter((box) => box.left < 0 || box.right > window.innerWidth).length,
        )
        if (menus) wrong.push(`${shot.name} at ${width}px ${theme}: ${menus} open menu(s) past the window's edge`)
        const file = join(shots, `map-${shot.name}-${width}x${height}-${theme}.png`)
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
