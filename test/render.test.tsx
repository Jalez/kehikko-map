import { afterEach, describe, expect, test } from 'bun:test'
import { createRef } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import type { ServicesCallResult, SpacesLinkResult, SpacesRunsResult, SpacesSectionsResult, SpacesUnqueueResult } from 'kehikot-module-protocol'
import { HostRefused } from 'kehikot-module-protocol/client'

import { Screen, pathOf, upKey } from '../src/app.tsx'
import { FIXED } from '../src/canvas.tsx'
import { SIZE, TEXT } from '../src/layout.ts'
import { CONTROL, CONTROL_ICON } from '../src/parts.tsx'
import { headerItems, placePressed, type Place } from '../src/header.ts'
import { mapOf, type LinkCall, type MapRead } from '../src/map.ts'
import type { SectionCall } from '../src/sections.ts'
import { onUnsaved } from '../src/unsaved.ts'
import type { Spaces } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { HELD, LINKS, STATES, STEPS, TREE, TREE_KEHIKOT, TREE_SECTIONED, catalog } from './fixture.ts'

afterEach(cleanup)

function host(over: Partial<Host> = {}): Host {
  return {
    where: 'hosted',
    project: 'Thesis',
    projectPath: '/work/thesis',
    theme: 'light',
    header: () => {},
    request: () => Promise.reject(new Error('no host in a test')),
    space: null,
    spacesStamp: '',
    agent: null,
    trackerAt: null,
    legend: false,
    showLegend: () => {},
    ...over,
  }
}

interface Calls {
  reads: string[][]
  links: LinkCall[]
  opened: string[][]
  started: string[][]
  stopped: string[][]
  held: string[][][]
  sections: SectionCall[]
  described: [string, string][]
  runs: number
  unqueued: string[]
}

const ASKED: ServicesCallResult = { outcome: 'asked', why: '', answer: null }

function fake(
  reply: SpacesLinkResult = { outcome: 'changed', why: '', key: null },
  call: ServicesCallResult = ASKED,
  read: () => MapRead = () => mapOf(TREE, LINKS, STATES),
  sectioned: SpacesSectionsResult = { outcome: 'changed', why: '', section: null, sections: [] },
  runs: () => SpacesRunsResult | null = () => null,
  unqueued: SpacesUnqueueResult = { outcome: 'changed', why: '' },
): Spaces & { calls: Calls } {
  const calls: Calls = { reads: [], links: [], opened: [], started: [], stopped: [], held: [], sections: [], described: [], runs: 0, unqueued: [] }
  return {
    calls,
    read: (space) => (calls.reads.push([...space]), Promise.resolve(read())),
    link: (one) => (calls.links.push(one), Promise.resolve(reply)),
    sections: (one) => (calls.sections.push(one), Promise.resolve(sectioned)),
    describe: (path, summary) => (calls.described.push([path.join('/'), summary]), Promise.resolve({ outcome: 'changed', why: '', summary })),
    open: (path) => (calls.opened.push([...path]), Promise.resolve(null)),
    start: (node) => (calls.started.push([...node.path]), Promise.resolve(call)),
    stop: (node) => (calls.stopped.push([...node.path]), Promise.resolve(call)),
    held: (paths) => (calls.held.push(paths.map((path) => [...path])), Promise.resolve(new Map(HELD))),
    runs: () => ((calls.runs += 1), Promise.resolve(runs())),
    unqueue: (id) => (calls.unqueued.push(id), Promise.resolve(unqueued)),
  }
}

const node = (key: string) => document.querySelector(`[data-map-node="${key}"]`) as HTMLElement
const button = (key: string, name: string | RegExp) => within(node(key)).getByRole('button', { name })
/** A tile of a node's open menu, by its id. */
const tile = (key: string, id: string) => document.querySelector(`[data-map-node-menu="${key}"] [data-map-tile="${id}"]`) as HTMLElement
const keys = (selector: string, attribute: string) => [...document.querySelectorAll(selector)].map((one) => one.getAttribute(attribute))
/** A menu opened from the keyboard, as a person tabbing through the Map opens it: Enter on its trigger. */
const enter = (element: Element) => fireEvent.keyDown(element, { key: 'Enter' })
const said = () => document.querySelector('[data-map-said]') as HTMLElement | null
/** A line's button on the canvas, by the first words of its accessible name (the line carries no words to see). */
const edgeBy = (words: string) => [...document.querySelectorAll('[data-map-edge]')].find((one) => one.getAttribute('aria-label')?.startsWith(words)) as HTMLElement
/** The drawn path of a line, from its button. */
const lineOf = (edge: Element) => [...document.querySelectorAll('path[data-map-line]')].find((one) => one.getAttribute('data-map-line') === edge.getAttribute('data-map-edge'))!
/** The element that matches, once it is there. */
const found = (selector: string) =>
  waitFor(() => {
    const one = document.querySelector(selector)
    expect(one === null).toBe(false)
    return one as HTMLElement
  })
/** That nothing matches, for a `waitFor`: a boolean, so a miss is not reported by printing the whole canvas's element (slow enough to time a test out). */
const gone = (selector: string) => expect(document.querySelector(selector) === null).toBe(true)

/** Eight sub-spaces, none linked, every one idle: what the person met on a space with eight sub-spaces. */
function unlinkedRead(): MapRead {
  const tree = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id, name: `Step ${id.toUpperCase()}`, children: [] }))
  const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: 'Nobody is on it, and it waits for nothing.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

/**
 * The module's area as the Map measures it (a test DOM lays nothing out): every element this wide and tall while `run`
 * runs, then as it was.
 */
async function sized(width: number, height: number, run: () => Promise<void>) {
  const was = { width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'), height: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight') }
  /* The notes' panel holds nothing that takes room here: the Map's own band is the top it stays below. */
  const of = (size: number) =>
    function (this: HTMLElement) {
      return this.hasAttribute('data-map-notes') ? 0 : size
    }
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: of(width) })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: of(height) })
  try {
    await run()
  } finally {
    for (const [side, one] of [['clientWidth', was.width], ['clientHeight', was.height]] as const) {
      if (one) Object.defineProperty(HTMLElement.prototype, side, one)
      else delete (HTMLElement.prototype as { clientWidth?: number; clientHeight?: number })[side]
    }
  }
}

/** The header's place items, as the page declares them and as a press reaches the Map. */
function placed() {
  const acts = createRef<{ up(depth: number): void; open(): void } | null>() as { current: { up(depth: number): void; open(): void } | null }
  acts.current = null
  const seen: Place[] = []
  return { acts, seen, last: () => seen.at(-1) ?? null }
}

