import { describe, expect, test } from 'bun:test'

import { FIT_ROOM, LEGIBLE_ZOOM, SIZE, STEPS, TEXT, TEXT_FLOOR, columnsLayoutOf, fitOf, gridOf, layoutOf, roomOf, zoomFloorOf, type Area, type Fit } from '../src/layout.ts'
import { drawnEdges, flowOf, flowOrder, mapOf } from '../src/map.ts'
import { columnsOf } from '../src/sections.ts'
import { LINKS, STATES, TREE, TREE_SECTIONED, catalog } from './fixture.ts'

/** The catalog of #10 (a branch), the fixture at Root (a chain), and Root in sections, as the Map draws them. */
function drawn(which: 'catalog' | 'root' | 'sections') {
  const flow = which === 'catalog' ? flowOf(catalog(), ['catalog']) : flowOf(mapOf(which === 'sections' ? TREE_SECTIONED : TREE, LINKS, STATES), [])
  const lines = drawnEdges(flow.nodes, flow.edges)
  const nodes = flowOrder(flow.nodes, lines).map((one) => one.node)
  return { nodes, lines, columns: columnsOf(nodes, flow.sections) }
}

/** Every node, and every column's header, drawn inside the area where the viewport puts them. */
function inside(fit: Fit, area: Area): string[] {
  const { zoom, x, y } = fit.viewport
  const size = SIZE[fit.step]
  const boxes = [
    ...[...fit.layout.nodes].map(([key, at]) => [key, at.x, at.y, size.width, size.height] as const),
    ...fit.layout.columns.map((column) => [`column ${column.key}`, column.x, column.y, column.width, 1] as const),
  ]
  return boxes.flatMap(([key, left, top, width, height]) => {
    const [l, t, r, b] = [x + left * zoom, y + top * zoom, x + (left + width) * zoom, y + (top + height) * zoom]
    return l >= -0.5 && t >= -0.5 && r <= area.width + 0.5 && b <= area.height + 0.5 ? [] : [`${key} at ${l},${t}–${r},${b} outside ${area.width}×${area.height}`]
  })
}

const AREAS: Area[] = [
  { width: 1200, height: 800 },
  { width: 600, height: 400 },
  { width: 300, height: 600 },
  { width: 380, height: 640 },
  { width: 200, height: 200 },
  { width: 160, height: 160 },
]

