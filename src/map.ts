import {
  SERVICE_CALL_SAYS,
  SPACE_STATE_WORDS,
  chainOf,
  eachSpace,
  hostTooOld,
  mapSpaces,
  type ParentMark,
  type ServicesCallResult,
  type SpaceEdge,
  type SpaceKehikko,
  type SpaceLinkAct,
  type SpaceLinkBy,
  type SpaceChain,
  type SpaceLinkKind,
  type SpaceState,
  type SpaceStateRow,
  type SpacesLinksResult,
  type SpacesStatesResult,
  type SpacesTreeResult,
} from 'kehikot-module-protocol'

/**
 * The Map, as rules: what the three reads of the spaces' map (`spaces.tree`, `spaces.links`, `spaces.states`,
 * protocol 2.132.0; each space's kehikko, 2.134.0) come to as one tree of nodes
 * and a list of edges (`mapOf`, walking the tree with the protocol's `mapSpaces`/`eachSpace`); the Map of one space (`flowOf`: its
 * direct children and the lines between them, the same at every depth, Root included); those children as a numbered
 * path in the order of its chain (`roadmapOf`, from the protocol's `chainOf`, 2.145.0); what each card says and offers
 * (`badgeOf`, `actionsOf`); and every word the page says, errors included (`failureSaid`). Pure: no `window`,
 * no `node:fs`, so the page and the MCP door read the same rules and every rule is a line in a test.
 */

/** A node's key: its path of ids joined by `/`. */
export const nodeKey = (path: readonly string[]): string => path.join('/')

/** The root space's name: the project's own space, which holds its top-level spaces. */
export const ROOT_NAME = 'Root'

/**
 * One space of the project, with what the host says of it. Only spaces are nodes: a plan's step with no space belongs
 * to the module that keeps the plan, and a ref to the tracker, so neither is a child of anything here.
 */