describe('the Map is a flow canvas', () => {
  test('at Root: the top-level spaces as nodes in the order of their chain, every line drawn with no words at rest; finished ones folded', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    expect(document.querySelector('[data-map-canvas]')).not.toBeNull()
    /* The host's bar says where the canvas is: the page draws no heading. */
    expect(document.querySelector('h2')).toBeNull()
    /* Tab order is the chain's order. */
    expect(keys('[data-map-canvas] [data-map-node]', 'data-map-node')).toEqual(['design', 'build', 'ship'])
    await waitFor(() => expect(document.querySelectorAll('[data-map-mid]')).toHaveLength(3))
    /* At rest a line says nothing in words: no sentence, no why, no tag word anywhere on the canvas's lines. */
    for (const mid of document.querySelectorAll('[data-map-mid]')) expect(mid.textContent).toBe('')
    const canvasText = document.querySelector('[data-map-canvas]')!.textContent ?? ''
    for (const words of ['waits for', 'share work', 'Ship needs the build', 'agent', 'inside']) expect(canvasText).not.toContain(words)
    /* The accessible name of each line keeps the whole sentence: a screen reader loses nothing. */
    const named = [...document.querySelectorAll('[data-map-edge]')].map((one) => one.getAttribute('aria-label'))
    expect(named).toContain('Build waits for Design. Cleared: Design is done.')
    expect(named).toContain('Ship waits for Build. Why: Ship needs the build. Added by Claude, not kept yet. Ship may start on Build’s unmerged branch.')
    expect(named).toContain('Build and Design share work. Set between spaces inside these two: Copy and UI share work. Change it there.')
    expect(screen.getByText('Finished (1)')).toBeDefined()
    /* No link form and no per-link text blocks: the flow says it. */
    expect(document.querySelector('form, [data-map-editor], [data-map-edges]')).toBeNull()
  })

  test('only a line that asks for something is marked: an agent’s link shows its icon; a plain one shows nothing until focused', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
    const edge = edgeBy
    expect(edge('Ship waits for Build').getAttribute('data-map-mark')).toBe('agent')
    expect(edge('Ship waits for Build').querySelector('svg')).not.toBeNull()
    expect(edge('Build waits for Design').hasAttribute('data-map-mark')).toBe(false)
    expect(edge('Build waits for Design').className).toContain('opacity-0')
    expect(edge('Build waits for Design').className).toContain('focus-visible:opacity-100')
  })

  test('hovering a line, or focusing its button, shows its words in a tooltip; a click on the line opens its menu', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
    const tip = () => document.querySelector('[data-map-edge-tip]')
    expect(tip()).toBeNull()
    /* Hover anywhere along the line (React Flow's edge group, with its wide invisible stroke). */
    const button = edgeBy('Build waits for Design')
    const group = lineOf(button).closest('.react-flow__edge')!
    expect(group.querySelector('.react-flow__edge-interaction')?.getAttribute('stroke-width')).toBe('20')
    fireEvent.mouseEnter(group)
    await waitFor(() => expect(tip()?.textContent).toContain('Build waits for Design. Cleared: Design is done.'))
    fireEvent.mouseLeave(group)
    await waitFor(() => gone('[data-map-edge-tip]'))
    /* Keyboard focus on the line's button shows the same words. */
    act(() => button.focus())
    await waitFor(() => expect(tip()?.textContent).toContain('Build waits for Design.'))
    act(() => button.blur())
    /* A click on the line itself opens its menu. */
    fireEvent.click(group)
    await waitFor(() => expect(document.querySelector('[data-map-edge-menu]')?.getAttribute('data-map-edge-menu')).toBe(button.getAttribute('data-map-edge')))
  })

  test('a waits-for line is red with an X while the space waited for is not done, green with a moving dash once it is; others neutral', async () => {
    render(<Screen host={host({ space: ['build'] })} spaces={fake()} />)
    await waitFor(() => node('build/api'))
    /* API needs you: UI's line is blocking — the destructive stroke, and the X at its middle. */
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(1))
    const ui = edgeBy('UI waits for API')
    const blocking = lineOf(ui)
    expect(blocking.getAttribute('data-map-line-flow')).toBe('blocking')
    expect(blocking.getAttribute('class')).toContain('stroke-destructive')
    expect(ui.querySelector('[data-map-blocked-mark]')).not.toBeNull()
    expect(ui.getAttribute('aria-label')).toContain('Blocked: API isn’t done.')
    expect(document.querySelector('[data-map-stream]')).toBeNull()
    cleanup()
    /* At Root, Design is done: Build's line is cleared — green, with the moving stream over it, and no X. */
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
    const build = edgeBy('Build waits for Design')
    expect(lineOf(build).getAttribute('class')).toContain('stroke-success')
    const stream = document.querySelector('[data-map-stream]')!
    expect(stream.getAttribute('data-map-stream')).toBe(build.getAttribute('data-map-edge'))
    expect(stream.getAttribute('class')).toContain('map-stream')
    expect(build.querySelector('[data-map-blocked-mark]')).toBeNull()
    /* The shares line and the one let start early are neutral: only Design's line has a state. */
    expect(keys('path[data-map-line][data-map-line-flow]', 'data-map-line')).toEqual([build.getAttribute('data-map-edge')])
  })

  test('with reduced motion nothing moves: a cleared line has no stream, a working node’s border no sweep', async () => {
    const was = globalThis.matchMedia
    globalThis.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia
    try {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
      expect(lineOf(edgeBy('Build waits for Design')).getAttribute('class')).toContain('stroke-success')
      expect(document.querySelector('[data-map-stream]')).toBeNull()
      expect(node('build').getAttribute('data-map-tone')).toBe('working')
      expect(node('build').className).toContain('border-info')
      expect(node('build').className).not.toContain('map-sweep')
    } finally {
      globalThis.matchMedia = was
    }
  })

  test('#10: the catalog’s three blocks links, a branch among them, are three lines, each named who waits for whom', async () => {
    render(<Screen host={host({ space: ['catalog'] })} spaces={fake(undefined, undefined, () => catalog())} />)
    await waitFor(() => node('catalog/tools'))
    await waitFor(() => expect(document.querySelectorAll('[data-map-mid]')).toHaveLength(3))
    expect([...document.querySelectorAll('[data-map-edge]')].map((one) => one.getAttribute('aria-label')!.split('.')[0]).sort()).toEqual(['Migration waits for Tools', 'Skills waits for Catalog', 'Tools waits for Catalog'])
    expect(document.body.textContent).not.toContain('blocks · agent')
    /* Each line drawn: a solid path ending in the arrow. */
    const lines = [...document.querySelectorAll('path[data-map-line]')]
    expect(lines).toHaveLength(3)
    for (const line of lines) {
      expect(line.getAttribute('d')).toStartWith('M')
      /* The arrow it ends in is defined beside it, in the line's own group. */
      const marker = /^url\(#(map-arrow-[^)]+)\)$/.exec(line.getAttribute('marker-end') ?? '')?.[1]
      expect(marker).toBeDefined()
      expect(line.parentElement!.querySelector(`marker[id="${marker}"]`)).not.toBeNull()
      expect((line as SVGPathElement).style.strokeDasharray).toBe('')
    }
  })

  test('a why given with the link is in its tooltip and accessible name, not on the canvas', async () => {
    render(<Screen host={host({ space: ['catalog'] })} spaces={fake(undefined, undefined, () => catalog('Needs the tool list'))} />)
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
    for (const edge of document.querySelectorAll('[data-map-edge]')) expect(edge.getAttribute('aria-label')).toContain('Needs the tool list')
    expect(document.querySelector('[data-map-canvas]')!.textContent).not.toContain('Needs the tool list')
  })

  test('each status is a labelled badge, none for work going on; every button has a name; no node says what it waits for in words', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    const badge = (key: string) => node(key).querySelector('[data-state-badge]')
    expect(badge('design')!.textContent).toBe('Done')
    /* Working: the moving border and the buttons say it, not a word. */
    expect(badge('build')).toBeNull()
    expect(badge('ship')!.textContent).toBe('Blocked')
    expect(badge('design')!.getAttribute('title')).toBe('Done: Every conversation finished.')
    for (const one of document.querySelectorAll('[data-map-node] button')) expect((one.getAttribute('aria-label') ?? one.textContent ?? '').trim()).not.toBe('')
    expect(within(node('build')).getByText('1 needs you · 1 waiting · 0 of 2 done')).toBeDefined()
    /* No "Waiting for …" on any node: its lines draw it, its lock's tooltip says it. */
    for (const key of ['design', 'build', 'ship']) expect(node(key).textContent).not.toMatch(/waits for|waiting for/i)
    /* No zoom or fit controls: nobody moves the view. The legend's button is labelled for a screen reader. */
    for (const name of ['Zoom in', 'Zoom out', 'Fit the whole map']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: 'Show legend' })).toBeDefined()
  })

  test('nobody pans or zooms the view: every way React Flow has to move it is off, and the pane is not draggable', async () => {
    expect(Object.values(FIXED).every((on) => on === false)).toBe(true)
    expect(Object.keys(FIXED).sort()).toEqual(['autoPanOnConnect', 'autoPanOnNodeDrag', 'autoPanOnNodeFocus', 'panOnDrag', 'panOnScroll', 'zoomOnDoubleClick', 'zoomOnPinch', 'zoomOnScroll'])
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    const pane = document.querySelector('.react-flow__pane')!
    expect(pane.classList.contains('draggable')).toBe(false)
    const before = document.querySelector('.react-flow__viewport')!.getAttribute('style')
    fireEvent.wheel(pane, { deltaY: 400 })
    fireEvent.doubleClick(pane)
    expect(document.querySelector('.react-flow__viewport')!.getAttribute('style')).toBe(before)
  })

  test('a blocked node shows a lock, not Start; its tooltip and its name say what it waits for', async () => {
    render(<Screen host={host({ space: ['build'] })} spaces={fake()} />)
    await waitFor(() => node('build/ui'))
    const lock = node('build/ui').querySelector('[data-map-lock]') as HTMLElement
    expect(lock).not.toBeNull()
    expect(lock.getAttribute('aria-label')).toBe('Blocked: waits for API: Waits for API.')
    expect(node('build/ui').querySelector('[data-map-action="start"]')).toBeNull()
    expect(node('build/ui').textContent).not.toContain('API')
    act(() => lock.focus())
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toContain('Blocked: waits for API'))
    /* The node's own accessible name keeps the sentence. */
    expect(node('build/ui').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toContain('Blocked: waits for API')
    expect(node('build/ui').getAttribute('data-map-tone')).toBe('blocked')
    expect(node('build/ui').className).toContain('border-destructive')
  })

  test('an unblocked node shows Start; pressing it asks Kehikot; a decline is said; then the node offers Stop while work runs', async () => {
    const declined: ServicesCallResult = { outcome: 'declined', why: 'Not now.', answer: null }
    const spaces = fake(undefined, declined, unlinkedRead)
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('a'))
    expect(node('a').getAttribute('data-map-tone')).toBe('ready')
    /* Ready is not green: green is done alone. */
    expect(node('a').className).toContain('border-primary')
    expect(node('a').className).not.toContain('border-success')
    const start = node('a').querySelector('[data-map-action="start"]') as HTMLElement
    expect(start.getAttribute('aria-label')).toBe('Start agent work in Step A')
    expect(node('a').querySelector('[data-map-lock]')).toBeNull()
    fireEvent.click(start)
    await waitFor(() => expect(spaces.calls.started).toEqual([['a']]))
    await waitFor(() => expect(said()?.textContent).toBe('Not started. Not now.'))
    expect(said()?.getAttribute('data-map-said')).toBe('a')
  })

  test('a node where work runs has a blue border that moves, and no Start; Stop shows only for work Map started', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('build'))
    expect(node('build').getAttribute('data-map-tone')).toBe('working')
    expect(node('build').className).toContain('border-info')
    expect(node('build').className).toContain('map-sweep')
    expect(node('build').querySelector('[data-map-action="start"]')).toBeNull()
    /* Not started here: no Stop (a module stops only what it started, `agent.tasks.stop`). */
    expect(node('build').querySelector('[data-map-action="stop"]')).toBeNull()
  })

  test('a node shows the kehikko its space works in under its summary, a small chip; the whole name is its tooltip; a press opens the space there', async () => {
    const spaces = fake(undefined, undefined, () => mapOf(TREE_KEHIKOT, LINKS, STATES))
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    const chip = node('build').querySelector('[data-map-kehikko="wide"]') as HTMLElement
    expect(chip.textContent).toBe('Wide')
    expect(chip.getAttribute('aria-label')).toBe('Open Build on its kehikko. Its kehikko: Wide.')
    expect(chip.className).not.toContain('italic')
    /* Under the summary, not in the footer. */
    expect(node('build').querySelector('[data-map-summary="build"]')!.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(node('build').querySelector('[data-map-footer] [data-map-kehikko]')).toBeNull()
    act(() => chip.focus())
    await waitFor(() => expect(document.querySelector('[data-map-kehikko-tip="build"]')?.textContent).toBe('Its kehikko: Wide.'))
    fireEvent.click(chip)
    await waitFor(() => expect(spaces.calls.opened).toEqual([['build']]))
    /* A space the host sent no kehikko for: "No kehikko", muted and italic, still opening the space. */
    const none = node('ship').querySelector('[data-map-kehikko=""]') as HTMLElement
    expect(none.textContent).toBe('No kehikko')
    expect(none.className).toContain('italic')
    expect(none.className).toContain('text-muted-foreground')
    expect(none.getAttribute('aria-label')).toBe('Open Ship on its kehikko. No kehikko yet.')
  })

  test('a kehikko with no name is “Unnamed kehikko”, never its key; the one of the space above says so', async () => {
    const unnamed = { tree: [{ id: 'a', name: 'A', kehikko: { key: 'k-7f3a', name: '', id: 7, own: true }, children: [] }, { id: 'b', name: 'B', kehikko: { key: 'wide', name: 'Wide', id: 3, own: false }, children: [] }], finished: [] }
    render(<Screen host={host()} spaces={fake(undefined, undefined, () => mapOf(unnamed, { edges: [], off: null }, { states: [], root: { parent: null } }))} />)
    await waitFor(() => node('b'))
    expect(node('a').querySelector('[data-map-kehikko="k-7f3a"]')!.textContent).toBe('Unnamed kehikko')
    expect(node('a').querySelector('[data-map-kehikko]')!.getAttribute('aria-label')).toBe('Open A on its kehikko. Its kehikko: Unnamed kehikko.')
    expect(node('b').querySelector('[data-map-kehikko]')!.getAttribute('aria-label')).toBe('Open B on its kehikko. Its kehikko: Wide, the one of the space above it.')
  })

  test('the legend is a panel in the flow, hidden until its button is pressed; it explains only the lines drawn, and the borders', async () => {
    const kept: boolean[] = []
    const { unmount } = render(<Screen host={host({ showLegend: (shown) => kept.push(shown) })} spaces={fake()} />)
    await waitFor(() => node('design'))
    expect(document.querySelector('[data-map-legend]')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Show legend' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    await waitFor(() => document.querySelector('[data-map-legend-panel] [data-map-legend]'))
    expect(kept).toEqual([true])
    expect(screen.getByRole('button', { name: 'Hide legend' }).getAttribute('aria-pressed')).toBe('true')
    expect(keys('[data-map-legend-entry]', 'data-map-legend-entry')).toEqual(['blocks', 'cleared', 'shares', 'inside', 'agent', 'early'])
    expect(keys('[data-map-legend-border]', 'data-map-legend-border')).toEqual(['you', 'stalled', 'blocked', 'working', 'paused', 'ready', 'done'])
    expect(document.querySelector('[data-map-legend-border="done"] span')!.className).toContain('border-success')
    expect(document.querySelector('[data-map-legend-border="ready"] span')!.className).not.toContain('border-success')
    expect(document.querySelector('[data-map-legend-border="you"]')!.textContent).toBe('needs you: the question sign goes to it')
    expect(document.querySelector('[data-map-legend-border="you"] span')!.className).toContain('border-warning')
    act(() => screen.getByRole('button', { name: 'Hide legend' }).focus())
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toContain('Hide legend'))
    unmount()
    /* Kept by the host: shown from the start where the person left it shown. */
    const inside = render(<Screen host={host({ space: ['build'], legend: true })} spaces={fake()} />)
    await waitFor(() => node('build/api'))
    expect(keys('[data-map-legend-entry]', 'data-map-legend-entry')).toEqual(['blocking'])
    inside.unmount()
    render(<Screen host={host({ legend: true })} spaces={fake(undefined, undefined, unlinkedRead)} />)
    await waitFor(() => node('h'))
    expect(document.querySelectorAll('[data-map-legend-entry]')).toHaveLength(0)
    expect(document.querySelectorAll('[data-map-legend-border]')).toHaveLength(7)
  })

  test('no developer words, no eye and no switch on the Map', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    const text = document.body.textContent ?? ''
    for (const word of ['carried from below', 'Stacked', '· yours', 'from below', 'Blocks:', 'blocks ·', 'edit_space']) expect(text).not.toContain(word)
    expect(document.querySelector('[data-map-watched], [data-map-parent]')).toBeNull()
  })

  test('follows the canvas’s space and draws no heading of its own; reads the space shown', async () => {
    const spaces = fake()
    const one = placed()
    const { rerender } = render(<Screen host={host({ space: ['build'] })} spaces={spaces} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build/api'))
    expect(spaces.calls.reads.at(-1)).toEqual(['build'])
    expect(document.querySelector('[data-map-title]')).toBeNull()
    expect(one.last()).toBeNull()
    rerender(<Screen host={host({ space: ['design'] })} spaces={spaces} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('design/wire'))
  })
})

