import dagre from '@dagrejs/dagre'

import type { SpaceLinkKind } from 'kehikot-module-protocol'

/**
 * Where the nodes of one space's Map stand and how each line runs: an automatic layered layout (dagre, the
 * Sugiyama method) of the sub-spaces along their "waits for" lines, left to right in a wide container and top down in
 * a narrow one. Pure: positions in flow coordinates, which the canvas zooms and pans.
 *
 * A line carries no words on the canvas (its words are its tooltip and menu), so the layout keeps no room for a label:
 * the gap between two ranks is `GAP.rank`, enough for the arrowhead and the small mark at a line's middle (`MARK`).
 * Up to 0.1.7 each line went through dagre with its label's size, which kept the graph wide and the words noisy;
 * before that, in 0.1.5, a label covered its line (Jalez/kehikko-map#10). Neither can happen now.
 *
 * dagre over elkjs: both lay out a small layered graph equally well here, and dagre is about a twentieth of the
 * size (see the PR's numbers). Laying out the few sub-spaces of one space takes well under a millisecond.
 */

/**
 * A node's size on the canvas, in flow pixels: fixed, so the layout needs no measuring. Tall enough for a name and a
 * summary of two lines each, its badge, two lines of what it holds of the trackers, and its buttons.
 */
export const NODE = { width: 184, height: 176 } as const

/** The container width, in CSS pixels, from which the flow runs left to right; below it, top down. */
export const WIDE = 560

export type Direction = 'LR' | 'TB'

export const directionFor = (width: number): Direction => (width >= WIDE ? 'LR' : 'TB')

/** The space between nodes in one rank, and between ranks: room for an arrowhead and a line's mark, nothing more. */
export const GAP = { node: 28, rank: 48 } as const

/** The size of the mark at a line's middle (an icon or two in a small round button), in flow pixels, and the space between two. */
export const MARK = { size: 20, room: 24 } as const

/** How far a shares line runs beside the blocks line between the same two spaces. */
const BESIDE = 12

export interface Point {
  x: number
  y: number
}

/** One line to lay out: its ends by node key, and its kind. */
export interface LineIn {
  key: string
  from: string
  to: string
  kind: SpaceLinkKind
}

/** A line laid out: its SVG path, the points it runs through, and its middle (where its mark, focus and menu are). */
export interface LineAt {
  path: string
  mid: Point
  points: Point[]
}

export interface Layout {
  direction: Direction
  /** Each node's top-left corner, by key. */
  nodes: Map<string, Point>
  lines: Map<string, LineAt>
  width: number
  height: number
}

/** The point halfway along a run of points, by length. */
export function midpointOf(points: readonly Point[]): Point {
  if (points.length < 2) return points[0] ? { ...points[0] } : { x: 0, y: 0 }
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y))
  let left = lengths.reduce((sum, one) => sum + one, 0) / 2
  for (const [i, length] of lengths.entries()) {
    if (left <= length && length > 0) {
      const [a, b] = [points[i]!, points[i + 1]!]
      return { x: round(a.x + ((b.x - a.x) * left) / length), y: round(a.y + ((b.y - a.y) * left) / length) }
    }
    left -= length
  }
  return { ...points.at(-1)! }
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

/** The two spaces a line joins, whichever way it runs. */
const pairOf = (line: LineIn): string => [line.from, line.to].sort().join('\u0000')

/**
 * The layout of one space's Map: `nodes` in the order they are given (dagre keeps it among equals), `lines` between
 * them. A line whose end is not among the nodes is not laid out (the caller draws only lines between shown nodes).
 *
 * A blocks line goes through dagre. A shares line between two spaces a blocks line already joins runs beside that
 * line, not on it (drawn where the blocks line runs, it hid it, #10 again). A shares line between two spaces nothing
 * else joins goes through dagre like a blocks line; it is still drawn dashed and with no arrow.
 */
