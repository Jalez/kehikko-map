import { basename } from 'node:path'

import {
  DOOR_PLACE_SAYS,
  LIMITS,
  SHARES_MEANS,
  SPACE_STATE_WORDS,
  doorSpace,
  findSpace,
  linkKey,
  spaceSaid,
  type DoorPlace,
  type SpaceLinkKind,
  type SpaceNode,
  type SpacesStatesResult,
} from 'kehikot-module-protocol'
import { askHost, placeTokenOf, resolveDoorPlace, resolveDoorProject, type HostHasProjectOptions, type ServerMethod } from 'kehikot-module-protocol/serve'

import { ID } from './manifest.ts'
import { eachNode, mapOf, nodeKey, type MapEdge, type MapNode, type MapRead } from './src/map.ts'

/**
 * The Map's two agent tools, `read_map` and `link_spaces`, with the names, arguments and words the host's own door
 * gave them (protocol 2.121.0), so an agent in any of the agent modules sees no difference. Everything is asked of the
 * host through the spaces' map (protocol 2.132.0, `askHost`): the three reads, and an agent's edit of a link as a
 * SERVER call carrying the conversation's place token — so the host signs the link as that conversation's module,
 * keeps its `why`, and holds it to `linkRefusal`, its pace and the person's links. Nothing is kept here.
 */

/** How many links one conversation may change in an hour: the host holds it; said here as the host's door said it. */
export const LINKS_PER_SESSION_HOUR = 20

/** How many top-level spaces one read works out in full. */
export const MAP_UNFOLD_MOST = 8

/** How the door asks the host. The tests replace `fetch` and `env`. */
export const ASK: { options: HostHasProjectOptions } = { options: {} }

/** A tool's answer: its text, and whether the agent should read it as a failure. */
export interface Answer {
  text: string
  failed: boolean
}

const PROJECT_PROPERTY = {
  project: {
    type: 'string',
    description:
      'Which project this is about, whichever one is on screen: its folder (an absolute path), its name or its id, '
      + 'as read_canvas and my_place print them. No page has to be open. '
      + 'Left out: this conversation’s place. With kehikko as well, that kehikko must be in this project.',
  },
  kehikko: {
    type: 'number',
    description:
      'Which kehikko (canvas) this is about, as the whole number read_canvas prints. A project’s Map is the same on '
      + 'every kehikko of it, so this changes nothing here.',
  },
}

const SPACE_ARG = {
  type: ['array', 'string'],
  items: { type: 'string' },
  description: 'A space at any depth: its path of ids from the top (["auth", "login"] or "auth/login"), or one id when it names one space. read_canvas and read_map print them.',
}