describe('a node’s menu and going into it', () => {
  test('Enter on a node’s name opens its menu; “Go in” goes into it; the header goes back up or opens; the canvas is not moved', async () => {
    const spaces = fake()
    const one = placed()
    render(<Screen host={host()} spaces={spaces} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build'))
    enter(document.querySelector('[data-map-open-menu="build"]')!)
    await waitFor(() => document.querySelector('[data-map-node-menu="build"]'))
    expect(tile('build', 'open').getAttribute('aria-label')).toBe('Open. Open Build on its kehikko')
    expect(tile('build', 'into').getAttribute('aria-label')).toBe('Go in. Show its 2 sub-spaces on the Map')
    fireEvent.click(tile('build', 'into'))
    await waitFor(() => node('build/api'))
    expect(one.last()).toEqual(['Root'])
    expect(screen.getByRole('heading', { name: 'Build' })).toBeDefined()
    const items = headerItems('all', one.last())
    expect(items.map((item) => item.id)).toEqual(['view', 'show', 'up', 'open'])
    expect(items.find((item) => item.id === 'open')?.agents).toBe(false)
    act(() => one.acts.current?.open())
    await waitFor(() => expect(spaces.calls.opened).toEqual([['build']]))
    expect(placePressed('up', 'up-0', one.last())).toEqual({ up: 0 })
    act(() => one.acts.current?.up(0))
    await waitFor(() => node('design'))
    expect(one.last()).toBeNull()
    expect(document.querySelector('h2')).toBeNull()
    expect(spaces.calls.opened).toEqual([['build']])
  })

  test('a double click on a node goes into it; a space with no sub-spaces has “Go in” dimmed, saying why', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('build'))
    enter(document.querySelector('[data-map-open-menu="ship"]')!)
    await waitFor(() => document.querySelector('[data-map-node-menu="ship"]'))
    expect(tile('ship', 'into').getAttribute('aria-disabled')).toBe('true')
    expect(tile('ship', 'into').getAttribute('aria-label')).toEndWith('Ship has no sub-spaces.')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    fireEvent.click(document.querySelector('[data-map-open-menu="build"]')!, { detail: 2 })
    await waitFor(() => node('build/api'))
  })
})

describe('the way back up from a space gone into', () => {
  /* Root › Support › Tool requests › Forms: three levels to go into and come back up from. */
  const tree = {
    tree: [{ id: 'support', name: 'Support', children: [{ id: 'tools', name: 'Tool requests', children: [{ id: 'forms', name: 'Forms', children: [] }] }] }, { id: 'docs', name: 'Docs', children: [] }],
    finished: [],
  }
  const read = () => mapOf(tree, { edges: [], off: null }, { states: [], root: { parent: null } })
  const into = async (key: string, next: string) => {
    fireEvent.click(document.querySelector(`[data-map-open-menu="${key}"]`)!, { detail: 2 })
    await waitFor(() => node(next))
  }

  test('going in shows “Back to <parent>” and the path; the button goes up one level, a part of the path straight to it; the header’s place follows', async () => {
    const one = placed()
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake(undefined, undefined, read)} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
      await waitFor(() => node('support'))
      expect(document.querySelector('[data-map-back-bar]')).toBeNull()
      await into('support', 'support/tools')
      await into('support/tools', 'support/tools/forms')
      const bar = await found('[data-map-back-bar]')
      expect(bar.textContent).toBe('Root›Support›Tool requests')
      expect(within(bar).getByRole('heading', { name: 'Tool requests' })).toBeDefined()
      expect(one.last()).toEqual(['Root', 'Support'])
      /* The up button, in the node controls' look. */
      const up = within(bar).getByRole('button', { name: 'Back to Support' })
      for (const token of CONTROL.split(/\s+/)) expect(up.className.split(/\s+/)).toContain(token)
      fireEvent.click(up)
      await waitFor(() => node('support/tools'))
      expect(document.querySelector('[data-map-back-bar]')!.textContent).toBe('Root›Support')
      expect(one.last()).toEqual(['Root'])
      await into('support/tools', 'support/tools/forms')
      /* Root, straight from two levels down: the bar is gone, the header has no place, and the canvas is still the view. */
      fireEvent.click(document.querySelector('[data-map-crumb=""]')!)
      await waitFor(() => node('docs'))
      expect(document.querySelector('[data-map-back-bar]')).toBeNull()
      expect(one.last()).toBeNull()
      expect(document.querySelector('[data-map-canvas]')).not.toBeNull()
    })
  })

  test('Backspace, or Alt+↑, in the Map goes up one level; not while typing, not with other modifiers, not at the level the container stands on', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake(undefined, undefined, read)} />)
      await waitFor(() => node('support'))
      const map = document.querySelector('[data-map-at]') as HTMLElement
      fireEvent.keyDown(map, { key: 'Backspace' })
      expect(map.getAttribute('data-map-at')).toBe('')
      await into('support', 'support/tools')
      await into('support/tools', 'support/tools/forms')
      expect(document.querySelector('[data-map-at]')!.getAttribute('aria-keyshortcuts')).toBe('Backspace Alt+ArrowUp')
      fireEvent.keyDown(document.querySelector('[data-map-at]')!, { key: 'Backspace', ctrlKey: true })
      fireEvent.keyDown(document.querySelector('[data-map-at]')!, { key: 'ArrowUp' })
      expect(document.querySelector('[data-map-at]')!.getAttribute('data-map-at')).toBe('support/tools')
      fireEvent.keyDown(document.querySelector('[data-map-at]')!, { key: 'Backspace' })
      await waitFor(() => expect(document.querySelector('[data-map-at]')!.getAttribute('data-map-at')).toBe('support'))
      fireEvent.keyDown(document.querySelector('[data-map-open-menu="support/tools"]')!, { key: 'ArrowUp', altKey: true })
      await waitFor(() => expect(document.querySelector('[data-map-at]')!.getAttribute('data-map-at')).toBe(''))
    })
    expect(upKey({ key: 'Backspace', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: document.createElement('input') })).toBe(false)
    expect(upKey({ key: 'ArrowUp', altKey: true, ctrlKey: false, metaKey: false, shiftKey: true, target: null })).toBe(false)
    expect(upKey({ key: 'ArrowUp', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, target: null })).toBe(true)
  })

  test('a container that stands below Root: the path starts there, and goes no higher than the header goes', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host({ space: ['support'] })} spaces={fake(undefined, undefined, read)} />)
      await waitFor(() => node('support/tools'))
      expect(document.querySelector('[data-map-back-bar]')).toBeNull()
      await into('support/tools', 'support/tools/forms')
      expect((await found('[data-map-back-bar]')).textContent).toBe('Support›Tool requests')
    })
    expect(pathOf([{ path: [], name: 'Root' }, { path: ['a'], name: 'A' }, { path: ['a', 'b'], name: 'B' }], 'a').map((one) => one.name)).toEqual(['A', 'B'])
    expect(pathOf([{ path: [], name: 'Root' }, { path: ['x'], name: 'X' }], 'a').map((one) => one.name)).toEqual(['Root', 'X'])
  })

  test('at the narrowest step only the up button shows, with the path in its tooltip', async () => {
    await sized(140, 140, async () => {
      render(<Screen host={host()} spaces={fake(undefined, undefined, read)} />)
      await waitFor(() => node('support'))
      await into('support', 'support/tools')
      expect(document.querySelector('[data-map-canvas]')!.getAttribute('data-map-step')).toBe('minimal')
      expect(document.querySelector('[data-map-path]')!.className).toContain('sr-only')
      const up = await found('[data-map-up]')
      act(() => up.focus())
      await waitFor(() => expect(document.querySelector('[data-map-up-tip]')?.textContent).toBe('Back to Root. Here: Root › Support'))
    })
  })

  test('the list view has the same bar', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, read)} view="list" />)
    await waitFor(() => node('support'))
    enter(node('support').querySelector('[data-map-open-menu="support"]')!)
    fireEvent.click(await found('[data-map-node-menu="support"] [data-map-tile="into"]'))
    await waitFor(() => node('support/tools'))
    expect((await found('[data-map-back-bar]')).textContent).toBe('Root›Support')
    fireEvent.click(screen.getByRole('button', { name: 'Back to Root' }))
    await waitFor(() => node('docs'))
  })
})

