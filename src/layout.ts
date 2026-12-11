import dagre from '@dagrejs/dagre'

import type { SpaceLinkKind } from 'kehikot-module-protocol'

/**
 * Where the nodes of one space's Map stand and how each line runs: an automatic layered layout (dagre, the
 * Sugiyama method) of the sub-spaces along their "waits for" lines, left to right in a wide module and top down in a
 * tall one, at the step of node size that fits (`fitOf`). Pure: positions in flow coordinates, and where the view stands.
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
 * How much a node shows, from most to least: the Map steps down through these until the whole of it fits the module
 * at a zoom where it can be read (`fitOf`).
 * - full: name, summary, what is under it, what it holds, and a footer with its badge, buttons and kehikko chip;
 * - compact: name, its border, its lock or Start, and how many issues and changes it holds;
 * - minimal: a small tile in its border's colour with its state's icon and its name (two lines at most, then cut);
 *   everything else is its tooltip and its menu. Never an initial alone: up to 0.1.10 it was, and ten sub-spaces
 *   became ten letters nobody could read.
 */
export type Step = 'full' | 'compact' | 'minimal'
export const STEPS: readonly Step[] = ['full', 'compact', 'minimal']

/**
 * A node's size on the canvas at each step, in flow pixels: fixed, so the layout needs no measuring and every node of a
 * step is as tall as the next. A full node holds, one under the other: its name (at most two lines), its summary (one),
 * how its sub-spaces stand (one), what it holds (one row), and one footer row with its badge, buttons and kehikko chip.
 * Up to 0.1.9 it was 184 × 176 with each of those on lines of its own, two for the sub-spaces, its buttons on a row of
 * their own that could wrap: tall for the worst case, and mostly empty.
 */
export const SIZE: Record<Step, { width: number; height: number }> = {
  /* Wide enough for the footer at 13 px: "Not started", Start and the chip with a short kehikko name, uncut. */
  /* Two lines of name, the summary, its kehikko, its sub-spaces, what it holds and the footer: 164 px with the gaps. */
  full: { width: 248, height: 168 },
  /* Its name, its summary (or "No summary") and a row with what it holds and its lock or Start: 17.5 + 16.25 + 24 px and
     the border and padding (`STEP_CLASS`), with nothing to spare. Taller would drop ten sub-spaces at 600×400 to tiles. */
  compact: { width: 160, height: 64 },
  /* Room for its state's icon and two lines of about ten letters: "Agent / modules", "Issue / intake". */
  minimal: { width: 112, height: 40 },
}

/**
 * The type on a node at each step, in flow pixels: its name, and its smaller words (summary, sub-spaces, what it holds,
 * its badge and chip). Drawn from here (`SpaceNodeView`), so the floors below hold for what is on screen.
 */
export const TEXT: Record<Step, { name: number; small: number }> = {
  full: { name: 16, small: 13 },
  compact: { name: 14, small: 13 },
  minimal: { name: 13, small: 13 },
}

/**
 * The least each kind of words may be on screen, in CSS pixels, at each step: a name 14 at full and 12 at compact, the
 * smaller words 11, a minimal tile's name 11. `fitOf` steps down rather than zoom below them (`zoomFloorOf`).
 */
export const TEXT_FLOOR: Record<Step, { name: number; small: number }> = {
  full: { name: 14, small: 11 },
  compact: { name: 12, small: 11 },
  minimal: { name: 11, small: 0 },
}

/** The farthest out a step may be drawn: where its words meet their floor. */
export const zoomFloorOf = (step: Step): number => Math.max(TEXT_FLOOR[step].name / TEXT[step].name, TEXT_FLOOR[step].small / TEXT[step].small)
export const NODE = SIZE.full

export type Direction = 'LR' | 'TB'

/**
 * The space between nodes in one rank, and between ranks: room for an arrowhead and a line's mark, nothing more (two
 * marks side by side at full and compact). A minimal Map draws no marks: its lines' words are their tooltips.
 */