export const MAP_TOOLS = [
  {
    name: 'read_map',
    description:
      'Read the Spaces Map of a project: its spaces, the state each is in (needs you, working, blocked, ready, idle, done), '
      + 'and the edges between them — blocks (the later waits until the earlier is '
      + 'done) and shares — with whose each is (the person’s, or the agent module that made it) and where it comes from (a link, '
      + 'or the plan’s own order, which is changed in the plan). '
      + `${SHARES_MEANS} Sibling sub-spaces share without a link. Read-only. spaces: the top-level spaces to work out in full `
      + `(their steps’ turns), at most ${MAP_UNFOLD_MOST}; left out, the place’s own. only: needs-me, blocked or not-done narrows what is listed.`,
    annotations: { title: 'Read the Spaces Map', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        ...PROJECT_PROPERTY,
        spaces: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'Top-level spaces to unfold, each as a path ([["auth"], ["ci"]]); only the first id of each counts.' },
        unfold: { type: 'boolean', description: `true: unfold every top-level space (at most ${MAP_UNFOLD_MOST}).` },
        only: { type: 'string', enum: ['needs-me', 'blocked', 'not-done'] },
      },
      required: [],
    },
  },
  {
    name: 'link_spaces',
    description:
      'Link two spaces of a project, or take back a link an agent made: kind blocks (from blocks to: to waits until from is '
      + `done) or shares (no direction). ${SHARES_MEANS} Sibling sub-spaces share already, without a link. The order of the `
      + 'steps of one plan is that plan’s: change it with the module that keeps the plan, never here. Refused, in words: a loop '
      + '(named), a space and one it holds or is held by, the same link again, a space that is not there, a link the person made '
      + `(only they remove it), and more than ${LINKS_PER_SESSION_HOUR} changes by one conversation in an hour. Every link an agent `
      + 'makes is marked on the person’s Map with Take back. why: one line the person reads beside the mark.',
    annotations: { title: 'Link two spaces', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        ...PROJECT_PROPERTY,
        from: SPACE_ARG,
        to: SPACE_ARG,
        kind: { type: 'string', enum: ['blocks', 'shares'] },
        remove: { type: 'boolean', description: 'true: take back this link (an agent’s only).' },
        stacked: {
          type: 'boolean',
          description:
            'blocks only. true: "start on an unmerged branch" — once the blocker’s run finished its turn and its change is open, the next step may start '
            + 'with its worktree based on the blocker’s branch instead of waiting for the merge (never rebased by Kehikot). false: wait for the merge (the default). '
            + 'Given for a blocks link that is there already, it sets only this.',
        },
        why: { type: 'string', description: `Why, in one line of at most ${LIMITS.SPACE_LINK_WHY} characters.` },
      },
      required: ['from', 'to', 'kind'],
    },
  },
]

export const MAP_TOOL_NAMES = MAP_TOOLS.map((tool) => tool.name)

/* ------------------------------------------------------------------------ *
 * Asking the host
 * ------------------------------------------------------------------------ */

type Asked<T> = { ok: true; data: T } | { ok: false; why: string }

async function ask<M extends ServerMethod>(method: M, params: Record<string, unknown>, project?: string) {
  const options = ASK.options as { env?: Record<string, string | undefined>; fetch?: typeof fetch }
  return askHost(method, params, { module: ID, ...(project !== undefined ? { project } : {}), ...(options.env ? { env: options.env } : {}), ...(options.fetch ? { fetch: options.fetch } : {}) })
}

/** The project a call is about: the argument (a folder, or the place's own name or id), else the place's; or why not. */
async function projectFor(arg: unknown, place: DoorPlace | null): Promise<Asked<{ path: string; name: string }>> {
  const named = typeof arg === 'string' && arg.trim() ? arg.trim() : null
  if (named === null) {
    if (!place) return { ok: false, why: DOOR_PLACE_SAYS.unplaced }
    return { ok: true, data: { path: place.project, name: place.projectName ?? basename(place.project) } }
  }
  if (place && (named === place.project || named === place.projectName || named === place.projectId)) {
    return { ok: true, data: { path: place.project, name: place.projectName ?? basename(place.project) } }
  }
  /* A folder, a name or an id: the host resolves it (protocol 2.134.0), one project at most, and its folder is worked on. */
  const found = await resolveDoorProject(named, ASK.options)
  if (!found.ok) return { ok: false, why: found.why }
  return { ok: true, data: { path: found.path, name: found.name ?? (place && found.path === place.project && place.projectName ? place.projectName : basename(found.path)) } }
}

/* ------------------------------------------------------------------------ *
 * read_map
 * ------------------------------------------------------------------------ */

/** The top-level spaces a read should work out: the asked ones that exist, at most `MAP_UNFOLD_MOST`. */
export function unfoldedOf(asked: readonly string[], tops: readonly string[]): string[] {
  return [...new Set(asked)].filter((id) => tops.includes(id)).slice(0, MAP_UNFOLD_MOST)
}

type StatesRead = Omit<SpacesStatesResult, 'steps'> & Partial<Pick<SpacesStatesResult, 'steps'>>

/**
 * Several `spaces.states` answers as one: each unfolded top-level space's rows, and its plans' steps (2.134.0), from
 * the answer that worked it out. Pure.
 */