describe('linking on the canvas', () => {
  test('a line’s own menu keeps or takes back an agent’s link, and lets the waiting space start on the unmerged branch, in plain words', async () => {
    const spaces = fake({ outcome: 'declined', why: 'That would make a loop.', key: null })
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
    enter(edgeBy('Ship waits for Build'))
    await waitFor(() => document.querySelector('[data-map-edge-menu]'))
    const menu = document.querySelector('[data-map-edge-menu]') as HTMLElement
    expect(menu.textContent).toContain('Why: Ship needs the build.')
    expect(menu.textContent).toContain('Added by Claude, not kept yet.')
    expect([...menu.querySelectorAll('[data-map-act]')].map((one) => one.textContent)).toEqual(['Make Ship wait until Build is merged', 'Keep this link', 'Take it back'])
    fireEvent.click(within(menu).getByText('Take it back'))
    await waitFor(() => expect(spaces.calls.links).toEqual([{ act: 'take-back', from: ['build'], to: ['ship'], kind: 'blocks' }]))
    await waitFor(() => expect(said()?.textContent).toBe('Not changed. That would make a loop.'))
  })

  test('the person’s own line can be removed, or let start early; a line set inside says where to change it and offers nothing', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(3))
    const edge = edgeBy
    enter(edge('Build waits for Design'))
    await waitFor(() => document.querySelector('[data-map-edge-menu]'))
    expect(keys('[data-map-edge-menu] [data-map-act]', 'data-map-act')).toEqual(['stack', 'remove'])
    expect(document.querySelector('[data-map-edge-menu]')!.textContent).toContain('Let Build start on Design’s unmerged branch')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await waitFor(() => gone('[data-map-edge-menu]'))
    enter(edge('Build and Design share work'))
    await waitFor(() => document.querySelector('[data-map-edge-menu]'))
    expect(document.querySelector('[data-map-edge-menu]')!.textContent).toContain('Set between spaces inside these two: Copy and UI share work. Change it there.')
    expect(document.querySelector('[data-map-edge-menu] [data-map-act]')).toBeNull()
  })

  test('the keyboard links two spaces from a node’s menu: “Waits for” then the space, the same call as a drag', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('ship'))
    enter(document.querySelector('[data-map-open-menu="ship"]')!)
    await waitFor(() => tile('ship', 'waits'))
    fireEvent.click(tile('ship', 'waits'))
    await waitFor(() => tile('ship', 'waits:design'))
    /* Ship already waits for Build: that tile is dimmed, saying so. */
    expect(tile('ship', 'waits:build').getAttribute('aria-disabled')).toBe('true')
    expect(tile('ship', 'waits:build').getAttribute('aria-label')).toEndWith('Ship waits for Build already.')
    fireEvent.click(tile('ship', 'waits:design'))
    await waitFor(() => expect(spaces.calls.links).toEqual([{ act: 'add', from: ['design'], to: ['ship'], kind: 'blocks' }]))
    await waitFor(() => gone('[data-map-node-menu]'))
  })
})

describe('the ordered list view', () => {
  test('the same sub-spaces first to last, each saying its links in words, each line a button to its menu', async () => {
    render(<Screen host={host()} spaces={fake()} view="list" />)
    await waitFor(() => node('design'))
    expect(document.querySelector('[data-map-canvas]')).toBeNull()
    const list = screen.getByRole('list', { name: 'Sub-spaces, first to last' })
    expect([...list.querySelectorAll(':scope > li > [data-map-node]')].map((one) => one.getAttribute('data-map-node'))).toEqual(['design', 'build', 'ship'])
    expect(within(node('build')).getByRole('button', { name: /Build waits for Design/ })).toBeDefined()
    expect(within(node('ship')).getByRole('button', { name: /Ship waits for Build/ }).textContent).toContain('Ship needs the build')
    /* Under the list, with no flow to float in, the legend still says what the words on a line mean. */
    expect(document.querySelector('[data-map-legend-lines]')).not.toBeNull()
  })
})

/** Root in sections (2.158.0): Design in none, Build in Make, Ship in Release, Later empty. */
const sectioned = () => mapOf(TREE_SECTIONED, LINKS, STATES)
const column = (key: string) => document.querySelector(`[data-map-canvas] [data-map-column="${key}"], [data-map-sections] [data-map-column="${key}"]`) as HTMLElement

describe('sections are columns', () => {
  test('one column per section, headed by its name, the sub-spaces in none first; every line still drawn', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, sectioned)} />)
    await waitFor(() => column('section:later'))
    expect(keys('[data-map-canvas] [data-map-column]', 'data-map-column')).toEqual(['none', 'section:make', 'section:release', 'section:later'])
    expect([...document.querySelectorAll('[data-map-canvas] [data-map-column-name]')].map((one) => one.textContent)).toEqual(['Not in a section', 'Make', 'Release', 'Later'])
    await waitFor(() => expect(document.querySelectorAll('path[data-map-line]')).toHaveLength(3))
    /* An empty section's hint is a node of its own, so a fit takes in every column; only the empty one has it. */
    expect(keys('[data-map-canvas] [data-map-column-hint]', 'data-map-column-hint')).toEqual(['section:later'])
    expect(document.querySelector('[data-map-column-hint="section:later"]')!.textContent).toContain('Drag a sub-space here')
    /* With columns, the toolbar adds none: each column's menu does. */
    expect(document.querySelector('[data-map-add-section]')).toBeNull()
  })

  test('a sub-space’s menu moves it to another section: the same call as a drag', async () => {
    const spaces = fake(undefined, undefined, sectioned)
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('ship'))
    enter(document.querySelector('[data-map-open-menu="ship"]')!)
    fireEvent.click(await found('[data-map-node-menu="ship"] [data-map-tile="section"]'))
    await waitFor(() => tile('ship', 'section:make'))
    const picks = [...document.querySelectorAll('[data-map-node-menu="ship"] [data-map-tile^="section:"]')]
    expect(picks.map((one) => one.textContent)).toEqual(['Release', 'Make', 'Later', 'No section'])
    /* Where it is already: dimmed, saying so. */
    expect(picks.map((one) => one.getAttribute('aria-disabled'))).toEqual(['true', null, null, null])
    fireEvent.click(tile('ship', 'section:make'))
    await waitFor(() => expect(spaces.calls.sections).toEqual([{ act: 'place', space: [], child: 'ship', section: 'make' }]))
    /* Changed: the Map reads again. */
    await waitFor(() => expect(spaces.calls.reads.length).toBe(2))
  })

  test('a column’s menu moves it, adds one after it and removes it', async () => {
    const spaces = fake(undefined, undefined, sectioned)
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => column('section:release'))
    const menu = () => document.querySelector('[data-map-column-items="section:release"]')
    const act = (which: string) => document.querySelector(`[data-map-column-items="section:release"] [data-map-section-act="${which}"]`)!
    enter(document.querySelector('[data-map-column-menu="section:release"]')!)
    await waitFor(() => menu())
    expect([...menu()!.querySelectorAll('[data-map-section-act]')].map((one) => one.getAttribute('data-map-section-act'))).toEqual(['rename', 'left', 'right', 'add', 'remove'])
    fireEvent.click(act('left'))
    await waitFor(() => expect(spaces.calls.sections).toHaveLength(1))
    await waitFor(() => gone('[data-map-column-items="section:release"]'))
    enter(document.querySelector('[data-map-column-menu="section:release"]')!)
    await waitFor(() => expect(act('remove')).not.toBeNull())
    fireEvent.click(act('remove'))
    await waitFor(() =>
      expect(spaces.calls.sections).toEqual([
        { act: 'move', space: [], section: 'release', after: null },
        { act: 'remove', space: [], section: 'release' },
      ]),
    )
  })

  test('a header is renamed in place: a double click, the name, Enter; Escape leaves it; an empty name says why', async () => {
    const spaces = fake(undefined, undefined, sectioned)
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => column('section:make'))
    fireEvent.doubleClick(within(column('section:make')).getByText('Make'))
    const input = await waitFor(() => within(column('section:make')).getByRole('textbox', { name: 'Rename Make' }))
    fireEvent.change(input, { target: { value: '  ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => within(column('section:make')).getByRole('alert'))
    expect(within(column('section:make')).getByRole('alert').textContent).toBe('A section needs a name.')
    fireEvent.change(input, { target: { value: 'Build it' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(spaces.calls.sections).toEqual([{ act: 'rename', space: [], section: 'make', name: 'Build it' }]))
    fireEvent.doubleClick(within(column('section:make')).getByText('Make'))
    fireEvent.keyDown(await waitFor(() => within(column('section:make')).getByRole('textbox')), { key: 'Escape' })
    await waitFor(() => gone('[data-map-section-input]'))
    expect(spaces.calls.sections).toHaveLength(1)
  })

  test('a space with no sections adds its first from the toolbar', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    expect(onUnsaved()).toBe(false)
    fireEvent.click(document.querySelector('[data-map-add-section]')!)
    const input = await waitFor(() => screen.getByRole('textbox', { name: 'The new section’s name' }))
    /* Being typed: the host does not load the page again for an update (protocol 2.196.0). */
    fireEvent.change(input, { target: { value: 'Make' } })
    expect(onUnsaved()).toBe(true)
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(spaces.calls.sections).toEqual([{ act: 'add', space: [], name: 'Make' }]))
    await waitFor(() => expect(onUnsaved()).toBe(false))
  })

  test('the host’s refusal is said, in its words', async () => {
    const spaces = fake(undefined, undefined, sectioned, { outcome: 'declined', why: 'There is no section gone in Root.', section: null, sections: [] })
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('ship'))
    enter(document.querySelector('[data-map-open-menu="ship"]')!)
    fireEvent.click(await found('[data-map-node-menu="ship"] [data-map-tile="section"]'))
    fireEvent.click(await found('[data-map-node-menu="ship"] [data-map-tile="section:make"]'))
    await waitFor(() => expect(said()?.textContent).toBe('Not changed. There is no section gone in Root.'))
  })

  test('where full columns would not fit, they squeeze with their nodes — never the list unless the person picks it — and every column stays in view', async () => {
    await sized(380, 640, async () => {
      const told: string[] = []
      render(<Screen host={host()} spaces={fake(undefined, undefined, sectioned)} onView={(view) => told.push(view)} />)
      await waitFor(() => column('section:later'))
      expect(document.querySelector('[data-map-canvas]')!.getAttribute('data-map-step')).not.toBe('full')
      expect(document.querySelector('[data-map-sections]')).toBeNull()
      expect(told.at(-1)).toBe('canvas')
    })
    cleanup()
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake(undefined, undefined, sectioned)} />)
      await waitFor(() => column('section:later'))
      expect(document.querySelector('[data-map-canvas]')!.getAttribute('data-map-step')).toBe('full')
    })
  })

  test('the list groups by section, with the same headers and menus', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, sectioned)} view="list" />)
    await waitFor(() => column('section:make'))
    expect(keys('[data-map-sections] > [data-map-column]', 'data-map-column')).toEqual(['none', 'section:make', 'section:release', 'section:later'])
    expect([...column('section:make').querySelector('[data-map-list]')!.querySelectorAll('[data-map-node]')].map((one) => one.getAttribute('data-map-node'))).toEqual(['build'])
    expect(column('section:later').textContent).toContain('No sub-spaces yet')
    expect(within(column('section:release')).getByRole('button', { name: 'What you can do with Release' })).toBeDefined()
  })
})

