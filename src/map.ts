import {
  SERVICE_CALL_SAYS,
  SPACE_STATE_WORDS,
  alsoListed,
  chainOf,
  eachSpace,
  hostTooOld,
  mapSpaces,
  sectionOf,
  skillCommand,
  summaryRead,
  type ContextAgent,
  type ParentMark,
  type ServicesCallResult,
  type SpaceEdge,
  type SpaceKehikko,
  type SpaceLeft,
  type SpaceLinkAct,
  type SpaceLinkBy,
  type SpaceChain,
  type SpaceLinkKind,
  type SpaceSection,
  type SpaceState,
  type SpaceStateRow,
  type SpacesLinksResult,
  type SpacesStatesResult,
  type SpacesTreeResult,
} from 'kehikot-module-protocol'

import { HOST_ROADMAP_SKILL } from '../skills-offered.ts'

/**
 * The Map, as rules: what the three reads of the spaces' map (`spaces.tree`, `spaces.links`, `spaces.states`,
 * protocol 2.132.0; each space's kehikko, 2.134.0) come to as one tree of nodes
 * and a list of edges (`mapOf`, walking the tree with the protocol's `mapSpaces`/`eachSpace`); the Map of one space (`flowOf`: its
 * direct children and the lines between them, the same at every depth, Root included); those children in the order
 * of its chain (`flowOrder`, from the protocol's `chainOf`, 2.145.0); what each node says and offers (`badgeOf`,
 * `actionsOf`); what each line says and offers (`edgeSaid`, `edgeTags`, `edgeAbout`, `actsOn`, `actSaid`) and the
 * links drawing one makes (`connectChoices`); and every word the page says, errors included (`failureSaid`). Where
 * the nodes stand is `layout.ts`. Pure: no `window`,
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
  /** What it provides, in at most ten words (protocol 2.159.0, `spaces.tree`); null for a space that has none. */
  summary: string | null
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
  /**
   * How its conversations left it when nobody works on it (protocol 2.188.0): `paused`, a turn ended and the work is
   * still open; `stalled`, one stopped without finishing. Null otherwise, and from an older host. Never done.
   */
  left: SpaceLeft | null
  children: MapNode[]
  /** The sections it groups its children in, in order (protocol 2.158.0); [] when none. */
  sections: SpaceSection[]
  /** The section of its parent it is in, or null for none (`sectionOf`: a section its parent no longer has is none). */
  section: string | null
  /** Protocol 2.160.0: the ids of the other parents it is also listed under; absent for none. */
  alsoUnder?: string[]
  /**
   * Only on a node shown under a parent that is not its home (`flowOf`): a LINKED space, the same space as at its home
   * (its key, path and everything else are the home's). Where it lives: its home parent's path ([] is Root) and names.
   */
  linked?: Linked
}

/** Where a linked space lives: its home parent, by path ([] is Root) and by name (`ROOT_NAME` for Root). */
export interface Linked {
  home: string[]
  homeNames: string[]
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
  /** The sections Root groups the top-level spaces in, as each node says its own. */
  rootSections: SpaceSection[]
  /** Why the links file does not read, or null. */
  off: string | null
}

const IDLE: Pick<SpaceStateRow, 'state' | 'why' | 'watched' | 'parent' | 'finished' | 'left'> = { state: 'idle', why: '', watched: 0, parent: null, finished: false, left: null }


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
      summary: summaryRead(node.summary),
      kehikko: node.kehikko ?? null,
      state: row.state as SpaceState,
      why: row.why,
      watched: row.watched,
      parent: row.parent,
      finished: row.finished || under(key),
      left: row.left ?? null,
      children,
      sections: node.sections ?? [],
      section: node.section ?? null,
      ...(node.alsoUnder?.length ? { alsoUnder: [...node.alsoUnder] } : {}),
    }
  })
  const rootSections = tree.root?.sections ?? []
  return {
    nodes: inSections(nodes, rootSections),
    edges: links.edges.map(edgeOf),
    root: states.root.parent,
    rootKehikko: tree.root?.kehikko ?? null,
    rootSections,
    off: links.off,
  }
}

