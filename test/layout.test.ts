import { describe, expect, test } from 'bun:test'

import { GAP, GAPS, MARK, NODE, STEPS, layoutOf, midpointOf, smoothPath, type Direction, type LineIn } from '../src/layout.ts'
import { drawnEdges, flowOf, flowOrder, mapOf } from '../src/map.ts'
import { LINKS, STATES, TREE, catalog } from './fixture.ts'

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}
const box = (middle: { x: number; y: number }, size: { width: number; height: number }): Box => ({
  left: middle.x - size.width / 2,
  right: middle.x + size.width / 2,
  top: middle.y - size.height / 2,
  bottom: middle.y + size.height / 2,
})
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const MARK_BOX = { width: MARK.size, height: MARK.size }

/** The catalog of #10 laid out as the canvas lays it out. */
function laid(direction: Direction) {
  const flow = flowOf(catalog(), ['catalog'])
  const lines: LineIn[] = drawnEdges(flow.nodes, flow.edges)
  return { lines, layout: layoutOf(flowOrder(flow.nodes, flow.edges).map((one) => one.node), lines, direction) }
}

describe('the layered layout (dagre) of one space’s Map', () => {
  for (const direction of ['LR', 'TB'] as const) {
    test(`${direction}: every line between shown nodes gets a path and a middle, and the branch stands side by side`, () => {
      const { lines, layout } = laid(direction)
      expect([...layout.lines.keys()].sort()).toEqual(lines.map((one) => one.key).sort())
      for (const line of layout.lines.values()) {
        expect(line.path.startsWith('M')).toBe(true)
        expect(line.points.length).toBeGreaterThanOrEqual(2)
      }
      const at = (key: string) => layout.nodes.get(`catalog/${key}`)!
      const along = direction === 'LR' ? 'x' : 'y'
      /* Each waits after what it waits for: Catalog, then Tools and Skills in one rank, then Migration. */
      expect(at('tools')[along]).toBeGreaterThan(at('catalog')[along])
      expect(at('skills')[along]).toBe(at('tools')[along])
      expect(at('migration')[along]).toBeGreaterThan(at('tools')[along])
    })

    test(`${direction}: no room is kept for words — two ranks stand GAP.rank apart, and a line's middle is in that gap, clear of both nodes`, () => {
      const { lines, layout } = laid(direction)
      const size = direction === 'LR' ? NODE.width : NODE.height
      const along = direction === 'LR' ? 'x' : 'y'
      for (const line of lines) {
        const gap = layout.nodes.get(line.to)![along] - (layout.nodes.get(line.from)![along] + size)
        /* Up to 0.1.7 a gap was a label's room (up to 168 px) and more; now it is the rank gap alone. */
        expect(gap).toBeGreaterThanOrEqual(GAP.rank - 1)
        expect(gap).toBeLessThanOrEqual(GAP.rank + 1)
        /* Room for the mark at the middle, clear of both nodes. */
        expect(gap).toBeGreaterThan(MARK.size)
        const middle = layout.lines.get(line.key)!.mid[along]
        expect(middle).toBeGreaterThan(layout.nodes.get(line.from)![along] + size)
        expect(middle).toBeLessThan(layout.nodes.get(line.to)![along])
      }
    })
  }

  for (const direction of ['LR', 'TB'] as const) {
    test(`${direction}: a shares line between two spaces a blocks line joins runs beside it, no mark on another or on a node`, () => {
      const flow = flowOf(mapOf(TREE, LINKS, STATES), [])
      const lines: LineIn[] = drawnEdges(flow.nodes, flow.edges)
      const layout = layoutOf(flowOrder(flow.nodes, flow.edges).map((one) => one.node), lines, direction)
      expect(layout.lines.size).toBe(3)
      const boxes = [
        ...lines.map((line) => box(layout.lines.get(line.key)!.mid, MARK_BOX)),
        ...[...layout.nodes.values()].map((at) => box({ x: at.x + NODE.width / 2, y: at.y + NODE.height / 2 }, NODE)),
      ]
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) expect(overlaps(boxes[a]!, boxes[b]!)).toBe(false)
      const shares = lines.find((line) => line.kind === 'shares')!
      const blocks = lines.find((line) => line.kind === 'blocks' && [line.from, line.to].sort().join() === [shares.from, shares.to].sort().join())!
      expect(layout.lines.get(shares.key)!.path).not.toBe(layout.lines.get(blocks.key)!.path)
    })
  }

  test('the catalog across is three node widths and two rank gaps wide: nothing kept for a label', () => {
    const { layout } = laid('LR')
    expect(layout.width).toBeLessThanOrEqual(3 * NODE.width + 2 * GAP.rank + 2 * 8 + 1)
  })

  test('a shares line between two spaces nothing else joins ranks them like a blocks line, the rank gap apart', () => {
    const layout = layoutOf([{ key: 'a' }, { key: 'b' }], [{ key: 'a~b', from: 'a', to: 'b', kind: 'shares' }], 'LR')
    expect(layout.nodes.get('b')!.x - (layout.nodes.get('a')!.x + NODE.width)).toBe(GAP.rank)
  })

  test('a line to a node not shown, or to itself, is not laid out', () => {
    const lines: LineIn[] = [
      { key: 'a>gone', from: 'a', to: 'gone', kind: 'blocks' },
      { key: 'a>a', from: 'a', to: 'a', kind: 'blocks' },
    ]
    expect(layoutOf([{ key: 'a' }], lines, 'TB').lines.size).toBe(0)
  })

  test('at each step a node is smaller and the gaps tighter, and a minimal Map keeps no room for marks', () => {
    const { lines } = laid('LR')
    const nodes = flowOrder(flowOf(catalog(), ['catalog']).nodes, []).map((one) => one.node)
    const widths = STEPS.map((step) => layoutOf(nodes, lines, 'LR', step).width)
    expect(widths[0]!).toBeGreaterThan(widths[1]!)
    expect(widths[1]!).toBeGreaterThan(widths[2]!)
    expect(GAPS.minimal.rank).toBeLessThan(MARK.room)
  })

  test('a line’s middle is halfway along it by length', () => {
    expect(midpointOf([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }])).toEqual({ x: 10, y: 10 })
    expect(midpointOf([{ x: 4, y: 4 }])).toEqual({ x: 4, y: 4 })
  })

  test('a smooth path goes through every point, starting at the first', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M0 0 C1.7 0 8.3 0 10 0')
  })
})