export function mergedStates(base: StatesRead, unfolded: ReadonlyMap<string, StatesRead>): StatesRead {
  if (!unfolded.size) return base
  const rows = new Map(base.states.map((row) => [nodeKey(row.space), row]))
  const steps = [...(base.steps ?? [])]
  for (const [top, answer] of unfolded) {
    for (const row of answer.states) if (row.space[0] === top) rows.set(nodeKey(row.space), row)
    steps.push(...(answer.steps ?? []).filter((step) => step.top === top))
  }
  return { ...base, states: [...rows.values()], steps }
}

/** What a parent space's switch says of it in the agent's lines. */
const parentLine = (node: MapNode): string =>
  node.parent === 'off'
    ? ' Its sub-spaces work with the person directly: the person switched off its running of them.'
    : node.parent === 'stopped'
      ? ' The person stopped its running of its sub-spaces.'
      : ''

/** The map's nodes and edges in lines an agent reads: the host's own `mapText`, from the spaces' map. Pure. */
export function mapText(map: MapRead, only: string | null, projectName: string, unfolded: readonly string[]): string {
  const byKey = new Map(eachNode(map.nodes).map((node) => [node.key, node]))
  const keep = (node: MapNode) => (only === 'needs-me' ? node.state === 'you' : only === 'blocked' ? node.state === 'blocked' : only === 'not-done' ? node.state !== 'done' : true)
  const lines: string[] = [
    `The Spaces Map of ${projectName}${unfolded.length ? ` (worked out in full: ${unfolded.join(', ')})` : ''}:`,
    `Root, the project’s own space, is the root space: the parent of the top-level spaces. Each space’s parent is the space it is under; a conversation reports to its parent space’s conversation, or works with the person directly when that has none live.`,
  ]
  if (map.off) lines.push(map.off)
  const walk = (nodes: readonly MapNode[], depth: number) => {
    for (const node of nodes) {
      const where = node.ghost ? `a step of a plan, ${node.ghost.id}` : `${node.key}${node.kehikko ? `, kehikko ${JSON.stringify(node.kehikko.name || node.kehikko.key)}${node.kehikko.own ? '' : ' (the one of the space above it)'}` : ''}`
      if (keep(node)) lines.push(`${'  '.repeat(depth)}- ${node.name} (${where}): ${SPACE_STATE_WORDS[node.state]} — ${node.why}${parentLine(node)}`)
      walk(node.children, depth + 1)
    }
  }
  walk(map.nodes, 0)
  const named = (key: string) => byKey.get(key)?.name ?? key
  const edgeLine = (edge: MapEdge) => {
    const whose = edge.source === 'plan' ? `from the plan (${edge.plan})` : edge.by ? `an agent’s (${edge.by.name})${edge.why ? `: ${edge.why}` : ''}` : 'the person’s'
    const stack = edge.stacked ? ' — stacked: may start on its unmerged branch' : ''
    return edge.kind === 'blocks' ? `- ${named(edge.to)} waits for ${named(edge.from)} — ${whose}${stack}` : `- ${named(edge.from)} shares with ${named(edge.to)} — ${whose}`
  }
  if (map.edges.length) lines.push('Edges:', ...map.edges.map(edgeLine))
  else lines.push('No edges: no links, and no plan orders the steps of an unfolded space.')
  lines.push(`Sibling sub-spaces share without a link. ${SHARES_MEANS}`)
  return lines.join('\n')
}

/** The first ids of `spaces`, as the host's door read them. */
function askedTops(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((one) => (Array.isArray(one) && typeof one[0] === 'string' ? [one[0]] : typeof one === 'string' ? [one.split('/')[0]!] : []))
}

/** The top-level space of the conversation's place, from its space or its epic. */
const placeTop = (place: DoorPlace | null): string | null => place?.space?.[0]?.id ?? place?.epic ?? null