/** Each child's section as its parent has it (`sectionOf`), at every depth: one naming a section its parent lacks is in none. */
const inSections = (nodes: MapNode[], sections: readonly SpaceSection[]): MapNode[] =>
  nodes.map((node) => ({ ...node, section: sectionOf(node, sections), children: inSections(node.children, node.sections) }))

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
  /** The sections the space shown groups its children in (Root's own at Root): the Map's columns. */
  sections: SpaceSection[]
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
export function flowOf(map: Pick<MapRead, 'nodes' | 'edges'> & Partial<Pick<MapRead, 'rootSections'>>, at: readonly string[]): Flow {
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
  /* Its own children, then the spaces linked here from their homes elsewhere: the lines stay among its own (above). */
  const shown = [...level, ...linkedHere(map.nodes, path)]
  return {
    at: path,
    crumbs,
    here,
    nodes: shown.filter((one) => !one.finished),
    finished: shown.filter((one) => one.finished),
    edges: [...lines, ...carried.values()],
    sections: here ? here.sections : (map.rootSections ?? []),
  }
}

/**
 * The spaces shown under the space at `at` that live elsewhere (protocol 2.160.0): each one listed under it
 * (`alsoUnder`), by the protocol's rule (`alsoListed`, the placement `rooted` draws a space once under each parent by),
 * marked `linked` with its home parent. Root is never another parent: it holds every space already. The same space as
 * at its home, so its key, path, state and buttons are the home's. A line to or from one is drawn at its home only.
 */
export function linkedHere(nodes: readonly MapNode[], at: readonly string[]): MapNode[] {
  if (!at.length) return []
  const names = new Map(eachSpace(nodes).map(({ node, path }) => [nodeKey(path), node.name]))
  return (alsoListed(nodes).get(nodeKey(at)) ?? []).map(({ node, ids }) => {
    const home = ids.slice(0, -1)
    /* In none of this space's sections: its section is its home parent's. */
    return { ...node, section: null, linked: { home, homeNames: home.length ? home.map((_, n) => names.get(nodeKey(home.slice(0, n + 1))) ?? home[n]!) : [ROOT_NAME] } }
  })
}

/** Where a linked space lives, as the person reads it: its home parent's names from the top, `A › B`. */
export const homeSaid = (linked: Linked): string => linked.homeNames.join(' › ')

/** The link icon's words on a linked space (its tooltip and accessible name). */
export const linkedSaid = (linked: Linked): string => `Linked from ${homeSaid(linked)}. It lives there; it’s shown here because it’s related.`

/** The legend's one line for the linked-space marker. */
export const LINKED_LEGEND = 'linked space: it lives in another space and is shown here because it’s related'

/* ------------------------------------------------------------------------ *
 * One space's sub-spaces in the order of their chain
 * ------------------------------------------------------------------------ */

/**
 * Each child's column in its chain (`chainHere`): one more than the last sibling it comes directly after; 0 for one
 * that comes after none. Shares move nothing. A loop, which the host refuses, is cut where `chainOf` cuts it. By node
 * key. Two that may run side by side share a column.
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
 * The children in their chain's order (`chainHere`), each with its column: the order the list view reads them in and
 * the canvas tabs through them. The same rule at every depth, Root included.
 */
export function flowOrder(children: readonly MapNode[], edges: readonly FlowEdge[]): { node: MapNode; column: number }[] {
  const chain = chainHere(children, edges)
  const columns = chainColumns(children, chain)
  return chain.order.map((ids) => children.find((one) => one.id === ids[0])!).map((node) => ({ node, column: columns.get(node.key) ?? 0 }))
}

/**
 * The lines of a Map that are drawn: every one whose two ends are both shown (the Show switch hides done ones). A
 * line is never dropped for any other reason (#10: two of three were hidden under their own labels).
 */
export function drawnEdges(nodes: readonly Pick<MapNode, 'key'>[], edges: readonly FlowEdge[]): FlowEdge[] {
  const shown = new Set(nodes.map((node) => node.key))
  return edges.filter((edge) => shown.has(edge.from) && shown.has(edge.to))
}

