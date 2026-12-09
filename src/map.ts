import {
  SHARES_MEANS,
  SPACE_STATE_WORDS,
  chainOf,
  eachSpace,
  mapSpaces,
  type ParentMark,
  type SpaceEdge,
  type SpaceKehikko,
  type SpaceStepRow,
  type SpaceLinkAct,
  type SpaceLinkBy,
  type SpaceChain,
  type SpaceLinkKind,
  type SpaceState,
  type SpaceStateRow,
  type SpacesLinksResult,
  type SpacesStatesResult,
  type SpacesTreeResult,
  type Unconnected,
} from 'kehikot-module-protocol'

/**
 * The Map, as rules: what the three reads of the spaces' map (`spaces.tree`, `spaces.links`, `spaces.states`,
 * protocol 2.132.0; each space's kehikko and the plans' steps not started yet, 2.134.0) come to as one tree of nodes
 * and a list of edges (`mapOf`, walking the tree with the protocol's `mapSpaces`/`eachSpace`); the Map of one space (`flowOf`: its
 * direct children and the lines between them, the same at every depth, Root included); how those children are laid out
 * left to right in the order of its chain (`layoutSpace`, from the protocol's `chainOf`, 2.145.0); and the words a node and a line are said in. Pure: no `window`,
 * no `node:fs`, so the page and the MCP door read the same rules and every rule is a line in a test.
 */

/** A node's key: its path of ids joined by `/`. */
export const nodeKey = (path: readonly string[]): string => path.join('/')

/** The root space's name: the project's own space, which holds its top-level spaces. */
export const ROOT_NAME = 'Root'

/** A step of a plan that has no space yet (a ghost): which step, and the plan's module as the person reads it. */
export interface GhostStep {
  module: string
  id: string
  plan: string | null
}

/** One space of the project, with what the host says of it — or a step of a plan not started yet (`ghost`). */
export interface MapNode {
  /** Its own id: a space's id, or for a ghost `~<module>~<step>` (the host's ghost key, under its top-level space). */
  id: string
  key: string
  /** Its path of ids, root first. */
  path: string[]
  name: string
  /** The one kehikko the space uses (its own, or the one above it); null for a ghost or when the host does not say. */
  kehikko: SpaceKehikko | null
  /** Set for a step of a plan that has no space yet: drawn, never gone into or opened. */
  ghost: GhostStep | null
  state: SpaceState
  why: string
  /** How many open watches of its parent space's conversation name it. */
  watched: number
  /** For a parent of sub-spaces: whether it runs them; null when it is no parent (or the host does not say). */
  parent: ParentMark | null
  /** The person finished it (or a space it is under). */
  finished: boolean
  children: MapNode[]
}

/** One edge, keyed by its ends' node keys. `key` is the host's (`linkKey`, or the plan edge's own). */
export interface MapEdge {
  key: string
  from: string
  to: string
  /** The ends as paths, as `spaces.link` takes them. */
  fromPath: string[]
  toPath: string[]
  kind: SpaceLinkKind
  source: 'link' | 'plan'
  by: SpaceLinkBy | null
  why: string | null
  stacked: boolean
  plan: string | null
}

/** The whole Map of a project as the three reads say it. */
export interface MapRead {
  nodes: MapNode[]
  edges: MapEdge[]
  /** The root's own switch: whether the project's own space runs its top-level spaces. */
  root: ParentMark | null
  /** The root space's own kehikko, as each node says its own. */
  rootKehikko: SpaceKehikko | null
  /** Why the links file does not read, or null. */
  off: string | null
}

const IDLE: Pick<SpaceStateRow, 'state' | 'why' | 'watched' | 'parent' | 'finished'> = { state: 'idle', why: '', watched: 0, parent: null, finished: false }

/** A ghost's id under its space: the host's own spelling (`<top>/~<module>~<step>`), so a key is the same on both sides. */
export const ghostId = (step: Pick<SpaceStepRow, 'module' | 'id'>): string => `~${step.module}~${step.id}`

/**
 * The three reads as one Map. A state the host did not say is `idle`, with no why. The plans' steps with no space
 * (`states.steps`, 2.134.0) are ghosts under the space whose plan they are, and their plan order is drawn as edges from
 * the steps (an order between two started spaces comes in `links` already). Pure.
 */
