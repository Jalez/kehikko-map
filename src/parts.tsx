import {
  Activity,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CirclePause,
  CircleSlash,
  CircleX,
  Bot,
  Clock,
  Eye,
  GitBranch,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Hourglass,
  LayoutGrid,
  Link2,
  LoaderCircle,
  Lock,
  MessageCircleQuestion,
  MessageSquareWarning,
  OctagonAlert,
  Pause,
  Play,
  Square,
  ThumbsUp,
  type LucideIcon,
} from 'lucide-react'
import { createContext, useContext, useMemo, type ReactNode } from 'react'

import type { SpaceSection, SpaceWaiting, TrackerRow } from 'kehikot-module-protocol'

import { ordinal, queuedMark, waitingSaid, type NodeRuns } from '@/runs'
import type { SectionCall } from '@/sections'
import { countSaid, heldOf, heldSaid, moreSaid, numberOf, restSaid, standingOf, type Pipeline, type Review } from '@/held'

import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import {
  ACTION_LABEL,
  actSaid,
  actionSaid,
  actionsOf,
  actsOn,
  badgeOf,
  edgeAbout,
  edgeSaid,
  edgeTags,
  kehikkoName,
  kehikkoSaid,
  linkCall,
  linkedSaid,
  NO_KEHIKKO,
  lockedOf,
  needsSaid,
  TAG_SAID,
  type BadgeKind,
  type BadgeTone,
  type CardAction,
  type EdgeTag,
  type NodeTone,
  type FlowEdge,
  type LinkCall,
  type MapNode,
} from '@/map'

/**
 * The parts the canvas and the list view share: a node's status badge, its buttons and its menu, and a line's words
 * and its menu. One copy of each, so the two views say and offer the same.
 */

/** What a press on a node or a line does, given once to everything drawn (the canvas's node and edge types read it from here). */
export interface MapActs {
  /** Start, Stop or Open, as the node's buttons and menu offer them. */
  action(node: MapNode, action: CardAction): void
  /** Go into a node: its sub-spaces become the Map. */
  into(node: MapNode): void
  /** A linked space's link icon: go to where it lives, its home parent's Map (`view.goto`; the Map's own Root for Root). */
  home(node: MapNode): void
  /** One `spaces.link` call: the person's add, keep, take back, remove, or "may start before the merge". */
  link(call: LinkCall): void
  /** Whether this page started work in a node (so Stop is offered). */
  started(node: MapNode): boolean
  /** The names of every space, by key, for a line's words. */
  names: ReadonlyMap<string, string>
  /** What each node's space holds of the trackers, by node key (`Spaces.held`); empty until read, and where a read failed. */
  held: ReadonlyMap<string, readonly TrackerRow[]>
  /** One `spaces.sections` call: the person's edit of the sections of the space shown, or of which one a sub-space is in. */
  section(call: SectionCall): void
  /** The space shown, by path ([] is Root), and its sections in order: the Map's columns. */
  at: readonly string[]
  sections: readonly SpaceSection[]
  /** The lines drawn on the Map shown: a node's menu offers what can be done to its own. */
  edges: readonly FlowEdge[]
  /** One `spaces.describe` call: the person's new summary of a space. */
  describe(node: MapNode, summary: string): void
  /** Each space's own runs, at work and waiting, by node key (`spaces.runs`, `runsByKey`); empty until read, and from an older host. */
  runs: ReadonlyMap<string, NodeRuns>
  /** One `spaces.unqueue` call: the person's cancel of a start waiting to work in a space. */
  unqueue(node: MapNode, wait: SpaceWaiting): void
}

export const Acts = createContext<MapActs | null>(null)

const PIPELINE_ICON: Record<Pipeline, LucideIcon> = {
  success: CircleCheck,
  failed: CircleX,
  running: LoaderCircle,
  pending: CircleDashed,
  canceled: CircleSlash,
  skipped: CircleSlash,
  manual: CirclePause,
}
const REVIEW_ICON: Record<Review, LucideIcon> = { approved: ThumbsUp, 'changes-requested': MessageSquareWarning, required: Eye }

