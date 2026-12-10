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
  LayoutGrid,
  LoaderCircle,
  Lock,
  MessageCircleQuestion,
  MessageSquareWarning,
  Play,
  Square,
  ThumbsUp,
  type LucideIcon,
} from 'lucide-react'
import { createContext, useContext, useMemo, type ReactNode } from 'react'

import type { SpaceSection, SpaceState, TrackerRow } from 'kehikot-module-protocol'

import { placeChoices, sectionCall, type SectionCall } from '@/sections'
import { countSaid, heldOf, heldSaid, moreSaid, numberOf, restSaid, standingOf, type Pipeline, type Review } from '@/held'

import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ACTION_LABEL,
  actSaid,
  actionSaid,
  actionsOf,
  actsOn,
  addCall,
  badgeOf,
  edgeAbout,
  edgeSaid,
  edgeTags,
  kehikkoSaid,
  linkCall,
  lockedOf,
  needsSaid,
  subSpacesSaid,
  TAG_SAID,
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

/** The icon beside each state's word: decoration only, the word carries the meaning. */
const ICONS: Record<SpaceState, LucideIcon> = { you: CircleHelp, working: Activity, blocked: Clock, ready: Play, idle: Circle, done: Check }

const BADGE_VARIANT: Record<BadgeTone, 'default' | 'secondary' | 'outline'> = { strong: 'default', calm: 'secondary', quiet: 'outline' }

/**
 * A node's status as a labelled badge: the word always, the icon beside it, the host's why in the tooltip. Never colour alone. A held node says "Blocked"
 * only: what it waits for is its lock's tooltip (`NodeButtons`). None where a conversation works: its moving border
 * and its buttons say it (`nodeTone`), and its spoken name still says "Working" (`nodeSaid`).
 */
export function StateBadge({ node, waiting }: { node: MapNode; waiting: readonly MapNode[] }) {
  const badge = badgeOf(node, waiting)
  if (node.state === 'working') return null
  const shown: SpaceState = badge.label === 'Blocked' ? 'blocked' : node.state
  const Icon = ICONS[shown]
  return (
    <Badge variant={BADGE_VARIANT[badge.tone]} title={badge.title} data-state-badge={shown} className={`max-w-full min-w-0 shrink text-[length:inherit] ${badge.tone === 'quiet' && shown !== 'blocked' ? 'text-muted-foreground' : ''}`}>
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
  const shown: SpaceState = node.state !== 'working' && badgeOf(node, waiting).label === 'Blocked' ? 'blocked' : node.state
  const Icon = ICONS[shown]
  return <Icon aria-hidden className="text-muted-foreground size-3 shrink-0" data-map-state-icon={shown} />
}

/** Whether the person asked for less motion: then nothing moves (a working border stands still, a cleared line has no stream). */
export const stillMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A node's border classes for its tone (`nodeTone`), in the theme's tokens: green ready, blue working (with a sweep
 * running round it, `map-sweep` in index.css, unless `still`), red blocked, yellow needs you; plain otherwise.
 */
export function toneClass(tone: NodeTone | null, still: boolean): string {
  if (tone === 'you') return 'border-warning'
  if (tone === 'ready') return 'border-success'
  if (tone === 'blocked') return 'border-destructive'
  if (tone === 'working') return still ? 'border-info' : 'border-info map-sweep'
  return ''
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
 * runs and nothing holds it, Stop where work Map started runs, Open always. A held node (`lockedOf`) shows a lock in
 * Start's place, whose tooltip says what it waits for (`blockedSaid`). A node that needs the person shows a question
 * sign first, whose tooltip says so (`needsSaid`) and whose press goes to the space, where its conversation asks (the
 * same `view.goto` as Open). A compact node shows no Open: its menu has it.
 */
export function NodeButtons({ node, waiting, compact = false }: { node: MapNode; waiting: readonly MapNode[]; compact?: boolean }) {
  const acts = useActs()
  const locked = lockedOf(node, waiting)
  const actions = actionsOf(node.state, acts.started(node), locked).filter((action) => !compact || action !== 'open')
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
        if (action === 'open') return <KehikkoChip key={action} node={node} />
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
 * Open, as the kehikko the space works in: a quiet chip with the kehikko's icon and name (cut to fit; whole in its
 * tooltip, which also says when it is the kehikko of the space above). A press goes there (`view.goto`, the same Open
 * as the menu's). "Open" where the host sent no kehikko for the space.
 */
function KehikkoChip({ node }: { node: MapNode }) {
  const acts = useActs()
  const name = node.kehikko ? node.kehikko.name || node.kehikko.key : null
  const said = actionSaid('open', node.name)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className={`${CONTROL} h-6 w-auto max-w-full min-w-0 shrink px-1.5 text-[length:inherit]`}
          aria-label={node.kehikko ? `${said}. ${kehikkoSaid(node.kehikko)}` : said}
          data-map-action="open"
          data-map-kehikko={node.kehikko?.key ?? ''}
          onClick={() => acts.action(node, 'open')}
        >
          <LayoutGrid aria-hidden className={CONTROL_ICON} />
          <span className="truncate">{name ?? ACTION_LABEL.open}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent className={TIP} collisionPadding={TIP_EDGE}>{node.kehikko ? kehikkoSaid(node.kehikko) : said}</TooltipContent>
    </Tooltip>
  )
}

/** The icon at a line's middle for what it marks (`edgeMark`): an agent's link to keep, a space let start early. */
export const MARK_ICON: Partial<Record<EdgeTag, LucideIcon>> = { agent: Bot, early: GitBranch }

/**
 * A node's menu: its actions, going into it, linking it to a sibling, and moving it to another section — the
 * keyboard's and a single pointer's way to do what the canvas does by dragging (WCAG 2.2, 2.5.7 Dragging Movements).
 */
export function NodeMenuItems({ node, siblings, waiting }: { node: MapNode; siblings: readonly MapNode[]; waiting: readonly MapNode[] }) {
  const acts = useActs()
  const others = siblings.filter((one) => one.key !== node.key)
  const places = placeChoices(node, acts.sections)
  return (
    <>
      <DropdownMenuLabel className="max-w-64 truncate">{node.name}</DropdownMenuLabel>
      {actionsOf(node.state, acts.started(node), lockedOf(node, waiting)).map((action) => (
        <DropdownMenuItem key={action} data-map-menu-action={action} onSelect={() => acts.action(node, action)}>
          {actionSaid(action, node.name)}
        </DropdownMenuItem>
      ))}
      {node.children.length ? (
        <DropdownMenuItem data-map-into={node.key} onSelect={() => acts.into(node)}>
          Show its {subSpacesSaid(node)}
        </DropdownMenuItem>
      ) : null}
      {others.length ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-map-link-sub="blocks">{node.name} waits for…</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {others.map((other) => (
                <DropdownMenuItem key={other.key} onSelect={() => link(acts, addCall(other, node, 'blocks'))}>
                  {other.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-map-link-sub="shares">Shares work with…</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {others.map((other) => (
                <DropdownMenuItem key={other.key} onSelect={() => link(acts, addCall(node, other, 'shares'))}>
                  {other.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </>
      ) : null}
      {places.length ? (
        <>
          <DropdownMenuSeparator />
          {places.map((place) => (
            <DropdownMenuItem key={place.section ?? ''} data-map-place={place.section ?? ''} onSelect={() => acts.section(sectionCall.place(node, place.section))}>
              {place.said}
            </DropdownMenuItem>
          ))}
        </>
      ) : null}
    </>
  )
}

const link = (acts: MapActs, call: LinkCall | null) => {
  if (call) acts.link(call)
}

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