/** What one sub-space waits for and shares work with, among the shown ones: what the list view says in words, as the canvas draws it. */
export function neighboursOf(node: Pick<MapNode, 'key'>, nodes: readonly MapNode[], edges: readonly FlowEdge[]): { after: MapNode[]; shares: MapNode[]; lines: FlowEdge[] } {
  const byKey = new Map(nodes.map((one) => [one.key, one]))
  const ends = (keys: string[]) => [...new Set(keys)].map((key) => byKey.get(key)).filter((one): one is MapNode => one !== undefined)
  const lines = edges.filter((edge) => edge.to === node.key || (edge.kind === 'shares' && edge.from === node.key))
  return {
    after: ends(lines.filter((edge) => edge.kind === 'blocks').map((edge) => edge.from)),
    shares: ends(lines.filter((edge) => edge.kind === 'shares').map((edge) => (edge.from === node.key ? edge.to : edge.from))),
    lines,
  }
}

/* ------------------------------------------------------------------------ *
 * A card: its badge and its buttons
 * ------------------------------------------------------------------------ */

/** How loud a badge is: `strong` asks for the person, `calm` says work goes on, `quiet` is the normal state. Never colour alone: the word says it. */
export type BadgeTone = 'strong' | 'calm' | 'quiet'

/**
 * The sub-spaces shown that one waits for and that are not done: the far ends of its `blocking` lines (`edgeFlow`), so
 * a node is blocked by exactly the lines drawn blocking. A line set inside, or one let start early, holds nothing.
 */
export function waitingFor(node: Pick<MapNode, 'key'>, nodes: readonly MapNode[], edges: readonly FlowEdge[]): MapNode[] {
  const byKey = new Map(nodes.map((one) => [one.key, one]))
  const keys = new Set(edges.filter((edge) => edge.to === node.key && edgeFlow(edge, byKey) === 'blocking').map((edge) => edge.from))
  return [...keys].map((key) => byKey.get(key)!)
}

/** What a blocked node waits for, in one sentence: its lock's tooltip and part of its spoken name. */
export const blockedSaid = (waiting: readonly Pick<MapNode, 'name'>[]): string => `Blocked: waits for ${waiting.map((one) => one.name).join(', ')}`

/** Whether a node is held: the host says it is blocked, or a space it waits for here is not done. Its lock shows then, not its Start. */
export const lockedOf = (node: Pick<MapNode, 'state'>, waiting: readonly unknown[]): boolean => node.state === 'blocked' || waiting.length > 0

/**
 * Where a node stands, as its border, its badge and the Map's one button say it, each with its own word and sign
 * (never colour alone). A turn that ended is never done: only `done` is green.
 *
 * - `you`: the host says the space needs the person's answer (its question sign shows);
 * - `stalled`: a conversation here stopped without finishing (protocol 2.188.0, `left`);
 * - `blocked`: held (its lock shows);
 * - `working`: a conversation works there (the border moves, and Stop shows where Map started it);
 * - `paused`: a conversation here ended its turn and the work is still open: nobody is on it (`left`);
 * - `ready`: nothing holds it and nothing runs (its Start shows);
 * - `done`: its step is done, its change merged, or the person finished it.
 *
 * `you` and `stalled` win over every other: a space that needs the person is the one to look at first.
 */
export type NodeTone = 'you' | 'stalled' | 'blocked' | 'working' | 'paused' | 'ready' | 'done'

/** The tones, most pressing first: the order of the legend and of the one button's counts. */
export const TONES: readonly NodeTone[] = ['you', 'stalled', 'blocked', 'working', 'paused', 'ready', 'done']

/** What `nodeTone` and `badgeOf` read of a node: an older host says no `left` and no `finished`. */
type Standing = Pick<MapNode, 'state'> & Partial<Pick<MapNode, 'left' | 'finished'>>