describe('the Map fits the module at every size: full, compact, minimal nodes, then one button', () => {
  const step = () => document.querySelector('[data-map-canvas]')?.getAttribute('data-map-step')

  test('a big module: full nodes, with their summary, what they hold, the kehikko chip and their buttons', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => node('ship'))
      expect(step()).toBe('full')
      expect(document.querySelector('[data-map-canvas]')!.getAttribute('data-map-direction')).toBe('LR')
      expect(node('build').querySelector('[data-map-under]')).not.toBeNull()
      expect(node('ship').querySelector('[data-map-action="open"]')).not.toBeNull()
      await waitFor(() => expect(node('build').querySelector('[data-map-held]')).not.toBeNull())
    })
  })

  test('a full node: its name in at most two lines, its summary one quiet line, both whole in the name’s tooltip; one footer row; every node as tall', async () => {
    const long = 'A very long space name that goes on and on well past the two lines a node gives it'
    const tree = { tree: [{ id: 'a', name: long, summary: 'What this space provides to the rest, in ten words', children: [] }, { id: 'b', name: 'B', children: [] }], finished: [] }
    const read = () => mapOf(tree, { edges: [], off: null }, { states: [], root: { parent: null } })
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake(undefined, undefined, read)} />)
      await waitFor(() => node('b'))
      expect(step()).toBe('full')
      const name = node('a').querySelector('[data-map-name]') as HTMLElement
      expect(name.className).toContain('line-clamp-2')
      expect(name.style.fontSize).toBe(`${TEXT.full.name}px`)
      const summary = node('a').querySelector('[data-map-summary="a"]') as HTMLElement
      expect(summary.textContent).toBe('What this space provides to the rest, in ten words')
      expect(summary.className).toContain('truncate')
      expect(summary.style.fontSize).toBe(`${TEXT.full.small}px`)
      /* A node without one shows nothing in its place. */
      expect(node('b').querySelector('[data-map-summary]')).toBeNull()
      /* The badge and buttons share one footer row that does not wrap; the kehikko chip is above it, under the summary. */
      const footer = node('a').querySelector('[data-map-footer="a"]') as HTMLElement
      expect(footer.querySelector('[data-map-action="open"]')).toBeNull()
      expect(footer.querySelector('[data-map-action="start"]')).not.toBeNull()
      expect(node('a').querySelector('[data-map-action="open"]')!.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
      expect(node('a').querySelector('.flex-wrap')).toBeNull()
      /* Every node of the step is the same fixed size, whatever it says. */
      const sizes = [...document.querySelectorAll('.react-flow__node-space')].map((one) => [(one as HTMLElement).style.width, (one as HTMLElement).style.height])
      expect(new Set(sizes.map(String)).size).toBe(1)
      expect(sizes[0]).toEqual([`${SIZE.full.width}px`, `${SIZE.full.height}px`])
      act(() => (node('a').querySelector('[data-map-open-menu]') as HTMLElement).focus())
      await waitFor(() => expect(document.querySelector('[data-map-node-tip="a"]')?.textContent).toBe(`${long}: What this space provides to the rest, in ten words`))
    })
  })

  test('the lock, Start and Stop have one look: muted icons with no fill and no border, Start and Stop still buttons', async () => {
    const classes = (one: Element) => new Set(one.className.split(/\s+/))
    const plain = (one: Element) => {
      for (const token of CONTROL.split(/\s+/)) expect(classes(one).has(token)).toBe(true)
      expect(one.querySelector('svg')!.getAttribute('class')).toContain(CONTROL_ICON)
      for (const loud of ['border', 'border-input', 'bg-primary', 'bg-background', 'shadow-xs']) expect(classes(one).has(loud)).toBe(false)
    }
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => node('ship'))
      const lock = node('ship').querySelector('[data-map-lock]')!
      plain(lock)
      expect(lock.tagName).toBe('SPAN')
    })
    cleanup()
    const tree = { tree: [{ id: 'a', name: 'A', children: [] }], finished: [] }
    const read = () => mapOf(tree, { edges: [], off: null }, { states: [], root: { parent: null } })
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake(undefined, undefined, read)} />)
      const start = await found('[data-map-node="a"] [data-map-action="start"]')
      plain(start)
      expect(start.tagName).toBe('BUTTON')
      expect(start.getAttribute('aria-label')).toContain('A')
    })
  })

  test('a space that needs the person: a yellow border at every step, and a question sign whose tooltip says so and whose press goes there', async () => {
    const spaces = fake()
    await sized(1200, 800, async () => {
      render(<Screen host={host({ space: ['build'] })} spaces={spaces} />)
      await waitFor(() => node('build/api'))
      expect(node('build/api').getAttribute('data-map-tone')).toBe('you')
      expect(node('build/api').className).toContain('border-warning')
      const sign = node('build/api').querySelector('[data-map-needs]') as HTMLElement
      expect(sign.getAttribute('aria-label')).toBe('Needs your answer: Waits for your answer.. Goes to API.')
      for (const token of CONTROL.split(/\s+/)) expect(sign.className.split(/\s+/)).toContain(token)
      act(() => sign.focus())
      await waitFor(() => expect(document.querySelector('[data-map-needs-tip="build/api"]')?.textContent).toBe('Needs your answer: Waits for your answer.'))
      fireEvent.click(sign)
      await waitFor(() => expect(spaces.calls.opened).toEqual([['build', 'api']]))
      /* Only there: the blocked UI keeps its red border and its lock. */
      expect(node('build/ui').querySelector('[data-map-needs]')).toBeNull()
      expect(node('build/ui').getAttribute('data-map-tone')).toBe('blocked')
    })
    cleanup()
    await sized(170, 170, async () => {
      render(<Screen host={host({ space: ['build'] })} spaces={fake()} />)
      await waitFor(() => node('build/api'))
      expect(document.querySelector('[data-map-canvas]')!.getAttribute('data-map-step')).toBe('minimal')
      expect(node('build/api').className).toContain('border-warning')
    })
  })

  test('nothing frames the Map: the page fills the frame, and the first thing in it has no border, padding or background of its own', async () => {
    for (const view of ['canvas', 'list'] as const) {
      await sized(1200, 800, async () => {
        render(<Screen host={host()} spaces={fake()} view={view} />)
        await waitFor(() => node('ship'))
        const page = document.querySelector('[data-map-page]') as HTMLElement
        expect(page.className).toContain('h-full')
        expect(page.className).not.toMatch(/(^|\s)(border|rounded|p-|px-|py-|bg-|shadow)/)
        for (let at: HTMLElement | null = node('ship').parentElement; at && at !== page; at = at.parentElement) {
          if (at.closest('[data-map-list]') && at.matches('[data-map-list], [data-map-list] *')) continue
          expect(`${at.className}`).not.toMatch(/(^|\s)(border|border-dashed|rounded-(md|lg|xl)|bg-card|shadow)(\s|$)/)
        }
      })
      cleanup()
    }
  })

  test('a smaller one: compact nodes — name, border, lock or Start, and what they hold as a count whose tooltip lists it', async () => {
    await sized(600, 400, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => node('ship'))
      expect(step()).toBe('compact')
      expect(node('ship').querySelector('[data-map-lock]')).not.toBeNull()
      expect(node('ship').querySelector('[data-map-under], [data-state-badge]')).toBeNull()
      /* Its kehikko chip leads the bottom row: "No kehikko" where the host sent none. */
      expect(node('ship').querySelector('[data-map-kehikko]')!.textContent).toBe('No kehikko')
      const count = await found('[data-map-node="build"] [data-map-held-count]')
      expect(count.textContent).toBe('3')
      expect(count.getAttribute('aria-label')).toBe('Holds 3: Pull request #41, open, CI failed, changes requested: API: first endpoints; Issue #12, open: Build the API; Issue #9, closed: Pick the stack')
      act(() => count.focus())
      await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toContain('Holds 3: Pull request #41'))
      /* The whole sentence is still the node's name. */
      expect(node('ship').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toContain('Ship, Blocked, Waits for Build.')
    })
  })

  test('a node with room shows its summary under its name, smaller and muted; one with none says “No summary”, a press that opens its Summary editor', async () => {
    for (const [width, height, at] of [
      [1200, 800, 'full'],
      [300, 500, 'compact'],
    ] as const) {
      const spaces = fake()
      await sized(width, height, async () => {
        render(<Screen host={host()} spaces={spaces} />)
        await waitFor(() => node('build'))
        expect(step()).toBe(at)
        const summary = node('build').querySelector('[data-map-summary="build"]') as HTMLElement
        expect(summary.textContent).toBe('The API and its pages, ready to ship')
        expect(summary.className).toContain('text-muted-foreground')
        expect(summary.className).toContain('truncate')
        expect(parseFloat(summary.style.fontSize)).toBeLessThan(parseFloat((node('build').querySelector('[data-map-name]') as HTMLElement).style.fontSize))
        expect(node('build').querySelector('[data-map-no-summary]')).toBeNull()
        /* Whole in the name's tooltip. */
        act(() => (node('build').querySelector('[data-map-open-menu]') as HTMLElement).focus())
        await waitFor(() => expect(document.querySelector('[data-map-node-tip="build"]')?.textContent).toBe('Build: The API and its pages, ready to ship'))
        const none = node('ship').querySelector('[data-map-no-summary="ship"]') as HTMLButtonElement
        expect(none.textContent).toBe('No summary')
        expect(none.tagName).toBe('BUTTON')
        expect(none.className).toContain('italic')
        expect(none.className).toContain('text-muted-foreground')
        expect(none.getAttribute('aria-label')).toBe('No summary. Say what Ship provides')
        fireEvent.click(none)
        const field = (await found('[data-map-node-menu="ship"] [data-map-summary-field="ship"]')) as HTMLTextAreaElement
        await waitFor(() => expect(document.activeElement).toBe(field))
        fireEvent.change(field, { target: { value: 'Puts the release out' } })
        fireEvent.keyDown(field, { key: 'Enter' })
        await waitFor(() => expect(spaces.calls.described).toEqual([['ship', 'Puts the release out']]))
        /* Opened from its name again: the tiles, not the editor. */
        await waitFor(() => gone('[data-map-node-menu]'))
        enter(node('ship').querySelector('[data-map-open-menu]')!)
        await found('[data-map-node-menu="ship"] [data-map-tile="open"]')
        expect(document.querySelector('[data-map-summary-field]')).toBeNull()
      })
      cleanup()
    }
  })

  test('the list view says “No summary” too, and its press opens the Summary editor', async () => {
    render(<Screen host={host()} spaces={fake()} view="list" />)
    await waitFor(() => node('ship'))
    expect(node('build').querySelector('[data-map-no-summary]')).toBeNull()
    fireEvent.click(node('ship').querySelector('[data-map-no-summary="ship"]')!)
    await found('[data-map-node-menu="ship"] [data-map-summary-field="ship"]')
  })

  test('smaller still: minimal tiles with their state’s icon and their name, never an initial; the whole sentence in the tooltip, still opening the menu', async () => {
    await sized(240, 240, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => node('ship'))
      expect(step()).toBe('minimal')
      const tile = node('ship').querySelector('[data-map-open-menu]') as HTMLElement
      expect(tile.textContent).toBe('Ship')
      expect(tile.querySelector('[data-map-name]')!.className).toContain('line-clamp-2')
      expect(tile.querySelector('[data-map-state-icon]')!.getAttribute('data-map-state-icon')).toBe('blocked')
      expect(tile.getAttribute('aria-label')).toContain('Ship, Blocked')
      expect(node('ship').getAttribute('data-map-tone')).toBe('blocked')
      /* Ship has no summary: a small pen beside its icon, said in its tooltip and its name; Build has one, and no pen. */
      expect(tile.querySelector('[data-map-no-summary-mark="ship"]')).not.toBeNull()
      expect(tile.getAttribute('aria-label')).toContain('No summary yet. No kehikko. Opens its menu')
      expect(node('build').querySelector('[data-map-no-summary-mark]')).toBeNull()
      /* No summary line and no kehikko chip on a tile: its tooltip says both. */
      expect(document.querySelector('[data-map-no-summary], [data-map-kehikko]')).toBeNull()
      act(() => tile.focus())
      await waitFor(() => expect(document.querySelector('[data-map-node-tip="ship"]')?.textContent).toBe('Ship, Blocked, Waits for Build., no sub-spaces. No summary yet. No kehikko'))
      enter(tile)
      await waitFor(() => document.querySelector('[data-map-node-menu="ship"]'))
      /* Lines keep their words in their names; no marks to crowd the tiles. */
      expect(document.querySelectorAll('[data-map-edge] svg')).toHaveLength(0)
      expect(edgeBy('Ship waits for Build')).toBeDefined()
    })
  })

  test('ten unlinked sub-spaces, as the person met them: a grid of named nodes at every size they have, never a letter', async () => {
    const names = ['Host', 'Protocol', 'Desktop', 'Agent modules', 'Map', 'Queue', 'Journeys', 'Paper', 'Other modules', 'Issue intake']
    const tree = names.map((name) => ({ id: name.toLowerCase().replace(' ', '-'), name, children: [] }))
    const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null }))
    const ten = () => mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
    for (const [width, height] of [
      [1200, 800],
      [600, 400],
      [380, 640],
      [280, 640],
      [280, 400],
    ] as const) {
      await sized(width, height, async () => {
        render(<Screen host={host()} spaces={fake(undefined, undefined, ten)} />)
        await waitFor(() => node('issue-intake'))
        expect(document.querySelector('[data-map-button]')).toBeNull()
        /* Every node says its whole name (cut only by its box, whole in its tooltip), never one letter. */
        expect(tree.map((one) => node(one.id).querySelector('[data-map-name]')?.textContent)).toEqual(names)
        /* Laid out as a grid: more than one row, and more than one column where two fit. */
        const at = tree.map((one) => node(one.id).closest('.react-flow__node') as HTMLElement).map((one) => one.style.transform)
        expect(new Set(at.map((one) => one.match(/,\s*([\d.]+)px/)?.[1])).size).toBeGreaterThan(1)
      })
      cleanup()
    }
  })

  test('too small for even minimal tiles: one button with the counts, whose press asks Kehikot to show the Map large', async () => {
    const asked: [string, unknown][] = []
    const request = ((method: string, params?: unknown) => (asked.push([method, params]), Promise.resolve({}))) as Host['request']
    await sized(80, 80, async () => {
      render(<Screen host={host({ request })} spaces={fake()} />)
      const press = await found('[data-map-button]')
      expect(document.querySelector('[data-map-canvas]')).toBeNull()
      expect(keys('[data-map-count]', 'data-map-count')).toEqual(['you', 'stalled', 'blocked', 'working', 'paused', 'ready', 'done'])
      expect([...document.querySelectorAll('[data-map-count]')].map((one) => one.textContent)).toEqual(['0', '0', '1', '1', '0', '0', '1'])
      expect(press.getAttribute('aria-label')).toBe('The Map of Root: 0 need you, 0 stalled, 1 blocked, 1 working, 0 paused, 0 ready, 1 done. Shows it large.')
      act(() => press.focus())
      await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe('0 need you, 0 stalled, 1 blocked, 1 working, 0 paused, 0 ready, 1 done'))
      fireEvent.click(press)
      await waitFor(() => expect(asked).toEqual([['view.expand', { expand: true }]]))
    })
    cleanup()
    /* Inside Build, API needs the person: counted first, in the warning colour. (Its two tiles still fit 80 px.) */
    await sized(48, 48, async () => {
      render(<Screen host={host({ space: ['build'] })} spaces={fake()} />)
      await found('[data-map-button]')
      expect([...document.querySelectorAll('[data-map-count]')].map((one) => one.textContent)).toEqual(['1', '0', '1', '0', '0', '0', '0'])
      expect(document.querySelector('[data-map-count="you"] span')!.className).toContain('bg-warning')
    })
  })

  test('a host that cannot show it large: the button says why', async () => {
    await sized(80, 80, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      fireEvent.click(await found('[data-map-button]'))
      await waitFor(() => expect(said()?.textContent).toContain('show the Map large'))
    })
  })
})