export function mapOf(
  tree: Omit<SpacesTreeResult, 'root' | 'holds'> & Partial<Pick<SpacesTreeResult, 'root' | 'holds'>>,
  links: SpacesLinksResult,
  states: Omit<SpacesStatesResult, 'steps'> & Partial<Pick<SpacesStatesResult, 'steps'>>,
): MapRead {
  const byKey = new Map(states.states.map((row) => [nodeKey(row.space), row]))
  const finished = new Set(tree.finished.map(nodeKey))
  const under = (key: string) => finished.has(key) || [...finished].some((one) => key.startsWith(`${one}/`))
  const steps = states.steps ?? []
  /* Where each step is on the Map: its space's key, or its ghost's. */
  const stepKey = new Map(steps.map((step) => [`${step.module}:${step.id}`, step.space ? nodeKey(step.space) : nodeKey([step.top, ghostId(step)])]))
  const ghostsUnder = new Map<string, MapNode[]>()
  for (const step of steps) {
    if (step.space) continue
    const path = [step.top, ghostId(step)]
    const list = ghostsUnder.get(step.top) ?? []
    list.push({ id: ghostId(step), key: nodeKey(path), path, name: step.title || step.id, kehikko: null, ghost: { module: step.module, id: step.id, plan: step.plan }, state: step.state as SpaceState, why: step.why, watched: 0, parent: null, finished: false, children: [] })
    ghostsUnder.set(step.top, list)
  }
  const nodes = mapSpaces(tree.tree, (node, path, children: MapNode[]): MapNode => {
    const key = nodeKey(path)
    const row = byKey.get(key) ?? IDLE
    return {
      id: node.id,
      key,
      path,
      name: node.name || node.id,
      kehikko: node.kehikko ?? null,
      ghost: null,
      state: row.state as SpaceState,
      why: row.why,
      watched: row.watched,
      parent: row.parent,
      finished: row.finished || under(key),
      children: [...children, ...(ghostsUnder.get(key) ?? [])],
    }
  })
  const planEdges: MapEdge[] = []
  for (const step of steps) {
    for (const before of step.after) {
      const from = steps.find((one) => one.module === step.module && one.id === before)
      if (!from || (from.space && step.space)) continue
      const a = stepKey.get(`${from.module}:${from.id}`)!
      const b = stepKey.get(`${step.module}:${step.id}`)!
      planEdges.push({ key: `plan:${a}>${b}`, from: a, to: b, fromPath: a.split('/'), toPath: b.split('/'), kind: 'blocks', source: 'plan', by: null, why: null, stacked: false, plan: step.plan })
    }
  }
  return {
    nodes,
    edges: [...links.edges.map(edgeOf), ...planEdges],
    root: states.root.parent,
    rootKehikko: tree.root?.kehikko ?? null,
    off: links.off,
  }
}

const edgeOf = (edge: SpaceEdge): MapEdge => ({
  key: edge.key,
  from: nodeKey(edge.from),
  to: nodeKey(edge.to),
  fromPath: [...edge.from],
  toPath: [...edge.to],
  kind: edge.kind,
  source: edge.source,
  by: edge.by,
  why: edge.why,
  stacked: edge.stacked,
  plan: edge.plan,
})

/** Every node of a forest, depth first: the protocol's one walk of a tree of spaces (`eachSpace`). */
export function eachNode(nodes: readonly MapNode[]): MapNode[] {
  return eachSpace(nodes).map((one) => one.node)
}

/* ------------------------------------------------------------------------ *
 * The Map of one space: its children, as a flow
 * ------------------------------------------------------------------------ */

/**
 * A line of one space's Map. A link between two of its children is the edge itself. A link between spaces under two
 * different children (made across branches) is drawn between those two children, `carried` from below: one line per
 * pair and kind, holding every edge it stands for.
 */
export interface FlowEdge extends MapEdge {
  carried?: MapEdge[]
}

