import { LIMITS, summaryRefusal, summaryWords, type SpaceLinkAct, type SpaceSection, type SpaceWaiting } from 'kehikot-module-protocol'

import { ordinal } from '@/runs'

import { actSaid, actionSaid, actionsOf, actsOn, addCall, blockedSaid, edgeSaid, linkCall, lockedOf, subSpacesSaid, type FlowEdge, type LinkCall, type MapNode } from '@/map'
import { placeChoices, sectionCall, type SectionCall } from '@/sections'

/*
 * A node's menu as tiles, worked out here and drawn by `NodeMenu` (node-menu.tsx). Pure, so every rule is a test: which
 * tiles there are, what each sends, when one is off and why, and which way an arrow key goes in the grid. Every tile
 * is a method the protocol already has for a space or a link (`view.goto`, `services.call`, `spaces.link`,
 * `spaces.sections`, `spaces.describe`, `spaces.unqueue`) or a move of the Map itself (going in); nothing here is new to the host.
 */

/** Each tile of the first page. */
export type TileId = 'open' | 'start' | 'stop' | 'cancel' | 'into' | 'summary' | 'section' | 'waits' | 'shares' | 'links'

/** The pages a tile opens: a pick of where, the summary's form, and the node's own links. */
export type Page = 'section' | 'waits' | 'shares' | 'links' | 'summary'

/**
 * One tile: its title (one or two words), its tooltip (the longer words), and why it is off (null when it can be
 * pressed). `page`: the page it opens instead of doing something at once. `on`: a switch tile's state.
 */
export interface Tile<Id extends string = string> {
  id: Id
  title: string
  said: string
  off: string | null
  page?: Page
  on?: boolean
}

export interface Group {
  id: 'run' | 'space' | 'links'
  title: string
  tiles: Tile<TileId>[]
}

/** What the menu needs to know besides the node: the Map's state around it, as `MapActs` holds it. */
export interface MenuOf {
  /** Whether this page started work there (so Stop can be pressed). */
  started: boolean
  /** The siblings the node waits for that are not done (its lock), as `waitingFor` says them. */
  waiting: readonly MapNode[]
  /** The other sub-spaces of the space shown: what it can be linked to. */
  siblings: readonly MapNode[]
  /** The sections of the space shown. */
  sections: readonly SpaceSection[]
  /** The lines drawn on the Map shown. */
  edges: readonly FlowEdge[]
  /** The node's own starts waiting in a queue, next first (`spaces.runs`, 2.161.0): what Cancel takes back. */
  queued: readonly SpaceWaiting[]
}

/** The node's own links that the person can change here: drawn by a person or an agent, not carried up, not a plan's. */
export const ownLinks = (node: Pick<MapNode, 'key'>, edges: readonly FlowEdge[]): FlowEdge[] =>
  edges.filter((edge) => (edge.from === node.key || edge.to === node.key) && actsOn(edge).length > 0)

/** Why Start cannot be pressed on this node, or null when it can. */
function startOff(node: MapNode, of: MenuOf): string | null {
  if (actionsOf(node.state, of.started, lockedOf(node, of.waiting)).includes('start')) return null
  if (node.state === 'done') return `${node.name} is done.`
  if (node.state === 'working') return 'Work is already going on there.'
  if (node.state === 'you') return `${node.name} needs your answer first: Open goes there.`
  return of.waiting.length ? `${blockedSaid(of.waiting)}.` : node.why || `${node.name} is blocked.`
}

/** What Cancel takes back: the node's next waiting start (the one its "Queued" mark names), by its title and place. */
function cancelSaid(node: MapNode, queued: readonly SpaceWaiting[]): string {
  const next = queued[0]
  if (!next) return `Cancel a start waiting to work in ${node.name}`
  return `Cancel “${next.title || 'Untitled'}”, ${ordinal(next.place)} in line to start in ${node.name}`
}

/**
 * The first page: Run (Open, Start, Stop, Cancel, Go in), Space (Summary, Section) and Links (Waits for, Shares, Links). Every
 * tile is always there, in the same place; one that cannot be pressed now is dimmed and says why.
 */
