import { describe, expect, test } from 'bun:test'

import { LABEL_MAX, NODE, WIDE, directionFor, labelSize, layoutOf, smoothPath, type Direction, type LineIn } from '../src/layout.ts'
import { drawnEdges, edgeSaid, edgeTags, eachNode, flowOf, flowOrder } from '../src/map.ts'
import { catalog } from './fixture.ts'

/** The catalog of #10 laid out as the canvas lays it out. */
function laid(direction: Direction) {
  const read = catalog()
  const flow = flowOf(read, ['catalog'])
  const names = new Map(eachNode(read.nodes).map((node) => [node.key, node.name]))
  const lines: LineIn[] = drawnEdges(flow.nodes, flow.edges).map((edge) => ({ key: edge.key, from: edge.from, to: edge.to, kind: edge.kind, label: labelSize(edgeSaid(edge, names), edgeTags(edge).length, false) }))
  return { lines, layout: layoutOf(flowOrder(flow.nodes, flow.edges).map((one) => one.node), lines, direction) }
}

describe('the layered layout (dagre) of one space’s Map', () => {
  for (const direction of ['LR', 'TB'] as const) {
    test(`${direction}: every line between shown nodes gets a path and a label, and the branch stands side by side`, () => {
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

    test(`${direction}: no label can hide its line — the gap between two ranks is wider than the label in it (#10)`, () => {
      const { lines, layout } = laid(direction)
      const size = direction === 'LR' ? NODE.width : NODE.height
      const along = direction === 'LR' ? 'x' : 'y'
      for (const line of lines) {
        const gap = layout.nodes.get(line.to)![along] - (layout.nodes.get(line.from)![along] + size)
        const label = direction === 'LR' ? line.label.width : line.label.height
        expect(gap).toBeGreaterThan(label + 16)
        /* The label stands in that gap, clear of both nodes. */
        const middle = layout.lines.get(line.key)!.label[along]
        expect(middle).toBeGreaterThan(layout.nodes.get(line.from)![along] + size)
        expect(middle).toBeLessThan(layout.nodes.get(line.to)![along])
      }
    })
  }

  test('a shares line sets no order: two nodes that only share work stand in one rank, the line between their facing sides', () => {
    const lines: LineIn[] = [{ key: 'a~b', from: 'a', to: 'b', kind: 'shares', label: { width: 80, height: 22 } }]
    const layout = layoutOf([{ key: 'a' }, { key: 'b' }], lines, 'LR')
    expect(layout.nodes.get('a')!.x).toBe(layout.nodes.get('b')!.x)
    const line = layout.lines.get('a~b')!
    expect(line.points[0]!.y).toBe(layout.nodes.get('a')!.y + NODE.height)
    expect(line.points[1]!.y).toBe(layout.nodes.get('b')!.y)
  })

  test('a line to a node not shown, or to itself, is not laid out', () => {
    const lines: LineIn[] = [
      { key: 'a>gone', from: 'a', to: 'gone', kind: 'blocks', label: { width: 10, height: 10 } },
      { key: 'a>a', from: 'a', to: 'a', kind: 'blocks', label: { width: 10, height: 10 } },
    ]
    expect(layoutOf([{ key: 'a' }], lines, 'TB').lines.size).toBe(0)
  })

  test('left to right from a wide container, top down below it; a label is at most LABEL_MAX wide', () => {
    expect([directionFor(WIDE), directionFor(WIDE - 1), directionFor(200)]).toEqual(['LR', 'TB', 'TB'])
    expect(labelSize('x'.repeat(200), 2, true)).toEqual({ width: LABEL_MAX, height: 36 })
    expect(labelSize('Tools waits for Catalog', 0, false).height).toBe(22)
  })

  test('a smooth path goes through every point, starting at the first', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M0 0 C1.7 0 8.3 0 10 0')
  })
})