describe('the Map always fits: every node in view, never smaller than legible, never moved by the person', () => {
  for (const which of ['catalog', 'root', 'sections'] as const) {
    for (const area of AREAS) {
      test(`${which} in ${area.width}×${area.height}: the viewport holds every node and column, at a legible zoom no more than 1`, () => {
        const { nodes, lines, columns } = drawn(which)
        const fit = fitOf(nodes, lines, columns, area)
        if (!fit) return
        expect(inside(fit, area)).toEqual([])
        expect(fit.viewport.zoom).toBeGreaterThanOrEqual(zoomFloorOf(fit.step) - 1e-9)
        expect(fit.viewport.zoom).toBeLessThanOrEqual(1)
        expect(fit.layout.nodes.size).toBe(nodes.length)
      })

      test(`${which} in ${area.width}×${area.height}: no words on screen below their floor (name 14 full, 12 compact; the rest 11)`, () => {
        const { nodes, lines, columns } = drawn(which)
        const fit = fitOf(nodes, lines, columns, area)
        if (!fit) return
        const { zoom } = fit.viewport
        expect(TEXT[fit.step].name * zoom).toBeGreaterThanOrEqual(TEXT_FLOOR[fit.step].name - 1e-9)
        expect(TEXT[fit.step].small * zoom).toBeGreaterThanOrEqual(TEXT_FLOOR[fit.step].small - 1e-9)
      })
    }
  }

  test('a wide area runs left to right and a tall one top down; columns always top down', () => {
    const { nodes, lines } = drawn('root')
    expect(fitOf(nodes, lines, null, { width: 1200, height: 800 })!.layout.direction).toBe('LR')
    expect(fitOf(nodes, lines, null, { width: 300, height: 900 })!.layout.direction).toBe('TB')
    const sectioned = drawn('sections')
    expect(fitOf(sectioned.nodes, sectioned.lines, sectioned.columns, { width: 1200, height: 400 })!.layout.direction).toBe('TB')
  })

  test('each step begins exactly where the one before stops being legible, and below minimal there is only the button', () => {
    const { nodes, lines } = drawn('root')
    /* A tall area, so only the width decides: the Map runs top down, one node wide. */
    const height = 4000
    for (const [index, step] of STEPS.entries()) {
      /* The narrowest area whose width, less its room, holds this step's Map at its floor. */
      const need = layoutOf(nodes, lines, 'TB', step).width * zoomFloorOf(step)
      let width = 1
      while (width - roomOf({ width, height }) < need) width += 1
      expect(fitOf(nodes, lines, null, { width, height })!.step).toBe(step)
      const below = fitOf(nodes, lines, null, { width: width - 1, height })
      expect(below?.step ?? 'button').toBe(STEPS[index + 1] ?? 'button')
    }
  })

  test('a module too small for minimal nodes is the button; one not measured yet gets the full Map at 1', () => {
    const { nodes, lines, columns } = drawn('catalog')
    /* Minimal tiles carry their names now (0.1.11), so they need more room than the initials did. */
    expect(fitOf(nodes, lines, columns, { width: 260, height: 260 })!.step).toBe('minimal')
    expect(fitOf(nodes, lines, columns, { width: 230, height: 230 })).toBeNull()
    const unmeasured = fitOf(nodes, lines, columns, { width: 0, height: 0 })!
    expect([unmeasured.step, unmeasured.viewport.zoom]).toEqual(['full', 1])
  })

  test('ten unlinked sub-spaces fill the area as a grid of named nodes at the sizes the person has; the button only when tiny', () => {
    const ten = ['Host', 'Protocol', 'Desktop', 'Agent modules', 'Map', 'Queue', 'Journeys', 'Paper', 'Other modules', 'Issue intake'].map((name) => ({ key: name }))
    const grid = (area: Area) => {
      const fit = fitOf(ten, [], null, area)!
      const ys = new Set([...fit.layout.nodes.values()].map((at) => at.y))
      const xs = new Set([...fit.layout.nodes.values()].map((at) => at.x))
      expect(inside(fit, area)).toEqual([])
      return { step: fit.step, columns: xs.size, rows: ys.size, zoom: fit.viewport.zoom }
    }
    /* Never one long row or column: several rows and columns, at a step whose words are at their floor or above. */
    expect(grid({ width: 380, height: 640 })).toMatchObject({ step: 'compact', columns: 2, rows: 5 })
    expect(grid({ width: 600, height: 400 })).toMatchObject({ step: 'compact', columns: 3, rows: 4 })
    /* Narrow and tall: one column of named tiles down the height (two would have to be drawn smaller). */
    expect(grid({ width: 280, height: 640 })).toMatchObject({ step: 'minimal', columns: 1, rows: 10, zoom: 1 })
    expect(grid({ width: 280, height: 400 })).toMatchObject({ step: 'minimal', columns: 2, rows: 5 })
    expect(grid({ width: 1200, height: 800 })).toMatchObject({ step: 'full', columns: 4, rows: 3, zoom: 1 })
    for (const area of [{ width: 380, height: 640 }, { width: 600, height: 400 }, { width: 280, height: 640 }]) expect(grid(area).zoom).toBeGreaterThanOrEqual(zoomFloorOf(grid(area).step))
    /* Too small for ten named tiles: the one button. One sub-space alone is a named tile down to a small module. */
    expect(fitOf(ten, [], null, { width: 120, height: 120 })).toBeNull()
    expect(fitOf(ten.slice(0, 1), [], null, { width: 140, height: 80 })!.step).toBe('minimal')
    expect(fitOf(ten.slice(0, 1), [], null, { width: 100, height: 60 })).toBeNull()
    /* A grid, row by row in the order given. */
    expect([...gridOf(ten.slice(0, 5), 2, 'minimal').nodes.values()].map((at) => [at.x, at.y])).toEqual([
      [4, 4],
      [124, 4],
      [4, 52],
      [124, 52],
      [4, 100],
    ])
  })

  test('sections that do not fit side by side wrap into bands, so a narrow module still has named nodes, not the button', () => {
    const { nodes, lines, columns } = drawn('sections')
    const wide = fitOf(nodes, lines, columns, { width: 1200, height: 800 })!
    expect(new Set(wide.layout.columns.map((column) => column.y)).size).toBe(1)
    for (const area of [{ width: 380, height: 640 }, { width: 280, height: 640 }]) {
      const fit = fitOf(nodes, lines, columns, area)!
      expect(new Set(fit.layout.columns.map((column) => column.y)).size).toBeGreaterThan(1)
      expect(inside(fit, area)).toEqual([])
      /* Every line between two columns is still laid out. */
      expect(fit.layout.lines.size).toBe(wide.layout.lines.size)
    }
  })

  test('the Map stays below the band its notes and buttons float in', () => {
    const { nodes, lines } = drawn('root')
    const area = { width: 300, height: 600 }
    const fit = fitOf(nodes, lines, null, area, 90)!
    expect(inside(fit, area)).toEqual([])
    for (const at of fit.layout.nodes.values()) expect(fit.viewport.y + at.y * fit.viewport.zoom).toBeGreaterThanOrEqual(90)
  })

  test('the floors: a full name is 14 px on screen or more, a compact one 12, the smaller words 11; React Flow’s floor is the least of them', () => {
    expect(TEXT.full.name * zoomFloorOf('full')).toBeGreaterThanOrEqual(14 - 1e-9)
    expect(TEXT.full.small * zoomFloorOf('full')).toBeGreaterThanOrEqual(11 - 1e-9)
    expect(TEXT.compact.name * zoomFloorOf('compact')).toBeGreaterThanOrEqual(12 - 1e-9)
    expect(TEXT.compact.small * zoomFloorOf('compact')).toBeGreaterThanOrEqual(11 - 1e-9)
    expect(TEXT.full.name).toBeGreaterThanOrEqual(16)
    expect(LEGIBLE_ZOOM).toBe(Math.min(...STEPS.map(zoomFloorOf)))
  })

  test('the room around the Map is 64 px, a sixth of the shorter side in a small module', () => {
    expect(roomOf({ width: 1200, height: 800 })).toBe(FIT_ROOM)
    expect(roomOf({ width: 300, height: 120 })).toBe(20)
  })

  test('section columns squeeze with their nodes', () => {
    const { lines, columns } = drawn('sections')
    const widths = STEPS.map((step) => columnsLayoutOf(columns!, lines, step).width)
    expect(widths[0]!).toBeGreaterThan(widths[1]!)
    expect(widths[1]!).toBeGreaterThan(widths[2]!)
  })
})
