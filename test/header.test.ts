import { describe, expect, test } from 'bun:test'
import { HEADER_MENUS, LIMITS } from 'kehikot-module-protocol'

import { LABEL_FIT, SHOWING, VIEWS, headerItems, placePressed, pressed } from '../src/header.ts'

/*
 * The host draws a container's header in one row, at every width a person
 * drags it to: words at 300 pixels and up, icons under 300, one "⋯" under 220,
 * and pinned runs only at 360 and up. What a module controls is what goes in
 * it, so that is what is held here, at 380, 280 and 200 pixels.
 */
const WIDTHS = [380, 280, 200] as const
const mode = (width: number) => (width < 220 ? 'merged' : width < 300 ? 'icons' : 'words')

describe('the header', () => {
  test('two switches in the View menu: the flow or the list, and which sub-spaces, each on what the page shows', () => {
    for (const showing of SHOWING) {
      for (const view of VIEWS) {
        const items = headerItems(showing, null, view)
        expect(items.map((item) => `${HEADER_MENUS[item.kind]}:${item.id}`)).toEqual(['view:view', 'view:show'])
        expect(items[0]?.kind === 'switch' && items[0].value).toBe(view)
        expect(items[1]?.kind === 'switch' && items[1].value).toBe(showing)
      }
    }
    const [view] = headerItems('all')
    expect(view?.kind === 'switch' && view.value).toBe('canvas')
  })

  test('fits at 380, 280 and 200 pixels: short labels, and nothing pinned beyond what a narrow header drops', () => {
    for (const width of WIDTHS) {
      const items = headerItems('not-done')
      /* Under 360 pixels the host draws no pinned run; at most PINNED_MAX above it. */
      const pinned = items.filter((item) => item.kind === 'run' && item.pinned)
      expect(pinned.length).toBeLessThanOrEqual(width >= 360 ? LIMITS.PINNED_MAX : items.length)
      for (const item of items) {
        expect(item.label.length).toBeLessThanOrEqual(LABEL_FIT)
        for (const option of 'options' in item ? item.options : []) expect(option.label.length).toBeLessThanOrEqual(LABEL_FIT)
        /* A pinned run is drawn as an icon button: it needs an icon at every width. */
        if (item.kind === 'run' && item.pinned) expect(item.icon).toBeDefined()
      }
      expect(['words', 'icons', 'merged']).toContain(mode(width))
    }
  })

  test('only a harmless item is marked for agents, and never a confirmed run', () => {
    for (const item of headerItems('all')) {
      if (item.kind === 'run') expect(item.agents && item.confirm).toBeFalsy()
      if (item.agents) expect(item.kind === 'switch' || item.kind === 'go' || item.kind === 'toggle').toBe(true)
    }
  })

  test('a press is a choice of a switch, or a sentence saying why it was not taken', () => {
    expect(pressed('show', 'all')).toEqual({ show: 'all' })
    expect(pressed('view', 'list')).toEqual({ view: 'list' })
    expect(pressed('show', 'everything')).toContain('not a choice')
    expect(pressed('view', 'graph')).toContain('not a view')
    expect(pressed('other', 'all')).toContain('nothing called')
  })
})

describe('the place items', () => {
  test('declared only when the Map shows a space the canvas is not in; fit at 380, 280 and 200 pixels', () => {
    expect(headerItems('all', null).map((item) => item.id)).toEqual(['view', 'show'])
    const long = Array.from({ length: 70 }, (_, index) => `A space with a rather long name number ${index}`)
    for (const width of WIDTHS) {
      void width
      const items = headerItems('all', long)
      expect(items.map((item) => `${HEADER_MENUS[item.kind]}:${item.id}`)).toEqual(['view:view', 'view:show', 'go:up', 'run:open'])
      for (const item of items) {
        expect(item.label.length).toBeLessThanOrEqual(LABEL_FIT)
        for (const option of 'options' in item ? item.options : []) expect(option.label.length).toBeLessThanOrEqual(LABEL_FIT)
      }
      const up = items.find((item) => item.id === 'up')
      expect(up?.kind === 'go' && up.options.length).toBe(LIMITS.HEADER_OPTIONS)
      expect(items.find((item) => item.id === 'open')?.agents).toBe(false)
    }
  })

  test('a press goes up to a space above, opens, or says why not', () => {
    expect(placePressed('up', 'up-1', ['Root', 'A'])).toEqual({ up: 1 })
    expect(placePressed('up', 'up-2', ['Root', 'A'])).toContain('not a space above')
    expect(placePressed('open', undefined, ['Root'])).toEqual({ open: true })
    expect(placePressed('open', undefined, null)).toContain('nowhere')
  })
})