/** One space's Map: its direct sub-spaces and the lines between them. */
export interface Flow {
  /** The space shown, by path; `[]` is Root. The deepest of the asked path that is still there. */
  at: string[]
  /** Root, then each space down to the one shown: the breadcrumb back up. */
  crumbs: { path: string[]; name: string }[]
  /** The space shown, when it is not Root. */
  here: MapNode | null
  /** Its children that are not finished, in the tree's order. */
  nodes: MapNode[]
  /** Its children the person finished: folded under one "Finished" line. */
  finished: MapNode[]
  edges: FlowEdge[]
  /**
   * The space's sub-spaces as its chain to done (the protocol's `chainOf`, 2.145.0): their order, the ones linked to no
   * sibling with where each would fit, what is next. Read from the same blocks links and plan order the host reads it
   * from, so the Map says what my_place and the Inbox say. Null with no such space.
   */
  chain: SpaceChain | null
}

/** The "after" edges of a Map: its blocks lines (the links and the plans' order), as `chainOf` takes them. */
const afterEdges = (edges: readonly MapEdge[], strip = 0): { from: string[]; to: string[] }[] =>
  edges.filter((edge) => edge.kind === 'blocks').map((edge) => ({ from: edge.fromPath.slice(strip), to: edge.toPath.slice(strip) }))

/**
 * The chain of a space's children as `chainOf` reads it, from the children and the lines among them alone (each line's
 * ends taken below the children's parent): the order the Map lays them out and lists them in. The same rule at every
 * depth, Root included.
 */
export function chainHere(children: readonly MapNode[], edges: readonly MapEdge[]): SpaceChain {
  const strip = children[0] ? children[0].path.length - 1 : 0
  return chainOf(children, afterEdges(edges, strip), [], (ids) => children.find((one) => one.id === ids[0])?.state === 'done')!
}

/** The child of a space a node key is, or is under; null when it is none of them. */
function childOf(children: readonly MapNode[], key: string): MapNode | null {
  return children.find((child) => key === child.key || key.startsWith(`${child.key}/`)) ?? null
}

/**
 * The Map of the space at `at` ([] is Root): the same rule at every depth. Its nodes are its direct children; its
 * lines are every edge whose two ends are, or are under, two different children. An edge between the children
 * themselves is drawn as it is; one between spaces deeper down is carried up to the two children it runs between,
 * marked so, and shows on no Map above (there both ends are under one child) — so each link shows on exactly one Map,
 * the nearest one where its ends' ancestors are siblings. A path that is no longer there stops at its deepest space
 * that is. Pure.
 */
export function flowOf(map: Pick<MapRead, 'nodes' | 'edges'>, at: readonly string[]): Flow {
  const crumbs: Flow['crumbs'] = [{ path: [], name: ROOT_NAME }]
  let level: readonly MapNode[] = map.nodes
  let here: MapNode | null = null
  const path: string[] = []
  for (const id of at) {
    const node = level.find((one) => one.id === id && !one.ghost)
    if (!node) break
    path.push(id)
    crumbs.push({ path: [...path], name: node.name })
    here = node
    level = node.children
  }
  const lines: FlowEdge[] = []
  const carried = new Map<string, FlowEdge>()
  for (const edge of map.edges) {
    const from = childOf(level, edge.from)
    const to = childOf(level, edge.to)
    if (!from || !to || from === to) continue
    if (from.key === edge.from && to.key === edge.to) {
      lines.push(edge)
      continue
    }
    /* Shares has no direction: one line per pair, whichever end was named first. */
    const [a, b] = edge.kind === 'shares' && to.key < from.key ? [to, from] : [from, to]
    const key = `carried:${edge.kind}:${a.key}>${b.key}`
    const line = carried.get(key) ?? { key, from: a.key, to: b.key, fromPath: a.path, toPath: b.path, kind: edge.kind, source: 'link' as const, by: null, why: null, stacked: false, plan: null, carried: [] }
    line.carried!.push(edge)
    carried.set(key, line)
  }
  const states = new Map(eachNode(map.nodes).map((node) => [node.key, node.state]))
  return {
    at: path,
    crumbs,
    here,
    nodes: level.filter((one) => !one.finished),
    finished: level.filter((one) => one.finished),
    edges: [...lines, ...carried.values()],
    chain: chainOf(map.nodes, afterEdges(map.edges), path, (ids) => states.get(nodeKey(ids)) === 'done'),
  }
}