describe('Jalez/kehikko#672: a parent at work', () => {
  test('in P’s Map, with only P’s conversation at work, A is not drawn working: no working border, and Start shows', async () => {
    const tree = { tree: [{ id: 'p', name: 'P', children: [{ id: 'a', name: 'A', children: [] }] }], finished: [] }
    const row = (space: string[], state: 'working' | 'idle') => ({ space, state, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null })
    const read = () => mapOf(tree, { edges: [], off: null }, { states: [row(['p'], 'working'), row(['p', 'a'], 'idle')], root: { parent: null } })
    render(<Screen host={host({ space: ['p'] })} spaces={fake(undefined, undefined, read)} />)
    await waitFor(() => node('p/a'))
    expect(node('p/a').getAttribute('data-state')).toBe('idle')
    expect(node('p/a').getAttribute('data-map-tone')).toBe('ready')
    expect(node('p/a').querySelector('[data-map-action="start"]')).not.toBeNull()
  })
})

describe('what each node holds of the trackers', () => {
  test('each node shown is asked for with its space; each item is one compact row of icons and its number, said whole in its name, the most pressing first', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => expect(document.querySelector('[data-map-held="build"]')).not.toBeNull())
    expect(spaces.calls.held.at(-1)).toEqual([['design'], ['build'], ['ship']])
    const build = within(node('build')).getByRole('list', { name: 'What Build holds' })
    const chips = [...build.querySelectorAll('[data-map-held-item]')]
    expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual(['Pull request #41, open, CI failed, changes requested: API: first endpoints', 'Issue #12, open: Build the API'])
    /* No words on the node: the number, and icons for kind and state, CI and review. */
    expect(chips.map((chip) => chip.textContent)).toEqual(['#41', '#12'])
    expect(chips[0]!.querySelectorAll('svg')).toHaveLength(3)
    expect(chips[0]!.querySelector('[data-pipeline="failed"]')).not.toBeNull()
    expect(chips[0]!.querySelector('[data-review="changes-requested"]')).not.toBeNull()
    /* One row, never wrapped, in the node's small type (`TEXT.full.small`, 13 px in flow). */
    expect(build.className).not.toContain('flex-wrap')
    expect(node('build').style.fontSize).toBe('13px')
    /* "+1", its name and tooltip listing what it leaves out. */
    const more = build.querySelector('[data-map-held-more]') as HTMLElement
    expect(more.textContent).toBe('+1')
    expect(more.getAttribute('aria-label')).toBe('And 1 more: Issue #9, closed: Pick the stack')
    act(() => more.focus())
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toContain('Issue #9, closed: Pick the stack'))
    act(() => more.blur())
    /* An item's tooltip says it whole. */
    act(() => (chips[0] as HTMLElement).focus())
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toContain('Pull request #41, open, CI failed, changes requested'))
    expect(within(node('ship')).getByLabelText('Merge request !56, draft, CI running: Release script')).toBeDefined()
  })

  test('the list view draws the same chips', async () => {
    render(<Screen host={host()} spaces={fake()} view="list" />)
    await waitFor(() => expect(document.querySelector('[data-map-held="ship"]')).not.toBeNull())
    expect(document.querySelector('[data-map-held="design"] [data-map-held-item="#3"]')?.getAttribute('data-standing')).toBe('closed')
  })

  test('asked again when the host’s tracker reading moves, and not otherwise', async () => {
    const spaces = fake()
    const { rerender } = render(<Screen host={host({ trackerAt: 'a' })} spaces={spaces} />)
    await waitFor(() => expect(spaces.calls.held.length).toBe(1))
    rerender(<Screen host={host({ trackerAt: 'a', project: 'Thesis' })} spaces={spaces} />)
    rerender(<Screen host={host({ trackerAt: 'b' })} spaces={spaces} />)
    await waitFor(() => expect(spaces.calls.held.length).toBe(2))
  })

  test('a node whose space holds nothing, or whose read failed, draws no chips; the Map still draws', async () => {
    const spaces = { ...fake(), held: () => Promise.reject(new Error('the host refused')) }
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    expect(document.querySelector('[data-map-held]')).toBeNull()
    expect(document.querySelector('[data-map-said]')).toBeNull()
  })
})