export async function readMap(args: Record<string, unknown>, query: URLSearchParams): Promise<Answer> {
  const place = await resolveDoorPlace(query, ASK.options)
  const project = await projectFor(args.project, place)
  if (!project.ok) return { text: project.why, failed: true }
  const { path, name } = project.data
  const [tree, links] = await Promise.all([ask('spaces.tree', {}, path), ask('spaces.links', {}, path)])
  if (!tree.ok) return { text: tree.why, failed: true }
  if (!links.ok) return { text: links.why, failed: true }
  const tops = tree.data.tree.map((one) => one.id)
  const asked = askedTops(args.spaces)
  const here = placeTop(place)
  const wanted = args.unfold === true ? tops : asked.length ? asked : here && (args.project === undefined || path === place?.project) ? [here] : []
  const unfolded = unfoldedOf(wanted, tops)
  const base = await ask('spaces.states', {}, path)
  if (!base.ok) return { text: base.why, failed: true }
  const worked = new Map<string, StatesRead>()
  for (const top of unfolded) {
    const one = await ask('spaces.states', { space: [top] }, path)
    if (!one.ok) return { text: one.why, failed: true }
    worked.set(top, one.data)
  }
  const map = mapOf(tree.data, links.data, mergedStates(base.data, worked))
  const only = typeof args.only === 'string' ? args.only : null
  return { text: mapText(map, only, name, unfolded), failed: false }
}

/* ------------------------------------------------------------------------ *
 * link_spaces
 * ------------------------------------------------------------------------ */

/** A space argument, resolved against the tree: its path, or why not in words. */
function spaceArg(tree: readonly SpaceNode[], raw: unknown): Asked<string[]> {
  const asked = doorSpace({ space: raw })
  if (!asked) return { ok: false, why: 'A space is named by its path of ids (["auth", "login"] or "auth/login"), or by one id.' }
  const found = findSpace(tree, asked)
  return found.ok ? { ok: true, data: found.path.map((step) => step.id) } : { ok: false, why: found.why }
}

/** What a stacked mark means, said where it is set and read. */
export function stackedSaid(to: string, from: string, on: boolean): string {
  return on
    ? `Stacked: once ${from}’s run finished its turn and its change is open, ${to} may start on ${from}’s unmerged branch. Kehikot never rebases it; if ${from}’s change is closed unmerged, ${to}’s run is told once.`
    : `Not stacked: ${to} waits for ${from}’s change to be merged.`
}

/** Said when the call has no conversation behind it: the host signs an agent's link with the conversation's module. */
export const NO_CONVERSATION =
  'Nothing was linked: link_spaces links for this conversation, and this call came with no conversation’s place. Use the Map tools Kehikot configured for this session, or ask the person to link the spaces in the Map.'

