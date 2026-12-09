import dagre from '@dagrejs/dagre'

import type { SpaceLinkKind } from 'kehikot-module-protocol'

/**
 * Where the nodes of one space's Map stand and how each line runs: an automatic layered layout (dagre, the
 * Sugiyama method) of the sub-spaces along their "waits for" lines, left to right in a wide container and top down in
 * a narrow one. Pure: positions in flow coordinates, which the canvas zooms and pans.
 *
 * Each blocks line goes through dagre with its label's size, so dagre keeps that much room for the label between the
 * two ranks and routes the line around the nodes between them. That is what keeps every line visible: in 0.1.5 a
 * label wider than the gap between two columns covered the straight line under it, and two of three lines looked
 * missing (Jalez/kehikko-map#10). A shares line sets no order, so it does not rank the nodes; it is drawn between the
 * facing sides of its two nodes.
 *
 * dagre over elkjs: both lay out a small layered graph equally well here, and dagre is about a twentieth of the
 * size (see the PR's numbers). Laying out the few sub-spaces of one space takes well under a millisecond.
 */

/** A node's size on the canvas, in flow pixels: fixed, so the layout needs no measuring. */
export const NODE = { width: 184, height: 112 } as const

/** The container width, in CSS pixels, from which the flow runs left to right; below it, top down. */
export const WIDE = 560

export type Direction = 'LR' | 'TB'

export const directionFor = (width: number): Direction => (width >= WIDE ? 'LR' : 'TB')

/** The space between nodes in one rank, and between ranks, before a label's room is added. */
const GAP = { node: 28, rank: 40 } as const

/** The most a label is wide, in flow pixels: a longer sentence is cut with an ellipsis and said whole in its tooltip. */
export const LABEL_MAX = 168

/**
 * A label's size, from its words: one line of 11 px text (about 6.2 px a character), a word for each tag, and a second
 * line for a why. An estimate is enough: it only has to keep the label's room between two ranks.
 */
export function labelSize(text: string, tags: number, why: boolean): { width: number; height: number } {
  const words = Math.ceil(text.length * 6.2) + tags * 44 + 16
  return { width: Math.min(LABEL_MAX, words), height: why ? 36 : 22 }
}

export interface Point {
  x: number
  y: number
}

/** One line to lay out: its ends by node key, its kind, and its label's size. */
export interface LineIn {
  key: string
  from: string
  to: string
  kind: SpaceLinkKind
  label: { width: number; height: number }
}

export interface Layout {
  direction: Direction
  /** Each node's top-left corner, by key. */
  nodes: Map<string, Point>
  /** Each line's SVG path and the middle of its label, by key. */
  lines: Map<string, { path: string; label: Point; points: Point[] }>
  width: number
  height: number
}

/** A smooth path through points (Catmull–Rom as cubic Béziers): dagre's bends, without corners. */
export function smoothPath(points: readonly Point[]): string {
  if (!points.length) return ''
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!
  let d = `M${round(at(0).x)} ${round(at(0).y)}`
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += ` C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(p2.x)} ${round(p2.y)}`
  }
  return d
}

const round = (n: number): number => Math.round(n * 10) / 10

/** A shares line: from the side of one node that faces the other to the side of the other that faces it, gently bent. */
function sharesLine(a: Point, b: Point): { path: string; label: Point; points: Point[] } {
  const ca = { x: a.x + NODE.width / 2, y: a.y + NODE.height / 2 }
  const cb = { x: b.x + NODE.width / 2, y: b.y + NODE.height / 2 }
  const across = Math.abs(cb.x - ca.x) / NODE.width >= Math.abs(cb.y - ca.y) / NODE.height
  const side = (c: Point, toward: Point): Point =>
    across ? { x: c.x + Math.sign(toward.x - c.x) * (NODE.width / 2), y: c.y } : { x: c.x, y: c.y + Math.sign(toward.y - c.y) * (NODE.height / 2) }
  const start = side(ca, cb)
  const end = side(cb, ca)
  const pull = across ? { x: (end.x - start.x) / 2, y: 0 } : { x: 0, y: (end.y - start.y) / 2 }
  const c1 = { x: start.x + pull.x, y: start.y + pull.y }
  const c2 = { x: end.x - pull.x, y: end.y - pull.y }
  const label = { x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8, y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8 }
  return { path: `M${round(start.x)} ${round(start.y)} C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(end.x)} ${round(end.y)}`, label, points: [start, end] }
}

/**
 * The layout of one space's Map: `nodes` in the order they are given (dagre keeps it among equals), `lines` between
 * them. A line whose end is not among the nodes is not laid out (the caller draws only lines between shown nodes).
 */
export function layoutOf(nodes: readonly { key: string }[], lines: readonly LineIn[], direction: Direction): Layout {
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: direction, nodesep: GAP.node, ranksep: GAP.rank, edgesep: 16, marginx: 8, marginy: 8 })
  graph.setDefaultEdgeLabel(() => ({}))
  const keys = new Set(nodes.map((node) => node.key))
  for (const node of nodes) graph.setNode(node.key, { width: NODE.width, height: NODE.height })
  const blocks = lines.filter((line) => line.kind === 'blocks' && keys.has(line.from) && keys.has(line.to) && line.from !== line.to)
  for (const line of blocks) graph.setEdge(line.from, line.to, { width: line.label.width, height: line.label.height, labelpos: 'c', minlen: 1 }, line.key)
  dagre.layout(graph)

  const placed = new Map<string, Point>()
  for (const node of nodes) {
    const at = graph.node(node.key)
    placed.set(node.key, { x: round((at.x ?? 0) - NODE.width / 2), y: round((at.y ?? 0) - NODE.height / 2) })
  }
  const laid = new Map<string, { path: string; label: Point; points: Point[] }>()
  for (const line of blocks) {
    const edge = graph.edge({ v: line.from, w: line.to, name: line.key })
    const points = (edge?.points ?? []).map((one: Point) => ({ x: one.x, y: one.y }))
    laid.set(line.key, { path: smoothPath(points), label: { x: edge?.x ?? 0, y: edge?.y ?? 0 }, points })
  }
  for (const line of lines) {
    if (line.kind !== 'shares' || !placed.has(line.from) || !placed.has(line.to) || line.from === line.to) continue
    laid.set(line.key, sharesLine(placed.get(line.from)!, placed.get(line.to)!))
  }
  const size = graph.graph()
  return { direction, nodes: placed, lines: laid, width: size.width ?? 0, height: size.height ?? 0 }
}