describe('run from the Map', () => {
  /** Build idle, so it can be started; the rest as in the fixture. */
  function startable(call: ServicesCallResult = ASKED) {
    const spaces = fake(undefined, call)
    let state: 'idle' | 'working' = 'idle'
    spaces.read = (space) => {
      spaces.calls.reads.push([...space])
      return Promise.resolve(mapOf(TREE, LINKS, { ...STATES, states: STATES.states.map((row) => (row.space.join('/') === 'build' ? { ...row, state, why: state === 'working' ? 'A conversation is working.' : '' } : row)) }))
    }
    return { spaces, work: () => (state = 'working') }
  }

  test('Start on a node asks Kehikot to start work in that space, on the person’s press; the dialog is said', async () => {
    const { spaces } = startable()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    expect(spaces.calls.started).toEqual([])
    fireEvent.click(button('build', 'Start agent work in Build'))
    await waitFor(() => expect(spaces.calls.started).toEqual([['build']]))
    await waitFor(() => expect(said()?.textContent).toBe('Choose the agent and confirm in Kehikot’s dialog.'))
  })

  test('once the work Map started runs, the node offers Stop; the note goes with the old state', async () => {
    const { spaces, work } = startable()
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    fireEvent.click(button('build', 'Start agent work in Build'))
    await waitFor(() => said())
    work()
    rerender(<Screen host={host({ spacesStamp: 'spaces 2' })} spaces={spaces} />)
    await waitFor(() => button('build', 'Stop the work Map started in Build'))
    expect(said()).toBeNull()
    fireEvent.click(button('build', 'Stop the work Map started in Build'))
    await waitFor(() => expect(spaces.calls.stopped).toEqual([['build']]))
  })

  test('work Map did not start shows Open, not Stop; a blocked or done space only opens', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('build'))
    expect(within(node('build')).queryByRole('button', { name: /^Stop/ })).toBeNull()
    expect(within(node('build')).queryByRole('button', { name: /^Start/ })).toBeNull()
    for (const key of ['ship', 'design']) expect([...node(key).querySelectorAll('[data-map-action]')].map((one) => one.getAttribute('data-map-action'))).toEqual(['open'])
  })

  test('a start nothing can do says what to do, in one line', async () => {
    const { spaces } = startable({ outcome: 'unavailable', why: 'Nothing on this computer that is in use provides that.', answer: null })
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    fireEvent.click(button('build', 'Start agent work in Build'))
    await waitFor(() => expect(said()?.getAttribute('role')).toBe('alert'))
    expect(said()!.textContent).toBe('No agent is in use here to start it. Put an agent module on this kehikko, then press Start again.')
  })

  test('Open is the person’s own press, with the space', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('ship'))
    fireEvent.click(button('ship', 'Open Ship on its kehikko. No kehikko yet.'))
    await waitFor(() => expect(spaces.calls.opened).toEqual([['ship']]))
  })
})

describe('reading: news-driven, one at a time, and a failure says what to do', () => {
  test('re-reads when the host says the spaces changed, and not otherwise', async () => {
    const spaces = fake()
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    const before = spaces.calls.reads.length
    rerender(<Screen host={host()} spaces={spaces} />)
    rerender(<Screen host={host({ spacesStamp: 'spaces * 2026-12-08T10:00:00Z' })} spaces={spaces} />)
    await waitFor(() => expect(spaces.calls.reads.length).toBe(before + 1))
  })

  test('news while a read is out asks for ONE more read after it, never a pile', async () => {
    const spaces = fake()
    const answers: (() => void)[] = []
    let out = 0
    let most = 0
    spaces.read = (space) => {
      spaces.calls.reads.push([...space])
      out += 1
      most = Math.max(most, out)
      return new Promise((resolve) => answers.push(() => (out -= 1, resolve(mapOf(TREE, LINKS, STATES)))))
    }
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => expect(answers.length).toBe(1))
    for (let n = 1; n <= 5; n += 1) rerender(<Screen host={host({ spacesStamp: `spaces ${n}` })} spaces={spaces} />)
    await act(async () => answers.shift()!())
    await waitFor(() => expect(answers.length).toBe(1))
    await act(async () => answers.shift()!())
    await waitFor(() => node('design'))
    expect(spaces.calls.reads.length).toBe(2)
    expect(most).toBe(1)
  })

  test('a read that timed out says Kehikot is busy, quietly, with Retry, and keeps the Map it had', async () => {
    const spaces = fake()
    let fail = false
    spaces.read = (space) => (spaces.calls.reads.push([...space]), fail ? Promise.reject(new HostRefused({ reason: 'silent', error: 'The host was asked spaces.states and had not answered 12 seconds later.' })) : Promise.resolve(mapOf(TREE, LINKS, STATES)))
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    fail = true
    rerender(<Screen host={host({ spacesStamp: 'spaces 2' })} spaces={spaces} />)
    await waitFor(() => document.querySelector('[data-map-read-failed]'))
    const failed = document.querySelector('[data-map-read-failed]') as HTMLElement
    expect(failed.textContent).toContain('Kehikot is busy and didn’t answer; the map will update when it does.')
    expect(failed.textContent).not.toMatch(/spaces\.(states|tree)|seconds/)
    /* The Map it had is still there, so the line is a note, not an alarm. */
    expect(failed.getAttribute('role')).toBe('status')
    expect(node('design')).not.toBeNull()
    fail = false
    fireEvent.click(within(failed).getByRole('button', { name: 'Retry' }))
    await waitFor(() => gone('[data-map-read-failed]'))
  })

  test('a slow re-read keeps the Map with a quiet “Updating…”, never an error', async () => {
    const spaces = fake()
    let slow = false
    spaces.read = (space) => (spaces.calls.reads.push([...space]), new Promise((resolve) => setTimeout(() => resolve(mapOf(TREE, LINKS, STATES)), slow ? 1800 : 0)))
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    slow = true
    rerender(<Screen host={host({ spacesStamp: 'spaces 2' })} spaces={spaces} />)
    await waitFor(() => document.querySelector('[data-map-updating]'), { timeout: 1700 })
    expect(document.querySelector('[role="alert"]')).toBeNull()
    expect(node('design')).not.toBeNull()
    await waitFor(() => gone('[data-map-updating]'), { timeout: 1000 })
  })

  test('links that do not read say what that means', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE, { edges: [], off: 'space-links.json is not valid JSON; fix or remove it' }, STATES))
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => document.querySelector('[data-map-links-off]'))
    expect(document.querySelector('[data-map-links-off]')!.textContent).toBe('The links of this project cannot be read, so no order is shown. space-links.json is not valid JSON; fix or remove it.')
  })
})

describe('no blank Map, and the rest', () => {
  test('a space with no sub-spaces is one line and the next step, nothing else, at any depth', async () => {
    for (const space of [['ship'], ['build', 'api']]) {
      const { unmount } = render(<Screen host={host({ space })} spaces={fake()} />)
      await waitFor(() => document.querySelector('[data-map-next-step="empty"]'))
      const name = space.length === 1 ? 'Ship' : 'API'
      expect(document.querySelector('[data-map-next-step="empty"]')!.textContent).toBe(`${name} has no sub-spaces yet. Ask an agent to plan them with /kehikko-spaces (or $kehikko-spaces).`)
      expect(document.querySelector('[data-map-node], [data-map-legend], [data-map-canvas], [data-map-list]')).toBeNull()
      expect(document.querySelector('section')!.textContent).toBe(document.querySelector('[data-map-next-step="empty"]')!.textContent)
      unmount()
    }
  })

  test('the next step spells the command the way the kehikko’s agent runs skills', async () => {
    render(<Screen host={host({ space: ['ship'], agent: { name: 'Codex', skillPrefix: '$' } })} spaces={fake()} />)
    await waitFor(() => document.querySelector('[data-map-next-step="empty"]'))
    expect(document.querySelector('[data-map-next-step="empty"]')!.textContent).toBe('Ship has no sub-spaces yet. Ask Codex to plan them with $kehikko-spaces.')
  })

  test('sub-spaces with no links: one line on how to link them, above the nodes', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, unlinkedRead)} />)
    await waitFor(() => node('h'))
    const line = document.querySelector('[data-map-next-step="unlinked"]') as HTMLElement
    expect(line.textContent).toBe('No links yet. Drag from one space to another to link them, or ask an agent to order them with /kehikko-spaces (or $kehikko-spaces).')
    expect(line.compareDocumentPosition(node('a')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.body.textContent).not.toContain('Nobody is on it')
    expect(node('a').querySelector('[data-state-badge]')!.textContent).toBe('Not started')
    expect(within(node('a')).getByRole('button', { name: 'Start agent work in Step A' })).toBeDefined()
  })

  test('one sub-space alone has nothing to link: no line about linking', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, () => mapOf({ tree: [{ id: 'x', name: 'X', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }))} />)
    await waitFor(() => node('x'))
    expect(document.querySelector('[data-map-next-step]')).toBeNull()
  })

  test('only real sub-spaces are nodes: a plan’s step with no space is not', async () => {
    render(<Screen host={host({ space: ['build'] })} spaces={fake(undefined, undefined, () => mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))} />)
    await waitFor(() => node('build/api'))
    expect(keys('[data-map-node]', 'data-map-node')).toEqual(['build/api', 'build/ui'])
    expect(document.body.textContent).not.toContain('Write the docs')
  })

  test('Not done hides the done sub-spaces and their lines', async () => {
    render(<Screen host={host()} spaces={fake()} showing="not-done" />)
    await waitFor(() => node('build'))
    expect(node('design')).toBeNull()
    await waitFor(() => expect(document.querySelectorAll('[data-map-edge]')).toHaveLength(1))
  })

  test('a name is drawn as text, never as markup', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, () => mapOf({ tree: [{ id: 'x', name: '<b>bold</b>', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }))} />)
    await waitFor(() => screen.getByText('<b>bold</b>'))
  })

  test('each not-ready moment is the shared cover', () => {
    for (const [where, state] of [['listening', 'waiting'], ['unhosted', 'unhosted'], ['hosted', 'no-project']] as const) {
      const { container } = render(<Screen host={host({ projectPath: null, project: null, where })} spaces={fake()} />)
      expect(container.querySelector('[data-cover]')?.getAttribute('data-cover')).toBe(state)
      cleanup()
    }
  })

  test('alone, or on a host that draws no header, the page draws its own header; else the host does', async () => {
    render(<Screen host={host({ where: 'unhosted' })} spaces={fake()} />)
    expect(screen.getByRole('button', { name: /^Menu/ })).toBeDefined()
    cleanup()
    render(<Screen host={host({ drawsHeader: false })} spaces={fake()} />)
    expect(screen.getByRole('button', { name: /^Menu/ })).toBeDefined()
    cleanup()
    render(<Screen host={host({ drawsHeader: true })} spaces={fake()} />)
    expect(screen.queryByRole('button', { name: /^Menu/ })).toBeNull()
    await act(async () => {})
  })
})