/**
 * One icon for what an item is and where it stands, as GitHub and GitLab draw them: an issue open or closed, a change
 * open, draft, merged or closed. Its words are the item's tooltip.
 */
function standingIcon(row: TrackerRow): LucideIcon {
  const standing = standingOf(row)
  if (row.kind === 'issue') return standing === 'closed' ? CircleCheck : CircleDot
  return { open: GitPullRequest, draft: GitPullRequestDraft, merged: GitMerge, closed: GitPullRequestClosed }[standing]
}

/** One item, or the "+N": a small focusable row whose shadcn tooltip and accessible name say it whole. */
function HeldRow({ said, className, children, ...data }: { said: string; className?: string; children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          role="img"
          aria-label={said}
          className={`focus-visible:ring-ring inline-flex h-[1.25em] items-center gap-0.5 rounded-sm px-0.5 leading-none tabular-nums outline-none focus-visible:ring-2 ${className ?? ''}`}
          {...data}
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent className={TIP} collisionPadding={TIP_EDGE}>{said}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The issues and changes a node's space holds, each one compact row: an icon for what it is and where it stands, its
 * number as its tracker writes it, and on a change its CI and review as icons. No words on the node: each row's
 * tooltip and accessible name say it whole (`heldSaid`). The most pressing first; past `HELD_SHOWN`, "+N", whose
 * tooltip lists the rest. Nothing while the space holds nothing, or before the reading has answered.
 */
export function HeldChips({ node }: { node: MapNode }) {
  const rows = useActs().held.get(node.key)
  const held = useMemo(() => heldOf(rows ?? []), [rows])
  if (!held.shown.length) return null
  return (
    <ul className="flex w-full min-w-0 items-center gap-x-1.5 overflow-hidden" aria-label={`What ${node.name} holds`} data-map-held={node.key}>
      {held.shown.map((row) => (
        <li key={`${row.repo} ${row.kind} ${row.number}`} className="min-w-0">
          <HeldItem row={row} />
        </li>
      ))}
      {held.more ? (
        <li>
          <HeldRow said={restSaid(held.rest)} className="text-muted-foreground" data-map-held-more="">
            {moreSaid(held.more)}
          </HeldRow>
        </li>
      ) : null}
    </ul>
  )
}

/**
 * What a compact node holds, as a count: a pull request icon and how many issues and changes. Its tooltip and name
 * list every one (`countSaid`). Nothing while it holds nothing.
 */
export function HeldCount({ node }: { node: MapNode }) {
  const rows = useActs().held.get(node.key)
  const said = useMemo(() => countSaid(rows ?? []), [rows])
  if (!said || !rows) return null
  return (
    <HeldRow said={said} className="text-muted-foreground" data-map-held-count={node.key}>
      <GitPullRequest aria-hidden className="size-3 shrink-0" />
      <span className="font-medium">{heldOf(rows, Infinity).shown.length}</span>
    </HeldRow>
  )
}

function HeldItem({ row }: { row: TrackerRow }) {
  const standing = standingOf(row)
  const Standing = standingIcon(row)
  const Pipe = row.kind === 'change' && row.pipeline ? PIPELINE_ICON[row.pipeline] : null
  const Seen = row.kind === 'change' && row.review && row.state === 'open' ? REVIEW_ICON[row.review] : null
  return (
    <HeldRow said={heldSaid(row)} className={standing === 'open' || standing === 'draft' ? '' : 'text-muted-foreground'} data-map-held-item={numberOf(row)} data-standing={standing}>
      <Standing aria-hidden className="size-3 shrink-0" />
      <span className="font-medium">{numberOf(row)}</span>
      {Pipe && row.pipeline ? <Pipe aria-hidden className={`size-3 shrink-0 ${row.pipeline === 'running' ? 'motion-safe:animate-spin' : ''}`} data-pipeline={row.pipeline} /> : null}
      {Seen && row.review ? <Seen aria-hidden className="size-3 shrink-0" data-review={row.review} /> : null}
    </HeldRow>
  )
}

export function useActs(): MapActs {
  const acts = useContext(Acts)
  if (!acts) throw new Error('A Map part was drawn outside the Map.')
  return acts
}

/** The icon beside each state's word: decoration only, the word carries the meaning. Paused and stalled have their own. */
const ICONS: Record<BadgeKind, LucideIcon> = { you: CircleHelp, working: Activity, blocked: Clock, ready: Play, idle: Circle, done: Check, paused: Pause, stalled: OctagonAlert }

const BADGE_VARIANT: Record<BadgeTone, 'default' | 'secondary' | 'outline'> = { strong: 'default', calm: 'secondary', quiet: 'outline' }

/**
 * A node's status as a labelled badge: the word always, the icon beside it, the host's why in the tooltip. Never colour alone. A held node says "Blocked"
 * only: what it waits for is its lock's tooltip (`NodeButtons`). None where a conversation works: its moving border
 * and its buttons say it (`nodeTone`), and its spoken name still says "Working" (`nodeSaid`).
 */
export function StateBadge({ node, waiting }: { node: MapNode; waiting: readonly MapNode[] }) {
  const badge = badgeOf(node, waiting)
  if (node.state === 'working') return null
  const shown = badge.kind
  const Icon = ICONS[shown]
  return (
    <Badge variant={BADGE_VARIANT[badge.tone]} title={badge.title} data-state-badge={shown} className={`max-w-full min-w-0 shrink text-[length:inherit] ${badge.tone === 'quiet' && shown !== 'blocked' && shown !== 'done' ? 'text-muted-foreground' : ''}`}>
      <Icon aria-hidden />
      <span className="truncate">{badge.label}</span>
    </Badge>
  )
}

/**
 * A node's state as its icon alone, where its badge has no room (a minimal tile): the badge's icon, Activity where work
 * goes on. Never alone: the tile's name, border and spoken name say the state too, and its word is in the tooltip.
 */
export function StateIcon({ node, waiting }: { node: MapNode; waiting: readonly MapNode[] }) {
  const shown: BadgeKind = node.state === 'working' ? 'working' : badgeOf(node, waiting).kind
  const Icon = ICONS[shown]
  return <Icon aria-hidden className="text-muted-foreground size-3 shrink-0" data-map-state-icon={shown} />
}

/**
 * "Queued · 2nd" on a space whose start waits (`queuedMark`, 2.161.0): an outlined badge with an hourglass, never a
 * colour alone; its tooltip says each waiting start's title, its place in whose queue, and why it waits (`waitingSaid`).
 * Focusable, so the keyboard reaches what it says. Nothing where nothing waits. Cancel is in the node's menu.
 */
export function QueuedMark({ node, short = false }: { node: MapNode; short?: boolean }) {
  const acts = useActs()
  const runs = acts.runs.get(node.key)
  const mark = queuedMark(runs)
  if (!mark || !runs) return null
  const said = runs.waiting.map((wait) => waitingSaid(wait, acts.names)).join('. ')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" tabIndex={0} aria-label={`${mark}. ${said}`} className={`text-muted-foreground focus-visible:ring-ring w-fit max-w-full min-w-0 ${short ? 'shrink-0' : 'shrink'} text-[length:inherit] outline-none focus-visible:ring-2`} data-map-queued={node.key}>
          <Hourglass aria-hidden />
          {/* `short`: a compact node's crowded row has room for "2nd"; the whole mark stays its label and tooltip. */}
          <span className="truncate">{short ? ordinal(runs.waiting[0]!.place) : mark}</span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-queued-tip={node.key}>
        {said}
      </TooltipContent>
    </Tooltip>
  )
}

/** Whether the person asked for less motion: then nothing moves (a working border stands still, a cleared line has no stream). */
export const stillMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A node's border classes for its tone (`nodeTone`), in the theme's tokens: green done and nothing else, blue working
 * (with a sweep running round it, `map-sweep` in index.css, unless `still`), red blocked, yellow needs you, magenta
 * stalled, grey paused, the foreground's own for ready. Never alone: the badge's word and icon say each.
 */
export function toneClass(tone: NodeTone | null, still: boolean): string {
  if (tone === 'you') return 'border-warning'
  if (tone === 'stalled') return 'border-stalled'
  if (tone === 'done') return 'border-success'
  if (tone === 'paused') return 'border-muted-foreground'
  if (tone === 'ready') return 'border-primary'
  if (tone === 'blocked') return 'border-destructive'
  if (tone === 'working') return still ? 'border-info' : 'border-info map-sweep'
  return ''
}

/**
 * A linked space's box (protocol 2.160.0, `MapNode.linked`): its border dashed, in its tone's colour still, so where it
 * stands reads as on any node; its background the theme's muted one, its text full strength.
 */
export const LINKED_CLASS = 'border-dashed bg-muted text-foreground'

/**
 * The marker of a linked space: a link icon in the node's corner, the one marker that stays at every step. Its shadcn
 * tooltip and accessible name say where it lives (`linkedSaid`); a press goes there (`MapActs.home`).
 */
export function LinkedMark({ node, className = '' }: { node: MapNode; className?: string }) {
  const acts = useActs()
  if (!node.linked) return null
  const said = linkedSaid(node.linked)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={said}
          className={`nodrag nopan text-foreground bg-background hover:bg-accent focus-visible:ring-ring inline-flex items-center justify-center rounded-full border outline-none focus-visible:ring-2 ${className}`}
          data-map-linked={node.key}
          onClick={(event) => {
            event.stopPropagation()
            acts.home(node)
          }}
        >
          <Link2 aria-hidden className="size-full" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64" data-map-linked-tip={node.key}>
        {said}
      </TooltipContent>
    </Tooltip>
  )
}