export const GAPS: Record<Step, { node: number; rank: number }> = {
  full: { node: 28, rank: 48 },
  compact: { node: 16, rank: 48 },
  minimal: { node: 8, rank: 20 },
}
export const GAP = GAPS.full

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
export function layoutOf(nodes: readonly { key: string }[], lines: readonly LineIn[], direction: Direction, step: Step = 'full'): Layout {
  const node = SIZE[step]
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: direction, nodesep: GAPS[step].node, ranksep: GAPS[step].rank, edgesep: step === 'minimal' ? 4 : 16, marginx: 4, marginy: 4 })
  graph.setDefaultEdgeLabel(() => ({}))
  const keys = new Set(nodes.map((one) => one.key))
  for (const one of nodes) graph.setNode(one.key, { width: node.width, height: node.height })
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
  for (const one of nodes) {
    const at = graph.node(one.key)
    placed.set(one.key, { x: round((at.x ?? 0) - node.width / 2), y: round((at.y ?? 0) - node.height / 2) })
  }
  const laid = new Map<string, LineAt>()
  for (const line of ranked) {
    const edge = graph.edge({ v: line.from, w: line.to, name: line.key })
    const points: Point[] = (edge?.points ?? []).map((one: Point) => ({ x: one.x, y: one.y }))
    const together = [line, ...(beside.get(line.key) ?? [])]
    together.forEach((one, index) => {
      /* A line beside the carrier runs parallel to it, across the direction of flow, still within both nodes' sides. */
      const shift = index * (step === 'minimal' ? BESIDE / 3 : BESIDE)
      const run = shift ? points.map((p) => (direction === 'TB' ? { x: p.x + shift, y: p.y } : { x: p.x, y: p.y + shift })) : points
      /* Lines side by side spread their middles along the gap, so no mark lies on another or reaches a node. */
      const along = step === 'minimal' ? 0 : (index - (together.length - 1) / 2) * MARK.room
      const mid = midpointOf(run)
      laid.set(one.key, { path: smoothPath(run), mid: along ? (direction === 'TB' ? { x: mid.x, y: mid.y + along } : { x: mid.x + along, y: mid.y }) : mid, points: run })
    })
  }
  const size = graph.graph()
  return { direction, nodes: placed, lines: laid, width: size.width ?? 0, height: size.height ?? 0 }
}

/**
 * Sub-spaces no line joins, as a grid of `across` columns, row by row in the order given: with no flow to keep, they
 * fill the module's width and height (`fitOf` tries every number of columns), instead of standing in one long row or
 * column as a layered layout puts them. The same margin and gaps as `layoutOf`.
 */
export function gridOf(nodes: readonly { key: string }[], across: number, step: Step = 'full'): Layout {
  const [node, gap] = [SIZE[step], GAPS[step].node]
  const columns = Math.max(1, Math.min(across, nodes.length))
  const rows = Math.ceil(nodes.length / columns)
  const placed = new Map<string, Point>()
  nodes.forEach((one, index) => placed.set(one.key, { x: 4 + (index % columns) * (node.width + gap), y: 4 + Math.floor(index / columns) * (node.height + gap) }))
  return { direction: 'TB', nodes: placed, lines: new Map(), width: 8 + columns * node.width + (columns - 1) * gap, height: 8 + rows * node.height + (rows - 1) * gap }
}

/* ------------------------------------------------------------------------ *
 * A space's Map in columns, one per section (protocol 2.158.0)
 * ------------------------------------------------------------------------ */

/**
 * The room a column's header takes above its nodes, and the gap between two columns: room for the marks of the lines
 * from one column to another, which run through its middle.
 */
export const COLUMNS: Record<Step, { head: number; gap: number; min: number }> = {
  full: { head: 40, gap: MARK.size + 36, min: SIZE.full.width + 16 },
  compact: { head: 32, gap: MARK.size + 24, min: SIZE.compact.width + 8 },
  /* Wide enough for a cut header and its menu: the name is whole in its tooltip. */
  minimal: { head: 28, gap: 16, min: SIZE.minimal.width + 8 },
}
export const COLUMN = COLUMNS.full

/** One column laid out: where it starts across and down (its header's top), how wide it is, by its key. */
export interface ColumnAt {
  key: string
  x: number
  y: number
  width: number
}

/**
 * The layout of one space's Map in columns, left to right in the order given, `perRow` to a band: where they do not
 * fit side by side, the next ones go in a band under them, so a narrow module still has named nodes (0.1.11). Each
 * column is laid out on its own (`layoutOf`, top down: a waits-for line between two of its nodes ranks them), under a
 * header's room. A line between two columns of one band leaves its node on the side facing the other column and has
 * its middle in the gap next to the column it leaves, at that node's height; middles in one gap are pushed down so no
 * mark lies on another. A line between two bands runs from the bottom of the upper node to the top of the lower one.
 */
