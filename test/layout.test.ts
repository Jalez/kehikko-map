import { describe, expect, test } from 'bun:test'

import { LABEL_MAX, NODE, WIDE, directionFor, labelSize, layoutOf, smoothPath, type Direction, type LineIn } from '../src/layout.ts'
import { drawnEdges, edgeSaid, edgeTags, eachNode, flowOf, flowOrder, mapOf } from '../src/map.ts'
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

/** The catalog of #10 laid out as the canvas lays it out. */
function laid(direction: Direction) {
  const read = catalog()
  const flow = flowOf(read, ['catalog'])
  const names = new Map(eachNode(read.nodes).map((node) => [node.key, node.name]))
  const lines: LineIn[] = drawnEdges(flow.nodes, flow.edges).map((edge) => ({ key: edge.key, from: edge.from, to: edge.to, kind: edge.kind, label: labelSize(edgeSaid(edge, names), edgeTags(edge).length, edge.why) }))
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

  for (const direction of ['LR', 'TB'] as const) {
    test(`${direction}: a shares line between two spaces a blocks line joins runs beside it, its label under the other, no label on another or on a node`, () => {
      const read = mapOf(TREE, LINKS, STATES)
      const flow = flowOf(read, [])
      const names = new Map(eachNode(read.nodes).map((node) => [node.key, node.name]))
      const lines: LineIn[] = drawnEdges(flow.nodes, flow.edges).map((edge) => ({
        key: edge.key,
        from: edge.from,
        to: edge.to,
        kind: edge.kind,
        label: labelSize(edgeSaid(edge, names), edgeTags(edge).length, edge.carried ? null : edge.why),
      }))
      const layout = layoutOf(flowOrder(flow.nodes, flow.edges).map((one) => one.node), lines, direction)
      expect(layout.lines.size).toBe(3)
      const boxes = [
        ...lines.map((line) => box(layout.lines.get(line.key)!.label, line.label)),
        ...[...layout.nodes.values()].map((at) => box({ x: at.x + NODE.width / 2, y: at.y + NODE.height / 2 }, NODE)),
      ]
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) expect(overlaps(boxes[a]!, boxes[b]!)).toBe(false)
      const shares = lines.find((line) => line.kind === 'shares')!
      const blocks = lines.find((line) => line.kind === 'blocks' && [line.from, line.to].sort().join() === [shares.from, shares.to].sort().join())!
      expect(layout.lines.get(shares.key)!.path).not.toBe(layout.lines.get(blocks.key)!.path)
    })
  }

  test('a shares line between two spaces nothing else joins has room for its label between the two', () => {
    const lines: LineIn[] = [{ key: 'a~b', from: 'a', to: 'b', kind: 'shares', label: { width: 80, height: 22 } }]
    const layout = layoutOf([{ key: 'a' }, { key: 'b' }], lines, 'LR')
    expect(layout.nodes.get('b')!.x - (layout.nodes.get('a')!.x + NODE.width)).toBeGreaterThan(80 + 16)
  })

  test('a line to a node not shown, or to itself, is not laid out', () => {
    const lines: LineIn[] = [
      { key: 'a>gone', from: 'a', to: 'gone', kind: 'blocks', label: { width: 10, height: 10 } },
      { key: 'a>a', from: 'a', to: 'a', kind: 'blocks', label: { width: 10, height: 10 } },
    ]
    expect(layoutOf([{ key: 'a' }], lines, 'TB').lines.size).toBe(0)
  })

  test('left to right from a wide container, top down below it; a label is at most LABEL_MAX wide and wraps, a line more for a why', () => {
    expect([directionFor(WIDE), directionFor(WIDE - 1), directionFor(200)]).toEqual(['LR', 'TB', 'TB'])
    const one = labelSize('Tools waits for Catalog', 0, null)
    expect(one.width).toBeLessThan(LABEL_MAX)
    expect(labelSize('Tools waits for Catalog', 0, 'Needs the tool list').height).toBeGreaterThan(one.height)
    const long = labelSize('x'.repeat(200), 2, null)
    expect(long.width).toBe(LABEL_MAX)
    expect(long.height).toBeGreaterThan(one.height * 3)
  })

  test('a smooth path goes through every point, starting at the first', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M0 0 C1.7 0 8.3 0 10 0')
  })
})