const ACTION_ICON: Record<Exclude<CardAction, 'open'>, LucideIcon> = { start: Play, stop: Square }

/**
 * A tooltip that fits any module, 80 pixels wide included: never wider than the window, its words wrapping, kept
 * `TIP_EDGE` pixels off the window's edges (`collisionPadding`). The shots fail on a tooltip past an edge.
 */
export const TIP = 'max-w-[min(16rem,calc(100vw-0.5rem))] break-words'
export const TIP_EDGE = 4

/**
 * The one look of a node's controls — lock, Start, Stop and the kehikko chip — so they cannot drift apart: muted icons
 * on the node itself, no fill and no border; a press or focus shows only a faint accent behind it and the focus ring.
 * `CONTROL` is the box (24 px square; the chip widens it to its name), `CONTROL_ICON` the icon in it. Pass `CONTROL`
 * last to a shadcn `Button` (ghost), so its own sizes and colours give way.
 */
export const CONTROL =
  'nodrag nopan text-muted-foreground hover:text-muted-foreground hover:bg-accent/50 dark:hover:bg-accent/50 focus-visible:ring-ring inline-flex size-6 shrink-0 items-center justify-center gap-1 rounded-md border-0 bg-transparent p-0 font-normal shadow-none outline-none focus-visible:ring-2'