export function nodeTone(node: Standing, waiting: readonly unknown[]): NodeTone {
  if (node.state === 'you') return node.left === 'stalled' ? 'stalled' : 'you'
  if (node.state === 'working') return 'working'
  if (node.state === 'done' || node.finished) return 'done'
  if (node.left === 'stalled') return 'stalled'
  if (node.left === 'paused') return 'paused'
  return lockedOf(node, waiting) ? 'blocked' : 'ready'
}

/** How many of the sub-spaces shown stand each way (`nodeTone`): the button a module too small for the Map shows. */
export function tonesOf(nodes: readonly MapNode[], edges: readonly FlowEdge[]): Record<NodeTone, number> {
  const counts = Object.fromEntries(TONES.map((tone) => [tone, 0])) as Record<NodeTone, number>
  for (const node of nodes) counts[nodeTone(node, waitingFor(node, nodes, edges))] += 1
  return counts
}

/** Each tone as a count says it: "2 paused". */
export const TONE_WORDS: Record<NodeTone, string> = { you: 'need you', stalled: 'stalled', blocked: 'blocked', working: 'working', paused: 'paused', ready: 'ready', done: 'done' }

/** Those counts in words, most pressing first: "1 needs you, 0 stalled, 3 blocked, 1 working, 2 paused, 2 ready, 4 done". */
export const tonesSaid = (counts: Record<NodeTone, number>): string =>
  TONES.map((tone) => `${counts[tone]} ${tone === 'you' && counts.you === 1 ? 'needs you' : TONE_WORDS[tone]}`).join(', ')

/** What a node that needs the person says on its question sign: "Needs your answer", and the host's short why, as text. */
export const needsSaid = (node: Pick<MapNode, 'why'>): string => (node.why ? `Needs your answer: ${node.why}` : 'Needs your answer')

/** What a badge shows: a space's state, or how its conversations left it (`left`). Its icon is keyed by it. */
export type BadgeKind = SpaceState | SpaceLeft

/** The words for a paused and a stalled space: the badge's tooltip, and the legend's. */
export const PAUSED_SAID = 'Paused: a conversation here ended its turn, and the work is still open. Nobody is on it.'
export const STALLED_SAID = 'Stalled: a conversation here stopped without finishing.'

/**
 * A card's status, as a labelled badge: always a word, never an icon alone. None while a conversation works there:
 * its moving border and its buttons say it (`nodeTone`). A held space (`lockedOf`) says "Blocked"
 * and nothing more on the card (what it waits for is drawn by its lines and said by its lock's tooltip, `blockedSaid`,
 * which is `title`). `title` adds the host's why; the word alone carries the meaning. A space whose turn ended with
 * its work open says "Paused", never "Done" or "Ready to start"; one that stopped without finishing, "Stalled".
 */
export function badgeOf(node: Standing & Pick<MapNode, 'why'>, waiting: readonly Pick<MapNode, 'name'>[] = []): { label: string; tone: BadgeTone; title: string; kind: BadgeKind } {
  const title = (label: string) => (node.why ? `${label}: ${node.why}` : label)
  const tone = nodeTone(node, waiting)
  if (tone === 'stalled') return { label: 'Stalled', tone: 'strong', title: STALLED_SAID, kind: 'stalled' }
  if (tone === 'paused') return { label: 'Paused', tone: 'calm', title: waiting.length ? `${PAUSED_SAID} ${blockedSaid(waiting)}.` : PAUSED_SAID, kind: 'paused' }
  if (tone === 'done') return { label: 'Done', tone: 'quiet', title: node.state === 'done' ? title('Done') : 'Done: you finished it.', kind: 'done' }
  if (waiting.length && node.state !== 'you' && node.state !== 'working') return { label: 'Blocked', tone: 'quiet', title: title(blockedSaid(waiting)), kind: 'blocked' }
  switch (node.state) {
    case 'you':
      return { label: 'Needs you', tone: 'strong', title: title('Needs you'), kind: 'you' }
    case 'working':
      return { label: 'Working', tone: 'calm', title: title('Working'), kind: 'working' }
    case 'blocked':
      return { label: 'Blocked', tone: 'quiet', title: title('Blocked'), kind: 'blocked' }
    case 'ready':
      return { label: 'Ready to start', tone: 'quiet', title: title('Ready to start'), kind: 'ready' }
    default:
      return { label: 'Not started', tone: 'quiet', title: title('Not started'), kind: 'idle' }
  }
}