export function layoutOf(nodes: readonly { key: string }[], lines: readonly LineIn[], direction: Direction): Layout {
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: direction, nodesep: GAP.node, ranksep: GAP.rank, edgesep: 16, marginx: 8, marginy: 8 })
  graph.setDefaultEdgeLabel(() => ({}))
  const keys = new Set(nodes.map((node) => node.key))
  for (const node of nodes) graph.setNode(node.key, { width: NODE.width, height: NODE.height })
  const shown = lines.filter((line) => keys.has(line.from) && keys.has(line.to) && line.from !== line.to)
  /* The first blocks line of each pair: the shares lines between the same two run beside it. */
  const carrier = new Map<string, LineIn>()
  for (const line of shown) if (line.kind === 'blocks' && !carrier.has(pairOf(line))) carrier.set(pairOf(line), line)
  const beside = new Map<string, LineIn[]>()
  const ranked: LineIn[] = []
  for (const line of shown) {
    const host = line.kind === 'shares' ? carrier.get(pairOf(line)) : undefined
    if (host) beside.set(host.key, [...(beside.get(host.key) ?? []), line])
    else ranked.push(line)
  }
  for (const line of ranked) graph.setEdge(line.from, line.to, { minlen: 1 }, line.key)
  dagre.layout(graph)

  const placed = new Map<string, Point>()
  for (const node of nodes) {
    const at = graph.node(node.key)
    placed.set(node.key, { x: round((at.x ?? 0) - NODE.width / 2), y: round((at.y ?? 0) - NODE.height / 2) })
  }
  const laid = new Map<string, LineAt>()
  for (const line of ranked) {
    const edge = graph.edge({ v: line.from, w: line.to, name: line.key })
    const points: Point[] = (edge?.points ?? []).map((one: Point) => ({ x: one.x, y: one.y }))
    const together = [line, ...(beside.get(line.key) ?? [])]
    together.forEach((one, index) => {
      /* A line beside the carrier runs parallel to it, across the direction of flow, still within both nodes' sides. */
      const shift = index * BESIDE
      const run = shift ? points.map((p) => (direction === 'TB' ? { x: p.x + shift, y: p.y } : { x: p.x, y: p.y + shift })) : points
      /* Lines side by side spread their middles along the gap, so no mark lies on another or reaches a node. */
      const along = (index - (together.length - 1) / 2) * MARK.room
      const mid = midpointOf(run)
      laid.set(one.key, { path: smoothPath(run), mid: along ? (direction === 'TB' ? { x: mid.x, y: mid.y + along } : { x: mid.x + along, y: mid.y }) : mid, points: run })
    })
  }
  const size = graph.graph()
  return { direction, nodes: placed, lines: laid, width: size.width ?? 0, height: size.height ?? 0 }
}

/* ------------------------------------------------------------------------ *
 * A space's Map in columns, one per section (protocol 2.158.0)
 * ------------------------------------------------------------------------ */

/**
 * The room a column's header takes above its nodes, and the gap between two columns: room for the marks of the lines
 * from one column to another, which run through its middle.
 */
export const COLUMN = { head: 40, gap: MARK.size + 36, min: NODE.width + 16 } as const

/** One column laid out: where it starts across, how wide it is, by its key. */
export interface ColumnAt {
  key: string
  x: number
  width: number
}

/**
 * The layout of one space's Map in columns, left to right in the order given. Each column is laid out on its own
 * (`layoutOf`, top down: a waits-for line between two of its nodes ranks them), under a header's room. A line between
 * two columns leaves its node on the side facing the other column and has its middle in the gap next to the column it
 * leaves, at that node's height; middles in one gap are pushed down so no mark lies on another.
 */