export const CONTROL_ICON = 'size-3.5 shrink-0'

/**
 * A node's buttons, as icons with a tooltip each (their accessible name is the whole `actionSaid`): Start where nothing
 * runs and nothing holds it, Stop where work Map started runs. A held node (`lockedOf`) shows a lock in
 * Start's place, whose tooltip says what it waits for (`blockedSaid`). A node that needs the person shows a question
 * sign first, whose tooltip says so (`needsSaid`) and whose press goes to the space, where its conversation asks (the
 * same `view.goto` as Open). No Open: the kehikko chip (`KehikkoChip`) and the menu have it.
 */
export function NodeButtons({ node, waiting }: { node: MapNode; waiting: readonly MapNode[] }) {
  const acts = useActs()
  const locked = lockedOf(node, waiting)
  const actions = actionsOf(node.state, acts.started(node), locked).filter((action) => action !== 'open')
  const held = badgeOf(node, waiting).title
  const needs = needsSaid(node)
  return (
    /* One row, never wrapped: the chip, last, is what gives way (cut, whole in its tooltip). */
    <div className="flex min-w-0 flex-1 items-center gap-1">
      {node.state === 'you' ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className={CONTROL} aria-label={`${needs}. Goes to ${node.name}.`} data-map-needs={node.key} onClick={() => acts.action(node, 'open')}>
              <MessageCircleQuestion aria-hidden className={CONTROL_ICON} />
            </Button>
          </TooltipTrigger>
          <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-needs-tip={node.key}>
            {needs}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {locked ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span role="img" tabIndex={0} aria-label={held} className={CONTROL} data-map-lock={node.key}>
              <Lock aria-hidden className={CONTROL_ICON} />
            </span>
          </TooltipTrigger>
          <TooltipContent className={TIP} collisionPadding={TIP_EDGE}>{held}</TooltipContent>
        </Tooltip>
      ) : null}
      {actions.map((action) => {
        const Icon = ACTION_ICON[action]
        return (
          <Tooltip key={action}>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className={CONTROL}
                aria-label={actionSaid(action, node.name)}
                data-map-action={action}
                onClick={() => acts.action(node, action)}
              >
                <Icon aria-hidden className={CONTROL_ICON} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{ACTION_LABEL[action]}</TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

/**
 * The kehikko the space works in, under its summary (0.1.14): a small chip with the kehikko's icon and name ("Unnamed
 * kehikko" for one with none; cut to fit, whole in its tooltip, which also says when it is the kehikko of the space
 * above). A press opens the space on it: Open, the same `view.goto` as the menu's. A space the host sent no kehikko for
 * says "No kehikko", muted and italic; a press still goes to the space, wherever the host opens it.
 */
export function KehikkoChip({ node }: { node: MapNode }) {
  const acts = useActs()
  const said = node.kehikko ? kehikkoSaid(node.kehikko) : `${NO_KEHIKKO} yet.`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className={`${CONTROL} -ml-1 h-[1.25em] w-auto max-w-full min-w-0 shrink justify-start self-start px-1 text-[length:inherit] has-[>svg]:px-1 ${node.kehikko ? '' : 'italic'}`}
          aria-label={`${actionSaid('open', node.name)}. ${said}`}
          data-map-action="open"
          data-map-kehikko={node.kehikko?.key ?? ''}
          onClick={() => acts.action(node, 'open')}
        >
          <LayoutGrid aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{node.kehikko ? kehikkoName(node.kehikko) : NO_KEHIKKO}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-kehikko-tip={node.key}>
        {said}
      </TooltipContent>
    </Tooltip>
  )
}

/** The icon at a line's middle for what it marks (`edgeMark`): an agent's link to keep, a space let start early. */
export const MARK_ICON: Partial<Record<EdgeTag, LucideIcon>> = { agent: Bot, early: GitBranch }

/** The word of each tag a line carries, as small outlined words beside it in the list view: never a colour alone. */
export function EdgeTagWords({ edge }: { edge: FlowEdge }) {
  const tags = edgeTags(edge)
  if (!tags.length) return null
  return (
    <>
      {tags.map((tag) => (
        <Badge key={tag} variant="outline" className="h-4 px-1 py-0 text-[10px] font-normal" data-map-tag={tag}>
          {TAG_SAID[tag].word}
        </Badge>
      ))}
    </>
  )
}

/**
 * A line's menu: what it is (its sentence, its why, whose it is) and what the person can do to it — keep or take back
 * an agent's, remove their own, and on a blocks link let the waiting space start on the unmerged branch of the one it
 * waits for, or wait for the merge. A line set inside, or by a plan, is changed there, and says so.
 */
export function EdgeMenuItems({ edge }: { edge: FlowEdge }) {
  const acts = useActs()
  const about = edgeAbout(edge, acts.names)
  return (
    <>
      <DropdownMenuLabel className="text-foreground max-w-72 whitespace-normal">{edgeSaid(edge, acts.names)}</DropdownMenuLabel>
      {about.map((line) => (
        <p key={line} className="text-muted-foreground max-w-72 px-2 pb-1 text-xs">
          {line}
        </p>
      ))}
      {actsOn(edge).length ? <DropdownMenuSeparator /> : null}
      {actsOn(edge).map((act) => (
        <DropdownMenuItem key={act} data-map-act={act} variant={act === 'take-back' || act === 'remove' ? 'destructive' : 'default'} onSelect={() => acts.link(linkCall(edge, act))}>
          {actSaid(act, edge, acts.names)}
        </DropdownMenuItem>
      ))}
    </>
  )
}