export function columnsLayoutOf(
  columns: readonly { key: string; nodes: readonly { key: string }[] }[],
  lines: readonly LineIn[],
  step: Step = 'full',
  perRow = columns.length,
): Layout & { columns: ColumnAt[] } {
  const [NODE, COLUMN] = [SIZE[step], COLUMNS[step]]
  const across = Math.max(1, perRow)
  const nodes = new Map<string, Point>()
  const laid = new Map<string, LineAt>()
  const columnOf = new Map<string, number>()
  const at: ColumnAt[] = []
  /* An empty section is a column still, its header's width: something to drop a sub-space into. */
  const each = columns.map((column) => (column.nodes.length ? layoutOf(column.nodes, lines, 'TB', step) : { nodes: new Map<string, Point>(), lines: new Map<string, LineAt>(), width: 0, height: 0 }))
  let [top, width, height] = [0, 0, 0]
  for (let first = 0; first < columns.length; first += across) {
    let x = 0
    /* At least a node's room under the headers: where an empty column says it can take one. */
    let band = COLUMN.head + NODE.height + 16
    for (let index = first; index < Math.min(columns.length, first + across); index++) {
      const one = each[index]!
      const wide = Math.max(one.width, COLUMN.min)
      const shift = { x: x + (wide - one.width) / 2, y: top + COLUMN.head }
      for (const [key, point] of one.nodes) {
        nodes.set(key, { x: round(point.x + shift.x), y: round(point.y + shift.y) })
        columnOf.set(key, index)
      }
      for (const [key, line] of one.lines) {
        const points = line.points.map((p) => ({ x: p.x + shift.x, y: p.y + shift.y }))
        laid.set(key, { path: smoothPath(points), mid: { x: line.mid.x + shift.x, y: line.mid.y + shift.y }, points })
      }
      at.push({ key: columns[index]!.key, x, y: top, width: wide })
      band = Math.max(band, one.height + COLUMN.head)
      x += wide + COLUMN.gap
    }
    width = Math.max(width, x - COLUMN.gap)
    height = top + band
    top += band + COLUMN.gap
  }
  const bandOf = (index: number) => Math.floor(index / across)
  /* Lines between columns, gap by gap: each middle at its node's height, then pushed below the one above it. */
  const gaps = new Map<number, { line: LineIn; start: Point; end: Point; y: number }[]>()
  for (const line of lines) {
    const [from, to] = [columnOf.get(line.from), columnOf.get(line.to)]
    if (from === undefined || to === undefined || from === to) continue
    const [a, b] = [nodes.get(line.from)!, nodes.get(line.to)!]
    if (bandOf(from) !== bandOf(to)) {
      const down = bandOf(to) > bandOf(from)
      const start = { x: a.x + NODE.width / 2, y: a.y + (down ? NODE.height : 0) }
      const end = { x: b.x + NODE.width / 2, y: b.y + (down ? 0 : NODE.height) }
      const points = [start, { x: round((start.x + end.x) / 2), y: round((start.y + end.y) / 2) }, end]
      laid.set(line.key, { path: smoothPath(points), mid: points[1]!, points })
      continue
    }
    const right = to > from
    const start = { x: a.x + (right ? NODE.width : 0), y: a.y + NODE.height / 2 }
    const end = { x: b.x + (right ? 0 : NODE.width), y: b.y + NODE.height / 2 }
    const gap = right ? from : from - 1
    gaps.set(gap, [...(gaps.get(gap) ?? []), { line, start, end, y: start.y }])
  }
  /* A minimal Map draws no marks: its middles need no room of their own. */
  const room = step === 'minimal' ? 0 : MARK.room
  for (const [gap, said] of gaps) {
    const middle = at[gap]!.x + at[gap]!.width + COLUMN.gap / 2
    let floor = -Infinity
    for (const one of said.sort((p, q) => p.y - q.y || p.line.key.localeCompare(q.line.key))) {
      const top = Math.max(one.y - room / 2, floor)
      const mid = { x: middle, y: top + room / 2 }
      floor = top + room
      const points = [one.start, mid, one.end]
      laid.set(one.line.key, { path: smoothPath(points), mid, points })
      height = Math.max(height, floor)
    }
  }
  return { direction: 'TB', nodes, lines: laid, width: Math.max(0, width), height, columns: at }
}

/* ------------------------------------------------------------------------ *
 * The Map always fits: nobody pans or zooms it
 * ------------------------------------------------------------------------ */

/**
 * The farthest out any step is drawn (`zoomFloorOf` of each): React Flow's own floor. Below a step's floor the Map steps
 * down to smaller nodes instead of shrinking words; it never zooms past 1.
 */
export const LEGIBLE_ZOOM = Math.min(...STEPS.map(zoomFloorOf))

/** The room a fit leaves around the Map, in CSS pixels across (half on each side); less in a small module (`roomOf`). */
export const FIT_ROOM = 64

/** The room around the Map in a module this big: `FIT_ROOM`, or a sixth of its shorter side when that is less. */
export const roomOf = (area: Area): number => Math.min(FIT_ROOM, Math.floor(Math.min(area.width, area.height) / 6))

/** The module's area, in CSS pixels, as measured. */
export interface Area {
  width: number
  height: number
}