export function columnsLayoutOf(columns: readonly { key: string; nodes: readonly { key: string }[] }[], lines: readonly LineIn[]): Layout & { columns: ColumnAt[] } {
  const nodes = new Map<string, Point>()
  const laid = new Map<string, LineAt>()
  const columnOf = new Map<string, number>()
  const at: ColumnAt[] = []
  let x = 0
  /* At least a node's room under the headers: where an empty column says it can take one. */
  let height = COLUMN.head + NODE.height + 16
  columns.forEach((column, index) => {
    /* An empty section is a column still, its header's width: something to drop a sub-space into. */
    const one = column.nodes.length ? layoutOf(column.nodes, lines, 'TB') : { nodes: new Map<string, Point>(), lines: new Map<string, LineAt>(), width: 0, height: 0 }
    const width = Math.max(one.width, COLUMN.min)
    const shift = { x: x + (width - one.width) / 2, y: COLUMN.head }
    for (const [key, point] of one.nodes) {
      nodes.set(key, { x: round(point.x + shift.x), y: round(point.y + shift.y) })
      columnOf.set(key, index)
    }
    for (const [key, line] of one.lines) {
      const points = line.points.map((p) => ({ x: p.x + shift.x, y: p.y + shift.y }))
      laid.set(key, { path: smoothPath(points), mid: { x: line.mid.x + shift.x, y: line.mid.y + shift.y }, points })
    }
    at.push({ key: column.key, x, width })
    height = Math.max(height, one.height + COLUMN.head)
    x += width + COLUMN.gap
  })
  /* Lines between columns, gap by gap: each middle at its node's height, then pushed below the one above it. */
  const gaps = new Map<number, { line: LineIn; start: Point; end: Point; y: number }[]>()
  for (const line of lines) {
    const [from, to] = [columnOf.get(line.from), columnOf.get(line.to)]
    if (from === undefined || to === undefined || from === to) continue
    const right = to > from
    const [a, b] = [nodes.get(line.from)!, nodes.get(line.to)!]
    const start = { x: a.x + (right ? NODE.width : 0), y: a.y + NODE.height / 2 }
    const end = { x: b.x + (right ? 0 : NODE.width), y: b.y + NODE.height / 2 }
    const gap = right ? from : from - 1
    gaps.set(gap, [...(gaps.get(gap) ?? []), { line, start, end, y: start.y }])
  }
  for (const [gap, said] of gaps) {
    const middle = at[gap]!.x + at[gap]!.width + COLUMN.gap / 2
    let floor = -Infinity
    for (const one of said.sort((p, q) => p.y - q.y || p.line.key.localeCompare(q.line.key))) {
      const top = Math.max(one.y - MARK.room / 2, floor)
      const mid = { x: middle, y: top + MARK.room / 2 }
      floor = top + MARK.room
      const points = [one.start, mid, one.end]
      laid.set(one.line.key, { path: smoothPath(points), mid, points })
      height = Math.max(height, floor)
    }
  }
  return { direction: 'TB', nodes, lines: laid, width: Math.max(0, x - COLUMN.gap), height, columns: at }
}

/** The farthest out a node can still be read: the canvas never fits the Map smaller than this. */
export const READABLE_ZOOM = 0.5

/** The room a fit leaves around the Map, in CSS pixels across (half on each side): React Flow's padding is in pixels. */
export const FIT_ROOM = 64

/**
 * Whether every column of a space's Map fits a container this wide at a zoom where its nodes can still be read. Below
 * it, columns would be cut off at the sides, so the Map shows the list grouped by section instead (`app.tsx`).
 */
export function columnsFit(columns: readonly { key: string; nodes: readonly { key: string }[] }[], lines: readonly LineIn[], width: number): boolean {
  return columnsLayoutOf(columns, lines).width * READABLE_ZOOM + FIT_ROOM <= width
}

/** The column a point across the canvas is in: the one it is over, or the nearest when it is in a gap. */
export function columnAt(columns: readonly ColumnAt[], x: number): string | null {
  let best: { key: string; far: number } | null = null
  for (const column of columns) {
    const far = x < column.x ? column.x - x : x > column.x + column.width ? x - column.x - column.width : 0
    if (!best || far < best.far) best = { key: column.key, far }
  }
  return best?.key ?? null
}