/* ------------------------------------------------------------------------ *
 * Laying out one space's Map, and its lines
 * ------------------------------------------------------------------------ */

/** A box's size and the gaps between them, in CSS pixels. Fixed, so the lines are known without measuring. */
export const BOX = { width: 200, height: 96, gapX: 64, gapY: 24, pad: 12 } as const

/** Below this width the Map is a list in flow order rather than a drawing: the boxes would not fit side by side. */
export const NARROW = 2 * BOX.width + BOX.gapX + 2 * BOX.pad

/** One line between two boxes of a space's Map: its edge, its SVG path and where its label sits. */
export interface MapLine {
  edge: FlowEdge
  d: string
  /** The middle of the line, where its label is. */
  mid: { x: number; y: number }
}

export interface SpaceLayout {
  boxes: Map<string, { x: number; y: number }>
  /** The column of each box: 0 for one that waits for nothing here. */
  columns: Map<string, number>
  width: number
  height: number
  lines: MapLine[]
}

/**
 * Each child's column in its chain (`chainHere`): one right of the last sibling it comes directly after, so every
 * blocks line runs left to right; 0 for one that comes after none. Shares do not move a box. A loop, which the host
 * refuses, is cut where `chainOf` cuts it. By node key.
 */
function chainColumns(children: readonly MapNode[], chain: SpaceChain): Map<string, number> {
  const columns = new Map<string, number>()
  const keyOf = (ids: readonly string[]): string | undefined => children.find((one) => one.id === ids[0])?.key
  chain.order.forEach((ids, at) => {
    const before = chain.after[at]!.map((one) => columns.get(keyOf(one) ?? '')).filter((one): one is number => one !== undefined)
    columns.set(keyOf(ids)!, before.length ? Math.max(...before) + 1 : 0)
  })
  return columns
}

/**
 * The boxes of a space's children, laid out in columns by its chain (`chainColumns`); children in one column keep the
 * chain's order. Then one line per edge whose two ends are boxes here. Pure.
 */
export function layoutSpace(children: readonly MapNode[], edges: readonly FlowEdge[]): SpaceLayout {
  const ends = edges
    .map((edge) => ({ edge, from: childOf(children, edge.from), to: childOf(children, edge.to) }))
    .filter((one): one is { edge: FlowEdge; from: MapNode; to: MapNode } => one.from !== null && one.to !== null && one.from !== one.to)
  const chain = chainHere(children, edges)
  const columns = chainColumns(children, chain)
  const inOrder = chain.order.map((ids) => children.find((one) => one.id === ids[0])!)
  const rows = new Map<number, number>()
  const boxes = new Map<string, { x: number; y: number }>()
  for (const child of inOrder) {
    const column = columns.get(child.key)!
    const row = rows.get(column) ?? 0
    rows.set(column, row + 1)
    boxes.set(child.key, { x: BOX.pad + column * (BOX.width + BOX.gapX), y: BOX.pad + row * (BOX.height + BOX.gapY) })
  }
  const across = Math.max(1, ...[...columns.values()].map((one) => one + 1))
  const deepest = Math.max(1, ...rows.values())
  const lines = ends.map(({ edge, from, to }) => lineBetween(edge, boxes.get(from.key)!, boxes.get(to.key)!))
  return {
    boxes,
    columns,
    width: BOX.pad * 2 + across * BOX.width + (across - 1) * BOX.gapX,
    height: BOX.pad * 2 + deepest * BOX.height + (deepest - 1) * BOX.gapY + BOX.gapY * 2,
    lines,
  }
}

/** The children in their chain's order (`chainHere`), for the narrow list, each with its column. */
export function flowOrder(children: readonly MapNode[], edges: readonly FlowEdge[]): { node: MapNode; column: number }[] {
  const chain = chainHere(children, edges)
  const columns = chainColumns(children, chain)
  return chain.order.map((ids) => children.find((one) => one.id === ids[0])!).map((node) => ({ node, column: columns.get(node.key) ?? 0 }))
}