describe('runs at work and waiting, marked on the Map (spaces.runs, 2.161.0)', () => {
  const BY = { module: null, session: null, space: null, name: '' }
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
  /* Build's conversation works; a start of Ship waits 2nd in Root's queue, for room. */
  const RUNS = (): SpacesRunsResult => ({
    runs: [{ id: 'r1', space: ['build'], title: 'Build the API', module: 'kehikot.claude', session: '4f2a91c0d3e5', since: ago(12), by: BY }],
    waiting: [{ id: 'w1', space: ['ship'], title: 'Ship the beta', queue: [], place: 2, since: ago(3), waits: { limit: 'at-work', count: 3, of: 3 }, by: BY }],
    limits: { atWork: 3, startsAnHour: 10, depth: 3, queued: 2 },
  })
  const ran = (unqueued?: SpacesUnqueueResult, read: () => MapRead = () => mapOf(TREE, LINKS, STATES)) => fake(undefined, undefined, read, undefined, RUNS, unqueued)
  const step = () => document.querySelector('[data-map-canvas]')?.getAttribute('data-map-step')
  const WORKING = 'Working: “Build the API” in Claude, session 4f2a91c0, for 12 min'
  const QUEUED = 'Queued 2nd in Root’s queue: “Ship the beta”, waits for room: 3 of 3 runs at work'

  test('full and compact: which conversation works is in the name’s tooltip; “Queued · 2nd” is on the node, its title and why in its tooltip', async () => {
    for (const [width, height, at] of [
      [1200, 800, 'full'],
      [300, 500, 'compact'],
    ] as const) {
      await sized(width, height, async () => {
        render(<Screen host={host()} spaces={ran()} />)
        await found('[data-map-queued="ship"]')
        expect(step()).toBe(at)
        const name = node('build').querySelector('[data-map-open-menu]') as HTMLElement
        expect(name.getAttribute('aria-label')).toContain(WORKING)
        act(() => name.focus())
        await waitFor(() => expect(document.querySelector('[data-map-node-tip="build"]')?.textContent).toBe(`Build: The API and its pages, ready to ship. ${WORKING}`))
        /* No mark of its own for a run at work: its moving border says it already. */
        expect(node('build').querySelector('[data-map-queued]')).toBeNull()
        const mark = node('ship').querySelector('[data-map-queued="ship"]') as HTMLElement
        /* A compact node's row has room for the place only; the words are its label and tooltip. */
        expect(mark.textContent).toBe(at === 'full' ? 'Queued · 2nd' : '2nd')
        expect(mark.getAttribute('aria-label')).toBe(`Queued · 2nd. ${QUEUED}`)
        act(() => mark.focus())
        await waitFor(() => expect(document.querySelector('[data-map-queued-tip="ship"]')?.textContent).toBe(QUEUED))
        expect(node('ship').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toContain(QUEUED)
      })
      cleanup()
    }
  })

  test('minimal: an hourglass beside the icon, and the tooltip says what waits and what works', async () => {
    await sized(240, 240, async () => {
      render(<Screen host={host()} spaces={ran()} />)
      await found('[data-map-queued-mark="ship"]')
      expect(step()).toBe('minimal')
      expect(document.querySelector('[data-map-queued]')).toBeNull()
      expect(node('build').querySelector('[data-map-queued-mark]')).toBeNull()
      act(() => (node('ship').querySelector('[data-map-open-menu]') as HTMLElement).focus())
      await waitFor(() => expect(document.querySelector('[data-map-node-tip="ship"]')?.textContent).toContain(QUEUED))
      expect(node('build').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toContain(WORKING)
    })
  })

  test('Cancel in the node menu sends spaces.unqueue on the press, and the runs are read again', async () => {
    await sized(1200, 800, async () => {
      const spaces = ran()
      render(<Screen host={host()} spaces={spaces} />)
      await found('[data-map-queued="ship"]')
      expect(spaces.calls.runs).toBe(1)
      enter(node('ship').querySelector('[data-map-open-menu]')!)
      const cancel = await found('[data-map-node-menu="ship"] [data-map-tile="cancel"]')
      expect(cancel.getAttribute('aria-disabled')).toBeNull()
      expect(cancel.getAttribute('aria-label')).toBe('Cancel. Cancel “Ship the beta”, 2nd in line to start in Ship')
      fireEvent.click(cancel)
      await waitFor(() => expect(spaces.calls.unqueued).toEqual(['w1']))
      await waitFor(() => expect(spaces.calls.runs).toBe(2))
      /* Nothing of Build waits: its Cancel is dimmed and sends nothing. */
      await waitFor(() => gone('[data-map-node-menu]'))
      enter(node('build').querySelector('[data-map-open-menu]')!)
      fireEvent.click(await found('[data-map-node-menu="build"] [data-map-tile="cancel"]'))
      expect(spaces.calls.unqueued).toEqual(['w1'])
    })
  })

  test('a Cancel the host declines says why, and reads nothing again', async () => {
    await sized(1200, 800, async () => {
      const spaces = ran({ outcome: 'declined', why: 'Only the person may cancel a start.' })
      render(<Screen host={host()} spaces={spaces} />)
      await found('[data-map-queued="ship"]')
      enter(node('ship').querySelector('[data-map-open-menu]')!)
      fireEvent.click(await found('[data-map-node-menu="ship"] [data-map-tile="cancel"]'))
      await waitFor(() => expect(said()?.textContent).toContain('Only the person may cancel a start.'))
      expect(spaces.calls.runs).toBe(1)
    })
  })

  test('read only on the host’s news of the spaces: not again on going into a space', async () => {
    await sized(1200, 800, async () => {
      const spaces = ran()
      const view = render(<Screen host={host({ spacesStamp: 's1' })} spaces={spaces} />)
      await found('[data-map-queued="ship"]')
      expect(spaces.calls.runs).toBe(1)
      fireEvent.click(node('build').querySelector('[data-map-open-menu]')!, { detail: 2 })
      await waitFor(() => node('build/api'))
      expect(spaces.calls.runs).toBe(1)
      view.rerender(<Screen host={host({ spacesStamp: 's2' })} spaces={spaces} />)
      await waitFor(() => expect(spaces.calls.runs).toBe(2))
    })
  })

  test('each section counts what runs and waits in it; a section with neither says nothing', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={ran(undefined, () => mapOf(TREE_SECTIONED, LINKS, STATES))} />)
      await found('[data-map-section-runs]')
      expect(keys('[data-map-section-runs]', 'data-map-section-runs')).toEqual(['1 running', '1 waiting'])
      expect(document.querySelector('[data-map-column-head="section:make"] [data-map-section-runs]')!.getAttribute('aria-label')).toBe('1 running')
      expect(document.querySelector('[data-map-column-head="section:release"] [data-map-section-runs]')!.getAttribute('aria-label')).toBe('1 waiting')
    })
  })

  test('a host without spaces.runs marks nothing, and the Map is drawn as before', async () => {
    await sized(1200, 800, async () => {
      const spaces = fake()
      render(<Screen host={host()} spaces={spaces} />)
      await waitFor(() => node('ship'))
      await waitFor(() => expect(spaces.calls.runs).toBe(1))
      expect(document.querySelector('[data-map-queued], [data-map-queued-mark], [data-map-section-runs]')).toBeNull()
      expect(node('build').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).not.toContain('Working:')
    })
  })
})

describe('a turn that ended is not done: paused, stalled and done each drawn their own way', () => {
  /* A space whose agent ended its turn with its work open, one done, one that stalled, one nobody started. */
  function endedRead(): MapRead {
    const tree = ['paused', 'done', 'stalled', 'fresh'].map((id) => ({ id, name: `Step ${id}`, children: [] }))
    const row = (id: string, state: 'ready' | 'done' | 'you' | 'idle', left: 'paused' | 'stalled' | null) => ({ space: [id], state, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left })
    const states = [row('paused', 'ready', 'paused'), row('done', 'done', null), row('stalled', 'you', 'stalled'), row('fresh', 'ready', null)]
    return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
  }

  test('the space whose agent ended its turn with open work is PAUSED, not green; only DONE is green', async () => {
    render(<Screen host={host()} spaces={fake(undefined, undefined, endedRead)} />)
    await waitFor(() => node('paused'))
    expect(node('paused').getAttribute('data-map-tone')).toBe('paused')
    expect(node('paused').className).not.toContain('border-success')
    expect(node('paused').className).toContain('border-muted-foreground')
    expect(node('paused').querySelector('[data-state-badge]')?.getAttribute('data-state-badge')).toBe('paused')
    expect(node('paused').textContent).toContain('Paused')
    expect(node('paused').textContent).not.toContain('Done')

    expect(node('done').getAttribute('data-map-tone')).toBe('done')
    expect(node('done').className).toContain('border-success')
    expect(node('done').textContent).toContain('Done')

    expect(node('stalled').getAttribute('data-map-tone')).toBe('stalled')
    expect(node('stalled').className).toContain('border-stalled')
    expect(node('stalled').textContent).toContain('Stalled')

    expect(node('fresh').getAttribute('data-map-tone')).toBe('ready')
    expect(node('fresh').className).not.toContain('border-success')
  })
})
