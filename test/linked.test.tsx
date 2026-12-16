import { afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'

import type { ServicesCallResult } from 'kehikot-module-protocol'

import { Screen } from '../src/app.tsx'
import { LINKED_LEGEND, callSaid, flowOf, linkedHere, linkedSaid, mapOf, nodeSaid, type MapRead } from '../src/map.ts'
import type { Spaces } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'

/*
 * A linked space (protocol 2.160.0, Jalez/kehikko#675): a space shown under a parent that is not its home.
 *
 *   Root
 *   ├─ Web
 *   │  ├─ Sign in        (also under Mobile: there it is linked)
 *   │  └─ Checkout
 *   └─ Mobile
 *      └─ Push notifications
 */
const TREE = {
  tree: [
    {
      id: 'web',
      name: 'Web',
      children: [
        { id: 'signin', name: 'Sign in', alsoUnder: ['mobile'], children: [] },
        { id: 'checkout', name: 'Checkout', children: [] },
      ],
    },
    { id: 'mobile', name: 'Mobile', children: [{ id: 'push', name: 'Push notifications', children: [] }] },
  ],
  finished: [],
}
const row = (space: string[], state: 'ready' | 'idle' | 'working') => ({ space, state, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null })
const STATES = { states: [row(['web', 'signin'], 'ready'), row(['web', 'checkout'], 'idle'), row(['mobile', 'push'], 'idle')], root: { parent: null } }
const read = (): MapRead => mapOf(TREE, { edges: [], off: null }, STATES)

afterEach(cleanup)

function host(over: Partial<Host> = {}): Host {
  return {
    where: 'hosted',
    project: 'Shop',
    projectPath: '/work/shop',
    theme: 'light',
    header: () => {},
    request: () => Promise.reject(new Error('no host in a test')),
    space: ['mobile'],
    spacesStamp: '',
    agent: null,
    trackerAt: null,
    legend: false,
    showLegend: () => {},
    ...over,
  }
}

function fake(call: ServicesCallResult = { outcome: 'asked', why: '', answer: null }): Spaces & { opened: string[][]; started: string[][] } {
  const opened: string[][] = []
  const started: string[][] = []
  return {
    opened,
    started,
    read: () => Promise.resolve(read()),
    link: () => Promise.resolve({ outcome: 'changed', why: '', key: null }),
    sections: () => Promise.resolve({ outcome: 'changed', why: '', section: null, sections: [] }),
    describe: (_, summary) => Promise.resolve({ outcome: 'unchanged', why: '', summary }),
    open: (path) => (opened.push([...path]), Promise.resolve(null)),
    start: (node) => (started.push([...node.path]), Promise.resolve(call)),
    stop: () => Promise.resolve(call),
    held: () => Promise.resolve(new Map()),
    runs: () => Promise.resolve(null),
    unqueue: () => Promise.resolve({ outcome: 'unchanged', why: '' }),
  }
}

/** The module's area as the Map measures it (a test DOM lays nothing out), while `run` runs. */
async function sized(width: number, height: number, run: () => Promise<void>) {
  const was = { width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'), height: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight') }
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

const node = (key: string) => document.querySelector(`[data-map-node="${key}"]`) as HTMLElement
const step = () => document.querySelector('[data-map-canvas]')?.getAttribute('data-map-step')

describe('the rules', () => {
  test('a space is shown once under each parent: at its home as its own, under the other parent linked, with where it lives', () => {
    const map = read()
    const web = flowOf(map, ['web'])
    expect(web.nodes.map((one) => [one.key, one.linked ?? null])).toEqual([
      ['web/signin', null],
      ['web/checkout', null],
    ])
    const mobile = flowOf(map, ['mobile'])
    expect(mobile.nodes.map((one) => one.key)).toEqual(['mobile/push', 'web/signin'])
    const linked = mobile.nodes[1]!
    /* The same space: its home's key, path and state. */
    expect(linked.path).toEqual(['web', 'signin'])
    expect(linked.state).toBe('ready')
    expect(linked.linked).toEqual({ home: ['web'], homeNames: ['Web'] })
    /* In none of this parent's sections, and never at Root. */
    expect(linked.section).toBeNull()
    expect(flowOf(map, []).nodes.map((one) => one.key)).toEqual(['web', 'mobile'])
    expect(linkedHere(map.nodes, [])).toEqual([])
  })

  test('an old tree with no alsoUnder shows nothing linked', () => {
    const map = mapOf({ tree: [{ id: 'web', name: 'Web', children: [{ id: 'signin', name: 'Sign in', children: [] }] }, { id: 'mobile', name: 'Mobile', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } })
    expect(flowOf(map, ['mobile']).nodes).toEqual([])
  })

  test('its accessible name starts with where it is linked from; its marker and the legend say it in one line', () => {
    const linked = flowOf(read(), ['mobile']).nodes[1]!
    expect(nodeSaid(linked)).toMatch(/^Linked space from Web: Sign in, /)
    expect(linkedSaid(linked.linked!)).toBe('Linked from Web. It lives there; it’s shown here because it’s related.')
    expect(LINKED_LEGEND).toContain('linked space')
  })

  test('Start says who holds the space when another parent’s run already started there', () => {
    const held = 'Nothing was started: Web › Sign in is held by a run Web’s conversation started there (start 7, “Build the form”, with Claude).'
    expect(callSaid('start', { outcome: 'declined', why: held, answer: null })).toEqual({ text: `Not started. ${held}`, alert: true })
  })
})

describe('on the canvas', () => {
  test('a linked space: dashed border in its state’s colour, muted background with full-strength text, the link icon in its corner', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => node('web/signin'))
      expect(step()).toBe('full')
      const linked = node('web/signin')
      expect(linked.hasAttribute('data-map-linked-node')).toBe(true)
      expect(linked.className).toContain('border-dashed')
      expect(linked.className).toContain('bg-muted')
      expect(linked.className).toContain('text-foreground')
      expect(linked.className).not.toContain('bg-card')
      /* Its state still reads: ready, so the ready border, dashed. */
      expect(linked.getAttribute('data-map-tone')).toBe('ready')
      expect(linked.className).toContain('border-primary')
      /* Its own sibling is drawn as before. */
      expect(node('mobile/push').className).toContain('bg-card')
      expect(node('mobile/push').className).not.toContain('border-dashed')
      expect(node('mobile/push').querySelector('[data-map-linked]')).toBeNull()
      /* The name says where it is linked from first. */
      expect(linked.querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toMatch(/^Linked space from Web: Sign in/)
    })
  })

  test('the link icon’s tooltip says where it lives, and a press goes to its home parent (view.goto)', async () => {
    await sized(1200, 800, async () => {
      const spaces = fake()
      render(<Screen host={host()} spaces={spaces} />)
      await waitFor(() => node('web/signin'))
      const icon = node('web/signin').querySelector('[data-map-linked]') as HTMLElement
      expect(icon.getAttribute('aria-label')).toBe('Linked from Web. It lives there; it’s shown here because it’s related.')
      act(() => icon.focus())
      await waitFor(() => expect(document.querySelector('[data-map-linked-tip="web/signin"]')?.textContent).toBe('Linked from Web. It lives there; it’s shown here because it’s related.'))
      fireEvent.click(icon)
      await waitFor(() => expect(spaces.opened).toEqual([['web']]))
    })
  })

  test('its buttons work as everywhere: Start starts in the one space, by its home path', async () => {
    await sized(1200, 800, async () => {
      const spaces = fake()
      render(<Screen host={host()} spaces={spaces} />)
      await waitFor(() => node('web/signin'))
      fireEvent.click(node('web/signin').querySelector('[data-map-action="start"]')!)
      await waitFor(() => expect(spaces.started).toEqual([['web', 'signin']]))
    })
  })

  test('Start in a space another parent’s run holds says who holds it', async () => {
    const why = 'Nothing was started: Web › Sign in is held by a run Web’s conversation started there (start 7, “Build the form”, with Claude).'
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake({ outcome: 'declined', why, answer: null })} />)
      await waitFor(() => node('web/signin'))
      fireEvent.click(node('web/signin').querySelector('[data-map-action="start"]')!)
      await waitFor(() => expect(document.querySelector('[data-map-said]')?.textContent).toBe(`Not started. ${why}`))
    })
  })

  test('its menu offers no links or sections from here: those are at its home', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host()} spaces={fake()} />)
      await waitFor(() => node('web/signin'))
      fireEvent.keyDown(node('web/signin').querySelector('[data-map-open-menu]')!, { key: 'Enter' })
      const menu = await waitFor(() => {
        const one = document.querySelector('[data-map-node-menu="web/signin"]')
        expect(one === null).toBe(false)
        return one!
      })
      /* Its tiles (0.1.12): Waits for, Shares, Links and Section are off, and say they are changed at its home. */
      for (const id of ['waits', 'shares', 'links', 'section']) {
        const tile = menu.querySelector(`[data-map-tile="${id}"]`)!
        expect(tile.getAttribute('aria-disabled')).toBe('true')
        expect(tile.getAttribute('aria-label')).toContain('changed at its home')
      }
      expect(menu.querySelector('[data-map-tile="start"]')).not.toBeNull()
    })
  })

  test('at the compact and minimal steps the link icon stays: the one marker that never drops', async () => {
    const seen = new Set<string>()
    for (const [width, height] of [
      [420, 260],
      [360, 200],
      [300, 170],
      [240, 140],
      [200, 120],
      [160, 100],
      [130, 90],
    ] as const) {
      await sized(width, height, async () => {
        render(<Screen host={host()} spaces={fake()} />)
        await waitFor(() => node('web/signin'))
        seen.add(step() ?? '')
        expect(node('web/signin').querySelector('[data-map-linked]')).not.toBeNull()
        expect(node('web/signin').className).toContain('border-dashed')
        expect(node('web/signin').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toMatch(/^Linked space from Web/)
      }).catch((error) => {
        /* Too small for even minimal tiles: the one button, and no node to mark. */
        if (!document.querySelector('[data-map-button]')) throw error
      })
      cleanup()
    }
    expect(seen.has('compact')).toBe(true)
    expect(seen.has('minimal')).toBe(true)
  })

  test('the legend shows the linked-space marker with its one line while one is on the Map', async () => {
    await sized(1200, 800, async () => {
      render(<Screen host={host({ legend: true })} spaces={fake()} />)
      await waitFor(() => node('web/signin'))
      const line = await waitFor(() => {
        const one = document.querySelector('[data-map-legend-linked]')
        expect(one === null).toBe(false)
        return one!
      })
      expect(line.textContent).toBe(LINKED_LEGEND)
    })
    cleanup()
    await sized(1200, 800, async () => {
      render(<Screen host={host({ legend: true, space: ['web'] })} spaces={fake()} />)
      await waitFor(() => node('web/signin'))
      expect(document.querySelector('[data-map-legend-linked]')).toBeNull()
    })
  })
})

describe('in the list view', () => {
  test('the same marker, the same words, the same press', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} view="list" />)
    await waitFor(() => node('web/signin'))
    expect(node('web/signin').className).toContain('border-dashed')
    expect(node('web/signin').className).toContain('bg-muted')
    expect(node('web/signin').querySelector('[data-map-open-menu]')!.getAttribute('aria-label')).toMatch(/^Linked space from Web: Sign in/)
    expect(document.querySelector('[data-map-legend-linked]')?.textContent).toBe(LINKED_LEGEND)
    fireEvent.click(node('web/signin').querySelector('[data-map-linked]')!)
    await waitFor(() => expect(spaces.opened).toEqual([['web']]))
  })
})