/** Where the flow stands in the module: React Flow's viewport. */
export interface Viewport {
  x: number
  y: number
  zoom: number
}

/** How the Map is drawn in an area: at which step, which way, laid out how, and where it stands. */
export interface Fit {
  step: Step
  layout: Layout & { columns: ColumnAt[] }
  viewport: Viewport
}

/**
 * How the whole Map fits an area, always all of it and never smaller than its step's floor (`zoomFloorOf`, so no words
 * on screen are smaller than `TEXT_FLOOR`): the first step, from full
 * to minimal, at which it does. At each step it is laid out both ways (in columns, only top down) and the way that is
 * bigger in this area is taken, so a wide area runs left to right and a tall one top down; when both fit at 1, the
 * area's shape decides. Sub-spaces no line joins are a grid instead (`gridOf`), of whichever number of columns is
 * biggest in this area. Then it is centred, the room around it. Null when even minimal nodes do not fit: the module
 * shows one button instead (`MapButton`). An area not measured yet (0) gets the full Map left to right at 1. `top`: the
 * band at the area's top that the Map's notes and buttons float in, which the Map stays below. Pure.
 */
export function fitOf(
  nodes: readonly { key: string }[],
  lines: readonly LineIn[],
  columns: readonly { key: string; nodes: readonly { key: string }[] }[] | null,
  whole: Area,
  top = 0,
): Fit | null {
  const area = { width: whole.width, height: whole.height - top }
  const keys = new Set(nodes.map((one) => one.key))
  const unlinked = !lines.some((line) => line.from !== line.to && keys.has(line.from) && keys.has(line.to))
  const laidAt = (step: Step): (Layout & { columns: ColumnAt[] })[] => {
    /* All side by side first (it wins a tie), then fewer to a band, down to one column under another. */
    if (columns) return columns.map((_, index) => columnsLayoutOf(columns, lines, step, columns.length - index))
    /* No line among them: every grid, from one column to one row, and the one that is biggest in the area is taken. */
    if (unlinked && nodes.length > 1) return nodes.map((_, index) => ({ ...gridOf(nodes, index + 1, step), columns: [] }))
    const ways: Direction[] = area.width >= area.height ? ['LR', 'TB'] : ['TB', 'LR']
    return ways.map((way) => ({ ...layoutOf(nodes, lines, way, step), columns: [] }))
  }
  if (whole.width <= 0 || whole.height <= 0) {
    const layout = columns ? columnsLayoutOf(columns, lines, 'full') : { ...layoutOf(nodes, lines, 'LR', 'full'), columns: [] }
    return { step: 'full', layout, viewport: { x: FIT_ROOM / 2, y: top + FIT_ROOM / 2, zoom: 1 } }
  }
  if (area.height <= 0) return null
  const room = roomOf(area)
  for (const step of STEPS) {
    let best: { layout: Layout & { columns: ColumnAt[] }; zoom: number; shape: number } | null = null
    for (const layout of laidAt(step)) {
      const zoom = Math.min(1, (area.width - room) / Math.max(layout.width, 1), (area.height - room) / Math.max(layout.height, 1))
      /* Sections stay side by side, in their order, whenever that fits: a band more only where it does not. */
      if (columns && best && best.zoom >= zoomFloorOf(step) - 1e-9) break
      /* Grids that fit equally (all at 1, in a big area): the one shaped most like the area, so it fills it. */
      const shape = Math.abs(Math.log(layout.width / layout.height / (area.width / area.height)))
      if (!best || zoom > best.zoom + 1e-6 || (unlinked && Math.abs(zoom - best.zoom) <= 1e-6 && shape < best.shape)) best = { layout, zoom, shape }
    }
    if (best && best.zoom >= zoomFloorOf(step) - 1e-9) {
      const { layout, zoom } = best
      return { step, layout, viewport: { x: round((area.width - layout.width * zoom) / 2), y: round(top + (area.height - layout.height * zoom) / 2), zoom } }
    }
  }
  return null
}

/**
 * The column a point on the canvas is in: the one it is over, or the nearest when it is in a gap. `y`: how far down,
 * where the columns stand in bands; a column's band reaches down to the next band's top.
 */
export function columnAt(columns: readonly ColumnAt[], x: number, y = 0): string | null {
  const tops = [...new Set(columns.map((column) => column.y))].sort((p, q) => p - q)
  const band = tops.filter((top) => top <= y).at(-1) ?? tops[0]
  let best: { key: string; far: number } | null = null
  for (const column of columns) {
    if (column.y !== band) continue
    const far = x < column.x ? column.x - x : x > column.x + column.width ? x - column.x - column.width : 0
    if (!best || far < best.far) best = { key: column.key, far }
  }
  return best?.key ?? null
}