/** One line: rightward from the side of one box to the side of the next, or a loop under both when they share a column or run back. */
function lineBetween(edge: FlowEdge, a: { x: number; y: number }, b: { x: number; y: number }): MapLine {
  if (b.x > a.x) {
    const x1 = a.x + BOX.width
    const y1 = a.y + BOX.height / 2
    const x2 = b.x
    const y2 = b.y + BOX.height / 2
    const mx = (x1 + x2) / 2
    return { edge, d: `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`, mid: { x: mx, y: (y1 + y2) / 2 } }
  }
  const x1 = a.x + BOX.width / 2
  const x2 = b.x + BOX.width / 2
  const y1 = a.y + BOX.height
  const y2 = b.y + BOX.height
  const dip = Math.max(y1, y2) + BOX.gapY * 1.5
  return { edge, d: `M${x1} ${y1} C${x1} ${dip} ${x2} ${dip} ${x2} ${y2}`, mid: { x: (x1 + x2) / 2, y: dip - BOX.gapY * 0.4 } }
}

/* ------------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------------ */

/** How many sub-spaces a node has, in words. */
export function subSpacesSaid(node: Pick<MapNode, 'children'>): string {
  const n = node.children.length
  return n === 0 ? 'no sub-spaces' : `${n} sub-space${n === 1 ? '' : 's'}`
}