export interface MapNode {
  /** Its own id: a space's id. */
  id: string
  key: string
  /** Its path of ids, root first. */
  path: string[]
  name: string
  /** The one kehikko the space uses (its own, or the one above it); null when the host does not say. */
  kehikko: SpaceKehikko | null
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


/**
 * The three reads as one Map. A state the host did not say is `idle`, with no why. Its nodes are the spaces of the
 * tree and nothing else: the plans' steps with no space (`states.steps`) are the plan module's to show, never children
 * here (an order between two started spaces comes in `links` already). Pure.
 */
export function mapOf(
  tree: Omit<SpacesTreeResult, 'root' | 'holds'> & Partial<Pick<SpacesTreeResult, 'root' | 'holds'>>,
  links: SpacesLinksResult,
  states: Omit<SpacesStatesResult, 'steps'> & Partial<Pick<SpacesStatesResult, 'steps'>>,
): MapRead {
  const byKey = new Map(states.states.map((row) => [nodeKey(row.space), row]))
  const finished = new Set(tree.finished.map(nodeKey))
  const under = (key: string) => finished.has(key) || [...finished].some((one) => key.startsWith(`${one}/`))
  const nodes = mapSpaces(tree.tree, (node, path, children: MapNode[]): MapNode => {
    const key = nodeKey(path)
    const row = byKey.get(key) ?? IDLE
    return {
      id: node.id,
      key,
      path,
      name: node.name || node.id,
      kehikko: node.kehikko ?? null,
      state: row.state as SpaceState,
      why: row.why,
      watched: row.watched,
      parent: row.parent,
      finished: row.finished || under(key),
      children,
    }
  })
  return {
    nodes,
    edges: links.edges.map(edgeOf),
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
    const node = level.find((one) => one.id === id)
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
  return {
    at: path,
    crumbs,
    here,
    nodes: level.filter((one) => !one.finished),
    finished: level.filter((one) => one.finished),
    edges: [...lines, ...carried.values()],
  }
}

/* ------------------------------------------------------------------------ *
 * One space's sub-spaces as a path: the order IS the "waits for" links
 * ------------------------------------------------------------------------ */

/**
 * Each child's column in its chain (`chainHere`): one more than the last sibling it comes directly after; 0 for one
 * that comes after none. Shares move nothing. A loop, which the host refuses, is cut where `chainOf` cuts it. By node
 * key. A child's number on the path is its column plus one, so two that may run side by side share a number.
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

/** The children in their chain's order (`chainHere`), each with its column. */
export function flowOrder(children: readonly MapNode[], edges: readonly FlowEdge[]): { node: MapNode; column: number }[] {
  const chain = chainHere(children, edges)
  const columns = chainColumns(children, chain)
  return chain.order.map((ids) => children.find((one) => one.id === ids[0])!).map((node) => ({ node, column: columns.get(node.key) ?? 0 }))
}

/** One sub-space in its place on the path. */
export interface PathStep {
  node: MapNode
  /** Its number on the path: 1 for one that waits for nothing here, one more than the last it waits for otherwise. */
  number: number
  /** The sub-spaces here it waits for: every blocks line into it (a link, one from inside, a plan's order). */
  after: MapNode[]
  /** It waits for exactly the step listed just above it: the arrow between them says so, and the card says nothing more. */
  followsAbove: boolean
  /** The sub-spaces here it shares with: said on the card in a short line. */
  shares: MapNode[]
}

/**
 * A space's sub-spaces as a roadmap: `steps`, those with at least one "waits for" line, in the order of the chain
 * (`flowOrder`) — the path IS those lines, so there is no separate list of "X waits for Y" — and `loose`, the ones no
 * line orders yet, in the tree's order. `nodes` are the ones shown; `all` every sub-space here (a done one hidden by
 * the Show switch is still what another waits for). The same rule at every depth, Root included. Pure.
 */
export function roadmapOf(nodes: readonly MapNode[], edges: readonly FlowEdge[], all: readonly MapNode[] = nodes): { steps: PathStep[]; loose: MapNode[] } {
  const byKey = new Map(all.map((node) => [node.key, node]))
  const blocks = edges.filter((edge) => edge.kind === 'blocks')
  const ordered = (node: MapNode) => blocks.some((edge) => edge.from === node.key || edge.to === node.key)
  const ends = (keys: string[]) => [...new Set(keys)].map((key) => byKey.get(key)).filter((one): one is MapNode => one !== undefined)
  const steps: PathStep[] = []
  for (const { node, column } of flowOrder(nodes, edges)) {
    if (!ordered(node)) continue
    const after = ends(blocks.filter((edge) => edge.to === node.key).map((edge) => edge.from))
    const above = steps.at(-1)?.node
    const shares = ends(edges.filter((edge) => edge.kind === 'shares' && (edge.from === node.key || edge.to === node.key)).map((edge) => (edge.from === node.key ? edge.to : edge.from)))
    steps.push({ node, number: column + 1, after, followsAbove: above !== undefined && after.length === 1 && after[0]!.key === above.key, shares })
  }
  return { steps, loose: nodes.filter((node) => !ordered(node)) }
}

/* ------------------------------------------------------------------------ *
 * A card: its badge and its buttons
 * ------------------------------------------------------------------------ */

/** How loud a badge is: `strong` asks for the person, `calm` says work goes on, `quiet` is the normal state. Never colour alone: the word says it. */
export type BadgeTone = 'strong' | 'calm' | 'quiet'

/**
 * A card's status, as a labelled badge: always a word, never an icon alone. A blocked space names what it waits for
 * when that is a sub-space here that is not done ("Waiting for Build"); "Blocked" when the host says it waits for
 * something the Map does not show. `title` adds the host's why; the word alone carries the meaning.
 */
export function badgeOf(node: Pick<MapNode, 'state' | 'why'>, after: readonly Pick<MapNode, 'name' | 'state'>[] = []): { label: string; tone: BadgeTone; title: string } {
  const title = (label: string) => (node.why ? `${label}: ${node.why}` : label)
  switch (node.state) {
    case 'you':
      return { label: 'Needs you', tone: 'strong', title: title('Needs you') }
    case 'working':
      return { label: 'Working', tone: 'calm', title: title('Working') }
    case 'blocked': {
      const waiting = after.filter((one) => one.state !== 'done').map((one) => one.name)
      const label = waiting.length ? `Waiting for ${waiting.join(', ')}` : 'Blocked'
      return { label, tone: 'quiet', title: title(label) }
    }
    case 'ready':
      return { label: 'Ready to start', tone: 'quiet', title: title('Ready to start') }
    case 'done':
      return { label: 'Done', tone: 'quiet', title: title('Done') }
    default:
      return { label: 'Not started', tone: 'quiet', title: title('Not started') }
  }
}

/** What a card's buttons do: start agent work in that space, stop the work the Map started there, or go there. */
export type CardAction = 'start' | 'stop' | 'open'

/**
 * A card's buttons, the first being its primary action: Start where nobody is on it and nothing holds it; Stop where
 * work this page started runs (a module stops only what it started: `agent.tasks.stop`); Open everywhere else, and
 * as the second button. A blocked or done space only opens. The same at every depth.
 */
export function actionsOf(state: SpaceState, startedHere: boolean): CardAction[] {
  if (state === 'idle' || state === 'ready') return ['start', 'open']
  if (state === 'working') return startedHere ? ['stop', 'open'] : ['open']
  if (state === 'you') return startedHere ? ['open', 'stop'] : ['open']
  return ['open']
}

/** Whether a card's first button is drawn as its primary one: not on a space that is done or waits. */
export const primaryLoud = (state: SpaceState): boolean => state !== 'done' && state !== 'blocked'

/** What each card button says. Words, never an icon alone. */
export const ACTION_LABEL: Record<CardAction, string> = { start: 'Start', stop: 'Stop', open: 'Open' }

/** What each card button says to a screen reader and in its tooltip. */
export const actionSaid = (action: CardAction, name: string): string =>
  action === 'start' ? `Start agent work in ${name}` : action === 'stop' ? `Stop the work Map started in ${name}` : `Open ${name} on its kehikko`

/**
 * What Start asks Kehikot for (`services.call` → `agent.tasks.start`, 2.116.0; `space`, 2.138.0): a new conversation
 * with the agent the person picks in Kehikot's own dialog, in that space's worktree, with this brief. The same words
 * for every agent module and at every depth: a space with sub-spaces is worked through in their order.
 */
export function startBody(node: Pick<MapNode, 'name' | 'path'>): { title: string; brief: string; space: string[] } {
  return {
    title: `Work on ${node.name}`.slice(0, 200),
    brief:
      `Work on the space “${node.name}”. Start by reading what it is for: its notes, its plans and the tracker items it holds. `
      + 'If it has sub-spaces, work through them in their order. '
      + 'When you finish, are blocked or need a decision, say so to the space above it.',
    space: [...node.path],
  }
}

/** What Stop asks Kehikot for (`agent.tasks.stop`, 2.125.0; `forSpace`, 2.138.0): the latest work Map started in that space. */
export const stopBody = (node: Pick<MapNode, 'path'>): { forSpace: string[] } => ({ forSpace: [...node.path] })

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

/**
 * What a card says of the states under it, only where there is something to say: how many need the person, are at
 * work or wait, and how far along they are. Null for a space with no sub-spaces. The count itself is on the button
 * that goes into it (`subSpacesSaid`).
 */
export function subStatesSaid(node: Pick<MapNode, 'children'>): string | null {
  const states = node.children.map((one) => one.state)
  if (!states.length) return null
  const count = (state: SpaceState) => states.filter((one) => one === state).length
  const done = count('done')
  return [
    count('you') ? `${count('you')} ${SPACE_STATE_WORDS.you}` : '',
    count('working') ? `${count('working')} working` : '',
    count('blocked') ? `${count('blocked')} waiting` : '',
    done === states.length ? 'all done' : `${done} of ${states.length} done`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Which kehikko a space uses, in words: its own, or the one above it. */
export const kehikkoSaid = (kehikko: SpaceKehikko): string =>
  kehikko.own ? `Its kehikko: ${kehikko.name || kehikko.key}.` : `Its kehikko: ${kehikko.name || kehikko.key}, the one of the space above it.`

/** A node's whole spoken name: its name, its badge's word, the host's why, its kehikko, and its sub-spaces. */
export function nodeSaid(node: MapNode, after: readonly Pick<MapNode, 'name' | 'state'>[] = []): string {
  return [node.name, badgeOf(node, after).label, node.why, node.kehikko ? kehikkoSaid(node.kehikko) : '', childrenSaid(node)].filter(Boolean).join(', ')
}

/**
 * The line under a card's name, or null when nothing is going on there: a conversation waits for the person or is at
 * work. A blocked space's badge already names what it waits for; only when it cannot ("Blocked") is the host's why
 * said. An idle, ready or done space says nothing: that is the normal state, and its badge names it. Pure.
 */
export function activityOf(node: Pick<MapNode, 'state' | 'why'>, after: readonly Pick<MapNode, 'name' | 'state'>[] = []): string | null {
  if (!node.why) return null
  if (node.state === 'you' || node.state === 'working') return node.why
  return node.state === 'blocked' && badgeOf(node, after).label === 'Blocked' ? node.why : null
}

/**
 * Whether a space's sub-spaces have no links at all between them: no blocks, no shares, nothing carried from below,
 * no plan's order. Then the page offers the host's skill that orders them (`GetStarted`), and holds back the legend until
 * there is a line for it to explain. Fewer than two sub-spaces have nothing to link.
 */
export const unlinked = (flow: Pick<Flow, 'nodes' | 'edges'>): boolean => flow.nodes.length > 1 && flow.edges.length === 0

/**
 * The one short line the link editor says under a link, only where there is something to say: an agent added it (and
 * why), it may start before the merge, it was made between spaces inside these two, or a plan orders it. Null for the
 * person's own plain link.
 */
export function linkNote(edge: FlowEdge, names: ReadonlyMap<string, string>): string | null {
  if (edge.carried) return 'Set between spaces inside these two. Change it there.'
  if (edge.source === 'plan') return `Set by ${edge.plan ?? 'a plan'}. Change it there.`
  const notes = [
    edge.by ? `Added by ${edge.by.name}${edge.why ? `: “${edge.why}”` : '.'}` : '',
    edge.kind === 'blocks' && edge.stacked ? `Can start before ${names.get(edge.from) ?? edge.from} is merged.` : '',
  ].filter(Boolean)
  return notes.length ? notes.join(' ') : null
}

/** What an edge says in words: who waits for whom, or who shares with whom. */
export function edgeSaid(edge: Pick<MapEdge, 'from' | 'to' | 'kind'>, names: ReadonlyMap<string, string>): string {
  const from = names.get(edge.from) ?? edge.from
  const to = names.get(edge.to) ?? edge.to
  return edge.kind === 'blocks' ? `${to} waits for ${from}` : `${from} shares with ${to}`
}

/** How many links an agent added that the person has not kept or taken back: said on the editor's button. */
export const toReview = (edges: readonly FlowEdge[]): number => edges.filter((edge) => !edge.carried && edge.source === 'link' && edge.by).length

/** The one sentence above the host's skill (`PAGE_SKILLS`) when none of the sub-spaces is in order yet (`unlinked`). */
export const GET_STARTED_LEDE = 'These sub-spaces have no order yet. An agent can put them in order, one after another to done, for you.'

/** The same, for a space with no sub-spaces: no blank Map. */
export const EMPTY_LEDE = (name: string): string => `${name} has no sub-spaces yet. An agent can plan them for you, as a roadmap to done.`

/** The two kinds of link, one short line each: said only in the link editor. */
export const LINK_MEANS: Record<SpaceLinkKind, string> = {
  blocks: 'Waits for: a step starts once the one it waits for is done.',
  shares: 'Shares with: the two see each other’s work; neither waits.',
}

/** The heading over the sub-spaces no link orders yet, when some others are in order. */
export const LOOSE_SAID = 'Not in the order yet'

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
  add: 'Add',
  remove: 'Remove',
  'take-back': 'Take back',
  keep: 'Keep',
  stack: 'Start before merge',
  unstack: 'Wait for merge',
}

/** One act on one line, as the `spaces.link` call the page makes. */
export function linkCall(edge: Pick<MapEdge, 'fromPath' | 'toPath' | 'kind'>, act: SpaceLinkAct): LinkCall {
  return { act, from: [...edge.fromPath], to: [...edge.toPath], kind: edge.kind }
}

/** A new link between two siblings, as the `spaces.link` call the page makes; null when it is no link (one end twice). */
export function addCall(from: MapNode, to: MapNode, kind: SpaceLinkKind, stacked = false): LinkCall | null {
  if (from.key === to.key) return null
  return { act: 'add', from: [...from.path], to: [...to.path], kind, ...(kind === 'blocks' && stacked ? { stacked: true } : {}) }
}

/**
 * The person's "X waits for Y" or "X shares with Y" from the editor, as the `spaces.link` call: a blocks link runs
 * from the one waited for to the one that waits. Null when it is no link (one step twice).
 */
export function editorCall(step: MapNode, kind: SpaceLinkKind, other: MapNode): LinkCall | null {
  return kind === 'blocks' ? addCall(other, step, 'blocks') : addCall(step, other, 'shares')
}

/** Opening a space on the canvas: `view.goto` with the space and its epic (its first id). */
export function gotoParams(path: readonly string[]): { epic: string; space: string[] } | null {
  return path.length ? { epic: path[0]!, space: [...path] } : null
}

/* ------------------------------------------------------------------------ *
 * What went wrong, in one line: what happened and what to do
 * ------------------------------------------------------------------------ */

/** The refusal a call to the host came back with, read off anything thrown (`HostRefused` carries `refusal`). */
function refusalOf(error: unknown): { reason: string; error: string } | null {
  const refusal = error && typeof error === 'object' ? (error as { refusal?: unknown }).refusal : undefined
  if (!refusal || typeof refusal !== 'object') return null
  const { reason, error: said } = refusal as { reason?: unknown; error?: unknown }
  return { reason: typeof reason === 'string' ? reason : '', error: typeof said === 'string' ? said : '' }
}

/** A host's sentence as the second half of ours: trimmed, with its full stop. */
const sentence = (text: string): string => {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  return trimmed && !/[.!?…]$/.test(trimmed) ? `${trimmed}.` : trimmed
}

/**
 * A failed call, in one line: what happened and what to do. `doing` is what the Map was doing, in the person's
 * words ("read the spaces"). No method names, codes or seconds: a host too old to answer says update Kehikot; one
 * that did not answer in time says try again; a page Kehikot has not greeted says reload; anything else says the
 * host's own sentence after ours. Pure.
 */
export function failureSaid(doing: string, error: unknown): string {
  if (hostTooOld(error)) return `This Kehikot is too old to ${doing}. Update Kehikot, then try again.`
  const refusal = refusalOf(error)
  if (refusal?.reason === 'unknown-method') return `This Kehikot is too old to ${doing}. Update Kehikot, then try again.`
  if (refusal?.reason === 'silent') {
    return /greeted/.test(refusal.error) ? `Map is not connected to Kehikot yet, so it could not ${doing}. Reload the container.` : `Kehikot did not answer in time, so Map could not ${doing}. Try again.`
  }
  const said = sentence(refusal?.error ?? (error instanceof Error ? error.message : String(error ?? '')))
  return said ? `Map could not ${doing}. ${said}` : `Map could not ${doing}. Try again.`
}

/** What the Map says when Kehikot was too busy to answer a read: the next news reads again by itself. */
export const BUSY_SAID = 'Kehikot is busy and didn’t answer; the map will update when it does.'

/** A read of the spaces that failed, in one line: a host that did not answer in time is busy, not broken (`BUSY_SAID`). */
export function readFailSaid(error: unknown): string {
  const refusal = refusalOf(error)
  return refusal?.reason === 'silent' && !/greeted/.test(refusal.error) ? BUSY_SAID : failureSaid('read the spaces', error)
}

/** A link the host would not change, in one line. Its sentence already says why ("A space cannot link to itself."). */
export const declinedSaid = (why: string): string => `Not changed. ${sentence(why) || 'Kehikot gave no reason.'}`

/** Why the links do not read, in one line: what that means here and what Kehikot says to do. */
export const offSaid = (off: string): string => `The links of this project cannot be read, so no order is shown. ${sentence(off)}`

/**
 * What Start or Stop came to (`services.call`), in one line, or null when there is nothing to say yet: `asked` means
 * Kehikot's dialog is open and the person decides there, `answered` is the agent's own answer. A no says why, and
 * where nothing could start, what to do.
 */
export function callSaid(action: 'start' | 'stop', result: ServicesCallResult): { text: string; alert: boolean } | null {
  if (result.outcome === 'asked') return { text: action === 'start' ? 'Choose the agent and confirm in Kehikot’s dialog.' : 'Confirm the stop in Kehikot’s dialog.', alert: false }
  if (result.outcome === 'answered') {
    const answer = result.answer as { outcome?: unknown; why?: unknown } | null
    const why = typeof answer?.why === 'string' ? sentence(answer.why) : ''
    if (action === 'stop' && answer?.outcome === 'notYours') return { text: 'Map can stop only work it started. Open the space to stop this one.', alert: true }
    if (action === 'stop' && answer?.outcome !== 'stopped') return { text: `It could not be stopped from here. ${why || 'Open the space to stop it.'}`, alert: true }
    return why ? { text: why, alert: false } : null
  }
  if (result.outcome === 'unavailable') {
    if (action === 'start' && result.why === SERVICE_CALL_SAYS.none) return { text: 'No agent is in use here to start it. Put an agent module on this kehikko, then press Start again.', alert: true }
    return { text: `${action === 'start' ? 'Not started' : 'Not stopped'}. ${sentence(result.why) || 'Kehikot gave no answer.'}`, alert: true }
  }
  return { text: `${action === 'start' ? 'Not started' : 'Not stopped'}. ${sentence(result.why) || 'Kehikot gave no reason.'}`, alert: true }
}