/** What a card's buttons do: start agent work in that space, stop the work the Map started there, or go there. */
export type CardAction = 'start' | 'stop' | 'open'

/**
 * A card's buttons, the first being its primary action: Start where nobody is on it and nothing holds it (`locked`,
 * where its lock shows instead); Stop where work this page started runs (a module stops only what it started:
 * `agent.tasks.stop`); Open everywhere else, and as the second button. A done space only opens. The same at every depth.
 */
export function actionsOf(state: SpaceState, startedHere: boolean, locked = false): CardAction[] {
  if ((state === 'idle' || state === 'ready') && !locked) return ['start', 'open']
  if (state === 'working') return startedHere ? ['stop', 'open'] : ['open']
  if (state === 'you') return startedHere ? ['open', 'stop'] : ['open']
  return ['open']
}

/** What each card button is called: its tooltip's word (the button is an icon; its accessible name is `actionSaid`). */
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
  const left = (how: SpaceLeft) => node.children.filter((one) => one.left === how && one.state !== 'done').length
  const done = count('done')
  return [
    count('you') ? `${count('you')} ${SPACE_STATE_WORDS.you}` : '',
    count('working') ? `${count('working')} working` : '',
    left('stalled') ? `${left('stalled')} stalled` : '',
    left('paused') ? `${left('paused')} paused` : '',
    count('blocked') ? `${count('blocked')} waiting` : '',
    done === states.length ? 'all done' : `${done} of ${states.length} done`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A kehikko's name as a node shows it: never its key, which means nothing to the person. */
export const kehikkoName = (kehikko: SpaceKehikko): string => kehikko.name || 'Unnamed kehikko'

/** What a node says of a space the host sent no kehikko for (its chip, and a minimal tile's tooltip). */
export const NO_KEHIKKO = 'No kehikko'

/** Which kehikko a space uses, in words: its own, or the one above it. */
export const kehikkoSaid = (kehikko: SpaceKehikko): string =>
  kehikko.own ? `Its kehikko: ${kehikkoName(kehikko)}.` : `Its kehikko: ${kehikkoName(kehikko)}, the one of the space above it.`

/**
 * A node's whole spoken name: its name, its badge's word, what it waits for (`blockedSaid`, the words its card no
 * longer shows), the host's why, its kehikko, and its sub-spaces.
 */
export function nodeSaid(node: MapNode, waiting: readonly Pick<MapNode, 'name'>[] = []): string {
  return [node.linked ? `Linked space from ${homeSaid(node.linked)}: ${node.name}` : node.name, node.summary ?? '', badgeOf(node, waiting).label, waiting.length ? blockedSaid(waiting) : '', node.why, node.kehikko ? kehikkoSaid(node.kehikko) : '', childrenSaid(node)].filter(Boolean).join(', ')
}

/**
 * Whether a space's sub-spaces have no links at all between them: no blocks, no shares, nothing carried from below,
 * no plan's order. Then the Map says how to link them (`nextStepSaid`). Fewer than two sub-spaces have nothing to link.
 */
export const unlinked = (flow: Pick<Flow, 'nodes' | 'edges'>): boolean => flow.nodes.length > 1 && flow.edges.length === 0

/** What an edge says in words: who waits for whom, or which two share work. The first words of its tooltip and menu. */
export function edgeSaid(edge: Pick<MapEdge, 'from' | 'to' | 'kind'>, names: ReadonlyMap<string, string>): string {
  const from = names.get(edge.from) ?? edge.from
  const to = names.get(edge.to) ?? edge.to
  return edge.kind === 'blocks' ? `${to} waits for ${from}` : `${from} and ${to} share work`
}

/**
 * The words on a line besides its sentence (in the list view beside it, on the canvas in its tooltip, and the first
 * two as the icon at its middle, `edgeMark`; never a colour alone): an agent's link not
 * kept yet, one set between spaces inside these two, one a plan's order sets, and a blocks link whose waiting space may
 * start on the unmerged branch of the one it waits for.
 */
export type EdgeTag = 'agent' | 'inside' | 'plan' | 'early'

export function edgeTags(edge: FlowEdge): EdgeTag[] {
  const tags: EdgeTag[] = []
  if (edge.carried) tags.push('inside')
  else if (edge.source === 'plan') tags.push('plan')
  else if (edge.by) tags.push('agent')
  if (edge.kind === 'blocks' && edge.stacked) tags.push('early')
  return tags
}

/**
 * The one tag a line on the canvas marks at its middle with an icon, or null: the canvas draws no words on a line at
 * rest (its kind is its dash and arrow), so only what asks the person for something is marked. An agent's link waiting
 * to be kept first, then a waiting space let start early. One set inside is already dotted, and a plan's is changed
 * in the plan: no mark.
 */
export function edgeMark(edge: FlowEdge): EdgeTag | null {
  const tags = edgeTags(edge)
  return tags.includes('agent') ? 'agent' : tags.includes('early') ? 'early' : null
}

/**
 * Where a waits-for line stands: `blocking` while the space waited for is not done, `cleared` once it is. Only a
 * line the person or an agent set between two of these sub-spaces has a state; a shares line, one set inside, and a
 * line whose space waited for the Map does not know (not among `nodes`) are neutral (null). A line let start early
 * (`stacked`) does not hold the waiting space while the other is not done (that is what it says), so it is neutral
 * until then, and its "early" mark says why. Read from the states the Map already has: nothing more is asked.
 */
export type EdgeFlow = 'blocking' | 'cleared'

export function edgeFlow(edge: FlowEdge, nodes: ReadonlyMap<string, Pick<MapNode, 'state' | 'finished'>>): EdgeFlow | null {
  if (edge.kind !== 'blocks' || edge.carried) return null
  const up = nodes.get(edge.from)
  if (!up) return null
  if (up.state === 'done' || up.finished) return 'cleared'
  return edge.stacked ? null : 'blocking'
}

/** A line's state in words, for its tooltip and accessible name: "Blocked: Design isn’t done." */
export function edgeFlowSaid(edge: Pick<MapEdge, 'from'>, flow: EdgeFlow, names: ReadonlyMap<string, string>): string {
  const up = names.get(edge.from) ?? edge.from
  return flow === 'blocking' ? `Blocked: ${up} isn’t done.` : `Cleared: ${up} is done.`
}

/** What a line's state looks like and means, in the legend. */
export const FLOW_SAID: Record<EdgeFlow, string> = { blocking: 'waits for one not done yet (blocked)', cleared: 'waits for one that is done (cleared)' }

/** Each tag's word, and what it means: the list view's words on a line, the legend's line and the tooltip. */
export const TAG_SAID: Record<EdgeTag, { word: string; means: string }> = {
  agent: { word: 'agent', means: 'An agent’s link, not kept yet' },
  inside: { word: 'inside', means: 'Set between spaces inside these two' },
  plan: { word: 'plan', means: 'Set by a plan’s order' },
  early: { word: 'early', means: 'May start on the unmerged branch of the one it waits for' },
}

/**
 * Everything a line's menu and tooltip say of it, one line each, after its sentence (`edgeSaid`): its why when it has
 * one, then whose it is and where it is changed. Nothing for the person's own plain link.
 */
export function edgeAbout(edge: FlowEdge, names: ReadonlyMap<string, string>): string[] {
  if (edge.carried) return [`Set between spaces inside these two: ${edge.carried.map((one) => edgeSaid(one, names)).join('; ')}. Change it there.`]
  if (edge.source === 'plan') return [`Set by ${edge.plan ?? 'a plan'}. Change it there.`]
  return [
    edge.why ? `Why: ${sentence(edge.why)}` : '',
    edge.by ? `Added by ${edge.by.name}, not kept yet.` : '',
    edge.kind === 'blocks' && edge.stacked ? `${names.get(edge.to) ?? edge.to} may start on ${names.get(edge.from) ?? edge.from}’s unmerged branch.` : '',
  ].filter(Boolean)
}

/**
 * A line said whole, for its accessible name and its tooltip: its sentence, its state when it has one (`edgeFlow`),
 * then `edgeAbout`. Each tag is one of those lines in a word, so the tags add nothing here.
 */
export function edgeTold(edge: FlowEdge, names: ReadonlyMap<string, string>, flow: EdgeFlow | null = null): string {
  return [`${edgeSaid(edge, names)}.`, flow ? edgeFlowSaid(edge, flow, names) : '', ...edgeAbout(edge, names)].filter(Boolean).join(' ')
}

/** The lines, states and tags drawn on a Map, for its legend: only what is there to explain, in a fixed order. */
export type LegendEntry = SpaceLinkKind | EdgeFlow | EdgeTag

export function legendOf(edges: readonly FlowEdge[], nodes: ReadonlyMap<string, Pick<MapNode, 'state' | 'finished'>> = new Map()): LegendEntry[] {
  const seen = new Set<LegendEntry>()
  for (const edge of edges) {
    /* A waits-for line with a state is drawn in that state's colour: its entry says it waits for, not the plain one. */
    const flow = edgeFlow(edge, nodes)
    seen.add(flow ?? edge.kind)
    for (const tag of edgeTags(edge)) seen.add(tag)
  }
  return (['blocks', 'blocking', 'cleared', 'shares', 'inside', 'agent', 'plan', 'early'] as const).filter((one) => seen.has(one))
}

/** What each kind of line looks like and means, in the legend: the drawing is a sample beside these words. */
export const KIND_SAID: Record<SpaceLinkKind, string> = { blocks: 'waits for', shares: 'shares work' }

/**
 * The one line the Map says where there is nothing to draw yet (no blank Map): the space has no sub-spaces, or none is
 * linked; and the next step in words, with the command that runs the host's own skill in the agent here (both
 * spellings when the host does not say which agent it is). `drag` adds that the person can link them by hand.
 */
export function nextStepSaid(name: string, agent: ContextAgent | null, empty: boolean): string {
  const command = agent?.skillPrefix ? skillCommand(HOST_ROADMAP_SKILL, agent) : `/${HOST_ROADMAP_SKILL} (or $${HOST_ROADMAP_SKILL})`
  const who = agent?.name ?? 'an agent'
  return empty
    ? `${name} has no sub-spaces yet. Ask ${who} to plan them with ${command}.`
    : `No links yet. Drag from one space to another to link them, or ask ${who} to order them with ${command}.`
}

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

/**
 * What each act says in a line's menu, in plain words about the two spaces: "Let Tools start on Catalog’s unmerged
 * branch" rather than "stack".
 */
export function actSaid(act: SpaceLinkAct, edge: Pick<MapEdge, 'from' | 'to'>, names: ReadonlyMap<string, string>): string {
  const from = names.get(edge.from) ?? edge.from
  const to = names.get(edge.to) ?? edge.to
  switch (act) {
    case 'keep':
      return 'Keep this link'
    case 'take-back':
      return 'Take it back'
    case 'remove':
      return 'Remove this link'
    case 'stack':
      return `Let ${to} start on ${from}’s unmerged branch`
    case 'unstack':
      return `Make ${to} wait until ${from} is merged`
    default:
      return 'Add this link'
  }
}

/**
 * The two links the person may make by drawing from one sub-space to another, as the popover offers them: the one
 * drawn to waits for the one drawn from, or the two share work. Null when it is no link (one space twice).
 */
export function connectChoices(from: MapNode, to: MapNode): { kind: SpaceLinkKind; said: string; call: LinkCall }[] | null {
  const blocks = addCall(from, to, 'blocks')
  const shares = addCall(from, to, 'shares')
  if (!blocks || !shares) return null
  return [
    { kind: 'blocks', said: `${to.name} waits for ${from.name}`, call: blocks },
    { kind: 'shares', said: `${from.name} and ${to.name} share work`, call: shares },
  ]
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