/** What a node says of the spaces under it in one line: how many, and how many of them are in each state. */
export function childrenSaid(node: Pick<MapNode, 'children'>): string {
  const states = node.children.map((one) => one.state)
  if (!states.length) return 'no sub-spaces'
  const count = (state: SpaceState) => states.filter((one) => one === state).length
  return [
    subSpacesSaid(node),
    count('you') ? `${count('you')} ${SPACE_STATE_WORDS.you}` : '',
    count('working') ? `${count('working')} working` : '',
    count('blocked') ? `${count('blocked')} blocked` : '',
    `${count('done')} done`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** What a ghost says it is: a step of a plan with no space yet. */
export const ghostSaid = (ghost: GhostStep): string => `Not started: a step of ${ghost.plan ? `the plan in ${ghost.plan}` : 'a plan'}, with no space yet.`

/** Which kehikko a space uses, in words: its own, or the one above it. */
export const kehikkoSaid = (kehikko: SpaceKehikko): string =>
  kehikko.own ? `Its kehikko: ${kehikko.name || kehikko.key}.` : `Its kehikko: ${kehikko.name || kehikko.key}, the one of the space above it.`

/** A node's whole spoken name: its name, state, why, its kehikko, and its sub-spaces — or, for a ghost, that it is a step not started. */
export function nodeSaid(node: MapNode): string {
  if (node.ghost) return [node.name, SPACE_STATE_WORDS[node.state], node.why, ghostSaid(node.ghost)].filter(Boolean).join(', ')
  return [node.name, SPACE_STATE_WORDS[node.state], node.why, node.kehikko ? kehikkoSaid(node.kehikko) : '', childrenSaid(node), node.parent ? parentSaid(node.parent, node.name).label : ''].filter(Boolean).join(', ')
}

/**
 * What a sub-space linked to no sibling says (`chain.unconnected`), with where it would fit: a suggestion, never forced.
 * `names` by node key.
 */
export function unconnectedSaid(one: Unconnected, names: ReadonlyMap<string, string>): string {
  const where = one.after ? `It would fit after ${names.get(nodeKey(one.after)) ?? one.after.at(-1)}.` : 'It would start the chain.'
  return `Not linked to any sibling. ${where} Sub-spaces work best one after another; leave it unlinked only when it depends on none of the others.`
}

/** The badge of a sub-space linked to no sibling. */
export const UNCONNECTED_LABEL = 'Not linked'

/** What a stacked line's icon says, as its tooltip and spoken name. */
export const STACKED_SAID = 'Stacked: the later may start on the earlier’s unmerged branch once its run finished its turn; never rebased by Kehikot.'

/** What a node's eye says: its parent space's conversation watches it, with how many watches. */
export const watchedSaid = (n: number): string => `Its parent space’s conversation watches this (${n} open watch${n === 1 ? '' : 'es'}); remove one in that space’s log.`

/** What a parent space's switch says, and what pressing it does. */
export const parentSaid = (mark: ParentMark, name: string): { label: string; title: string } =>
  mark === 'off'
    ? { label: 'Sub-spaces: with you', title: `${name}’s sub-spaces work with you directly; its conversation does not run them. Press to let it run them.` }
    : mark === 'stopped'
      ? { label: 'Sub-spaces: stopped', title: `You stopped ${name}’s running of its sub-spaces. Press to switch its running off.` }
      : { label: 'Sub-spaces: run by it', title: `${name}’s conversation runs its sub-spaces: they report to it and it works them through with you. Press to have them work with you directly.` }

/** Who an edge is, in words. */
export function whoseOf(edge: FlowEdge): string {
  if (edge.carried) return `carried from below: ${edge.carried.length} link${edge.carried.length === 1 ? '' : 's'} between spaces inside these two`
  if (edge.source === 'plan') return `from the plan (${edge.plan ?? 'a plan'})`
  return edge.by ? `an agent’s: ${edge.by.name}${edge.why ? ` — “${edge.why}”` : ''}` : 'yours'
}

/** What an edge says in words: who waits for whom, or who shares with whom. */
export function edgeSaid(edge: Pick<MapEdge, 'from' | 'to' | 'kind'>, names: ReadonlyMap<string, string>): string {
  const from = names.get(edge.from) ?? edge.from
  const to = names.get(edge.to) ?? edge.to
  return edge.kind === 'blocks' ? `${to} waits for ${from}` : `${from} shares with ${to}`
}

/** The legend under the Map. */
export const LEGEND = `Blocks: the later space waits until the earlier is done. Shares: ${SHARES_MEANS} Sibling spaces share without a line. A dotted line marked “from below” stands for links between spaces inside the two it joins.`

/* ------------------------------------------------------------------------ *
 * The person's edits, as calls
 * ------------------------------------------------------------------------ */

/** The params of one `spaces.link` call from the page: the person's, so no token. */
export interface LinkCall {
  act: SpaceLinkAct
  from: string[]
  to: string[]
  kind: SpaceLinkKind
  stacked?: boolean
}

/** The acts the person may press on a line, in the order offered. A carried line and a plan's order are changed elsewhere. */
export function actsOn(edge: FlowEdge): SpaceLinkAct[] {
  if (edge.carried || edge.source !== 'link') return []
  const acts: SpaceLinkAct[] = []
  if (edge.kind === 'blocks') acts.push(edge.stacked ? 'unstack' : 'stack')
  if (edge.by) acts.push('keep', 'take-back')
  else acts.push('remove')
  return acts
}

/** What each act's button says. */
export const ACT_LABEL: Record<SpaceLinkAct, string> = {
  add: 'Link',
  remove: 'Remove',
  'take-back': 'Take back',
  keep: 'Keep',
  stack: 'Start on its unmerged branch',
  unstack: 'Wait for the merge',
}

/** One act on one line, as the `spaces.link` call the page makes. */
export function linkCall(edge: Pick<MapEdge, 'fromPath' | 'toPath' | 'kind'>, act: SpaceLinkAct): LinkCall {
  return { act, from: [...edge.fromPath], to: [...edge.toPath], kind: edge.kind }
}

/** A new link between two siblings, as the `spaces.link` call the page makes; null when it is no link (one end twice). */
export function addCall(from: MapNode, to: MapNode, kind: SpaceLinkKind, stacked = false): LinkCall | null {
  if (from.key === to.key || from.ghost || to.ghost) return null
  return { act: 'add', from: [...from.path], to: [...to.path], kind, ...(kind === 'blocks' && stacked ? { stacked: true } : {}) }
}

/** The person's switch of a parent's running of its sub-spaces, as the `spaces.parent` call: `[]` is the root. */
export function parentCall(path: readonly string[], mark: ParentMark): { space: string[]; runs: boolean } {
  return { space: [...path], runs: mark !== 'on' }
}

/** Opening a space on the canvas: `view.goto` with the space and its epic (its first id). */
export function gotoParams(path: readonly string[]): { epic: string; space: string[] } | null {
  return path.length ? { epic: path[0]!, space: [...path] } : null
}