export function menuOf(node: MapNode, of: MenuOf): Group[] {
  /* Links and sections are among a space's own sub-spaces: a linked one (`linked`) has its links and section at its home. */
  const away = node.linked ? `${node.name} lives elsewhere: its links and section are changed at its home.` : null
  const others = of.siblings.filter((one) => one.key !== node.key && !one.linked)
  const own = ownLinks(node, of.edges)
  const alone = away ?? (others.length ? null : `${node.name} has no other sub-space beside it to link to.`)
  const canStop = actionsOf(node.state, of.started, lockedOf(node, of.waiting)).includes('stop')
  return [
    {
      id: 'run',
      title: 'Run',
      tiles: [
        { id: 'open', title: 'Open', said: actionSaid('open', node.name), off: null },
        { id: 'start', title: 'Start', said: actionSaid('start', node.name), off: startOff(node, of) },
        { id: 'stop', title: 'Stop', said: actionSaid('stop', node.name), off: canStop ? null : 'Map stops only work it started there, and none of it is running.' },
        { id: 'cancel', title: 'Cancel', said: cancelSaid(node, of.queued), off: of.queued.length ? null : `Nothing waits to start in ${node.name}.` },
        { id: 'into', title: 'Go in', said: `Show its ${subSpacesSaid(node)} on the Map`, off: node.children.length ? null : `${node.name} has no sub-spaces.` },
      ],
    },
    {
      id: 'space',
      title: 'Space',
      tiles: [
        { id: 'summary', title: 'Summary', said: node.summary ? `Change what ${node.name} provides: “${node.summary}”` : `Say what ${node.name} provides, in at most ${LIMITS.SPACE_SUMMARY_WORDS} words`, off: null, page: 'summary' },
        { id: 'section', title: 'Section', said: `Move ${node.name} to another section`, off: away ?? (of.sections.length ? null : 'There are no sections here. Add one with “Add a section”.'), page: 'section' },
      ],
    },
    {
      id: 'links',
      title: 'Links',
      tiles: [
        { id: 'waits', title: 'Waits for', said: `Make ${node.name} wait for another sub-space`, off: alone, page: 'waits' },
        { id: 'shares', title: 'Shares', said: `Say ${node.name} shares work with another sub-space`, off: alone, page: 'shares' },
        { id: 'links', title: 'Links', said: `Change the links of ${node.name}: early start, keep or unlink`, off: away ?? (own.length ? null : `${node.name} has no links you can change here.`), page: 'links' },
      ],
    },
  ]
}

/** A tile of a page that picks where: the call it sends when pressed. */
export type PickTile = Tile & { call: { link: LinkCall } | { section: SectionCall } }

/**
 * The tiles of a pick page. `waits`: each other sub-space, the node to wait for it; `shares`: each, to share work with;
 * `section`: each section, and none. One that is so already is off, saying so.
 */
export function picksOf(page: 'waits' | 'shares' | 'section', node: MapNode, of: MenuOf): PickTile[] {
  if (page === 'section') {
    const choices = placeChoices(node, of.sections)
    const here = of.sections.find((one) => one.id === node.section)
    return [
      ...(here ? [{ id: `section:${here.id}`, title: here.name, said: `${node.name} is in ${here.name}`, off: `${node.name} is in this section.`, call: { section: sectionCall.place(node, here.id) } }] : []),
      ...choices.map((choice) => ({
        id: `section:${choice.section ?? ''}`,
        title: choice.section ? (of.sections.find((one) => one.id === choice.section)?.name ?? choice.section) : 'No section',
        said: choice.said,
        off: null,
        call: { section: sectionCall.place(node, choice.section) },
      })),
    ]
  }
  if (node.linked) return []
  return of.siblings
    .filter((one) => one.key !== node.key && !one.linked)
    .flatMap((other) => {
      const call = page === 'waits' ? addCall(other, node, 'blocks') : addCall(node, other, 'shares')
      if (!call) return []
      const already =
        page === 'waits'
          ? of.edges.some((edge) => edge.kind === 'blocks' && edge.from === other.key && edge.to === node.key && !edge.carried)
          : of.edges.some((edge) => edge.kind === 'shares' && !edge.carried && ((edge.from === other.key && edge.to === node.key) || (edge.from === node.key && edge.to === other.key)))
      const said = page === 'waits' ? `${node.name} waits for ${other.name}` : `${node.name} and ${other.name} share work`
      return [{ id: `${page}:${other.key}`, title: other.name, said, off: already ? `${said} already.` : null, call: { link: call } }]
    })
}