export async function linkSpaces(args: Record<string, unknown>, query: URLSearchParams): Promise<Answer> {
  const token = placeTokenOf(query)
  if (!token) return { text: NO_CONVERSATION, failed: true }
  const place = await resolveDoorPlace(query, ASK.options)
  if (!place) return { text: `${DOOR_PLACE_SAYS.unplaced} Nothing was linked.`, failed: true }
  const named = typeof args.project === 'string' && args.project.trim() ? args.project.trim() : null
  if (named !== null && named !== place.project && named !== place.projectName && named !== place.projectId) {
    return { text: `link_spaces links spaces in this conversation’s own project, ${place.projectName ?? place.project} (${place.project}). Nothing was linked.`, failed: true }
  }
  const kind = args.kind
  if (kind !== 'blocks' && kind !== 'shares') return { text: 'kind is blocks or shares. Nothing was linked.', failed: true }
  const why = typeof args.why === 'string' ? args.why.replace(/\s+/g, ' ').trim() : ''
  if (why.length > LIMITS.SPACE_LINK_WHY) return { text: `why is one line of at most ${LIMITS.SPACE_LINK_WHY} characters. Nothing was linked.`, failed: true }
  const [tree, links] = await Promise.all([ask('spaces.tree', {}, place.project), ask('spaces.links', {}, place.project)])
  if (!tree.ok) return { text: tree.why, failed: true }
  if (!links.ok) return { text: links.why, failed: true }
  if (links.data.off) return { text: links.data.off, failed: true }
  const from = spaceArg(tree.data.tree, args.from)
  if (!from.ok) return { text: `${from.why} Nothing was linked.`, failed: true }
  const to = spaceArg(tree.data.tree, args.to)
  if (!to.ok) return { text: `${to.why} Nothing was linked.`, failed: true }
  const linkAsk = { from: from.data, to: to.data, kind: kind as SpaceLinkKind }
  const key = linkKey(linkAsk)
  const existing = links.data.edges.find((edge) => edge.source === 'link' && edge.key === key) ?? null
  const said = (ids: readonly string[]) => {
    const found = findSpace(tree.data.tree, { ids })
    return found.ok ? spaceSaid(found.path) : ids.join('/')
  }
  const edit = (act: 'add' | 'remove' | 'stack' | 'unstack', extra: Record<string, unknown> = {}) =>
    ask('spaces.link', { act, from: linkAsk.from, to: linkAsk.to, kind: linkAsk.kind, token, ...(why ? { why } : {}), ...extra })

  if (args.remove === true) {
    if (!existing) return { text: 'There is no such link; nothing changed.', failed: false }
    if (!existing.by) return { text: 'That link is the person’s; only they remove it.', failed: true }
    const done = await edit('remove')
    if (!done.ok) return { text: done.why, failed: true }
    if (done.data.outcome === 'declined') return { text: done.data.why, failed: true }
    if (done.data.outcome === 'unchanged') return { text: done.data.why || 'There is no such link; nothing changed.', failed: false }
    return { text: `Took back: ${said(linkAsk.from)} ${kind === 'blocks' ? 'blocks' : 'shares with'} ${said(linkAsk.to)}.`, failed: false }
  }

  const stacked = typeof args.stacked === 'boolean' ? args.stacked : undefined
  if (stacked !== undefined && kind !== 'blocks') return { text: 'stacked is for a blocks link only: a shares link makes nothing wait. Nothing was linked.', failed: true }
  /* The stacked mark of a blocks link that is there already: set alone. */
  if (stacked !== undefined && existing) {
    const done = await edit(stacked ? 'stack' : 'unstack')
    if (!done.ok) return { text: done.why, failed: true }
    if (done.data.outcome === 'declined') return { text: done.data.why, failed: true }
    if (done.data.outcome === 'unchanged') return { text: `That link is ${stacked ? 'stacked' : 'not stacked'} already; nothing changed.`, failed: false }
    return { text: stackedSaid(said(linkAsk.to), said(linkAsk.from), stacked), failed: false }
  }
  const done = await edit('add', stacked !== undefined ? { stacked } : {})
  if (!done.ok) return { text: done.why, failed: true }
  if (done.data.outcome === 'declined') return { text: done.data.why, failed: true }
  if (done.data.outcome === 'unchanged') return { text: done.data.why || 'Already linked so; nothing changed.', failed: false }
  const line =
    kind === 'blocks'
      ? `${said(linkAsk.to)} now waits for ${said(linkAsk.from)}.${stacked ? ` ${stackedSaid(said(linkAsk.to), said(linkAsk.from), true)}` : ''}`
      : `${said(linkAsk.from)} and ${said(linkAsk.to)} now share. ${SHARES_MEANS}`
  return { text: `Linked: ${line} It is marked on the person’s Map as an agent’s, with Take back.`, failed: false }
}

/** One call at the door, by name; null for a name that is not one of these. */
export async function callMapTool(name: string, args: Record<string, unknown>, query: URLSearchParams): Promise<Answer | null> {
  if (name === 'read_map') return readMap(args, query)
  if (name === 'link_spaces') return linkSpaces(args, query)
  return null
}
