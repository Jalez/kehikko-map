import { describe, expect, test } from 'bun:test'

import { FIT_ROOM, LEGIBLE_ZOOM, SIZE, STEPS, TEXT, TEXT_FLOOR, columnsLayoutOf, fitOf, layoutOf, roomOf, zoomFloorOf, type Area, type Fit } from '../src/layout.ts'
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
    ...fit.layout.columns.map((column) => [`column ${column.key}`, column.x, 0, column.width, 1] as const),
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
    expect(fitOf(nodes, lines, columns, { width: 120, height: 120 })!.step).toBe('minimal')
    expect(fitOf(nodes, lines, columns, { width: 110, height: 110 })).toBeNull()
    const unmeasured = fitOf(nodes, lines, columns, { width: 0, height: 0 })!
    expect([unmeasured.step, unmeasured.viewport.zoom]).toEqual(['full', 1])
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