/** One link of the node, on its links page: its sentence, then its tiles. */
export interface LinkRow {
  key: string
  said: string
  tiles: (Tile & { call: LinkCall })[]
}

/**
 * The links page: each of the node's own links (`ownLinks`) with what can be done to it. On a waits-for line, Early
 * start, a switch: on when the waiting space may start on the other's unmerged branch. On an agent's line, Keep link.
 * On every line, Unlink: take an agent's back, or remove the person's.
 */
export function linkRowsOf(node: Pick<MapNode, 'key'>, edges: readonly FlowEdge[], names: ReadonlyMap<string, string>): LinkRow[] {
  return ownLinks(node, edges).map((edge) => {
    const acts = actsOn(edge)
    const tiles: LinkRow['tiles'] = []
    const early = acts.find((act): act is Extract<SpaceLinkAct, 'stack' | 'unstack'> => act === 'stack' || act === 'unstack')
    if (early) tiles.push({ id: `early:${edge.key}`, title: 'Early start', said: actSaid(early, edge, names), off: null, on: edge.stacked, call: linkCall(edge, early) })
    if (acts.includes('keep')) tiles.push({ id: `keep:${edge.key}`, title: 'Keep link', said: `${actSaid('keep', edge, names)}: it stays, as yours`, off: null, call: linkCall(edge, 'keep') })
    const unlink = acts.includes('take-back') ? 'take-back' : 'remove'
    tiles.push({ id: `unlink:${edge.key}`, title: 'Unlink', said: actSaid(unlink, edge, names), off: null, call: linkCall(edge, unlink) })
    return { key: edge.key, said: edgeSaid(edge, names), tiles }
  })
}

/**
 * What the summary form says under its field: how many words of the ten, or why it would not be taken (`wrong`). An
 * empty field the person has not touched (`tried`: typed in it or pressed Save) is not wrong yet: it says the limit as
 * a quiet hint, so an editor opened on a space with no summary does not open on an error.
 */
export function summaryState(text: string, tried = true): { words: number; refused: string | null; said: string; wrong: boolean } {
  const words = summaryWords(text).length
  const refused = summaryRefusal(text)
  if (!words && !tried) return { words, refused, said: `Up to ${LIMITS.SPACE_SUMMARY_WORDS} words`, wrong: false }
  return { words, refused, said: refused ?? `${words} of ${LIMITS.SPACE_SUMMARY_WORDS} words`, wrong: refused !== null }
}

/** A tile's box, as the grid lays it out: where arrow keys go is worked out from these. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Which tile an arrow key moves to, from the one at `from`. Left and right go one back and on (stopping at the ends),
 * Home and End to the first and last; up and down to the nearest tile in the row above or below, the one closest
 * across. Rows are worked out from the boxes, so a grid that wraps into fewer columns, and the groups' headings
 * between rows, need nothing more. Null for any other key.
 */
export function stepIn(boxes: readonly Box[], from: number, key: string): number | null {
  const last = boxes.length - 1
  if (key === 'ArrowRight') return Math.min(last, from + 1)
  if (key === 'ArrowLeft') return Math.max(0, from - 1)
  if (key === 'Home') return 0
  if (key === 'End') return last
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null
  const at = boxes[from]
  if (!at) return null
  const middle = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
  const here = middle(at)
  const down = key === 'ArrowDown'
  const ahead = boxes.map((box, index) => ({ index, ...middle(box) })).filter((one) => (down ? one.y > here.y + 1 : one.y < here.y - 1))
  if (!ahead.length) return from
  const row = down ? Math.min(...ahead.map((one) => one.y)) : Math.max(...ahead.map((one) => one.y))
  const inRow = ahead.filter((one) => Math.abs(one.y - row) <= 1)
  return inRow.reduce((best, one) => (Math.abs(one.x - here.x) < Math.abs(best.x - here.x) ? one : best)).index
}
