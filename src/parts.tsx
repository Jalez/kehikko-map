import {
  Activity,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CirclePause,
  CircleSlash,
  CircleX,
  Clock,
  Eye,
  LoaderCircle,
  MessageSquareWarning,
  Play,
  ThumbsUp,
  type LucideIcon,
} from 'lucide-react'
import { createContext, useContext, useMemo } from 'react'

import type { SpaceSection, SpaceState, TrackerRow } from 'kehikot-module-protocol'

import { placeChoices, sectionCall, type SectionCall } from '@/sections'
import { PIPELINE_SAID, REVIEW_SAID, STANDING_SAID, heldOf, heldSaid, moreSaid, numberOf, standingOf, type Pipeline, type Review } from '@/held'

import { Badge, Button } from 'kehikot-module-protocol/client/ui'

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
  linkCall,
  primaryLoud,
  subSpacesSaid,
  TAG_SAID,
  type BadgeTone,
  type CardAction,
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
 * The issues and changes a node's space holds, as chips: the number as its tracker writes it, where it stands, and on
 * a change its CI and review, each an icon with its word. The CI and review words fold away when the list is narrow
 * (`@container`) and stay in the chip's label and tooltip. The most pressing first, then "+N more". Nothing while the
 * space holds nothing, or before the reading has answered.
 */
export function HeldChips({ node }: { node: MapNode }) {
  const rows = useActs().held.get(node.key)
  const held = useMemo(() => heldOf(rows ?? []), [rows])
  if (!held.shown.length) return null
  return (
    <ul className="@container flex w-full min-w-0 flex-wrap items-center gap-1" aria-label={`What ${node.name} holds`} data-map-held={node.key}>
      {held.shown.map((row) => (
        <li key={`${row.repo} ${row.kind} ${row.number}`} className="max-w-full min-w-0">
          <HeldChip row={row} />
        </li>
      ))}
      {held.more ? (
        <li className="text-muted-foreground text-[10px]" data-map-held-more>
          {moreSaid(held.more)}
        </li>
      ) : null}
    </ul>
  )
}

/** The CI and review words: shown where the chips have room, folded under 14rem; the icon and the chip's label stay. */
const ROOMY = 'hidden @[14rem]:inline'

function HeldChip({ row }: { row: TrackerRow }) {
  const standing = standingOf(row)
  const said = heldSaid(row)
  const Pipe = row.kind === 'change' && row.pipeline ? PIPELINE_ICON[row.pipeline] : null
  const Seen = row.kind === 'change' && row.review && row.state === 'open' ? REVIEW_ICON[row.review] : null
  return (
    <Badge variant={standing === 'open' ? 'secondary' : 'outline'} className="h-4 max-w-full gap-1 px-1 py-0 text-[10px] font-normal" title={said} aria-label={said} data-map-held-item={numberOf(row)} data-standing={standing}>
      <span className="font-medium tabular-nums">{numberOf(row)}</span>
      <span className={standing === 'open' ? undefined : 'text-muted-foreground'}>{STANDING_SAID[standing]}</span>
      {Pipe && row.pipeline ? (
        <span className="inline-flex items-center gap-0.5" data-pipeline={row.pipeline}>
          <Pipe aria-hidden className={`size-3 shrink-0 ${row.pipeline === 'running' ? 'motion-safe:animate-spin' : ''}`} />
          <span className={ROOMY}>{PIPELINE_SAID[row.pipeline]}</span>
        </span>
      ) : null}
      {Seen && row.review ? (
        <span className="inline-flex items-center gap-0.5" data-review={row.review}>
          <Seen aria-hidden className="size-3 shrink-0" />
          <span className={ROOMY}>{REVIEW_SAID[row.review]}</span>
        </span>
      ) : null}
    </Badge>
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
 * A node's status as a labelled badge: the word always, the icon beside it (it pulses gently where work goes on, and
 * stands still for reduced motion), the host's why in the tooltip. Never colour alone.
 */
export function StateBadge({ node, after }: { node: MapNode; after: readonly MapNode[] }) {
  const badge = badgeOf(node, after)
  const Icon = ICONS[node.state]
  return (
    <Badge variant={BADGE_VARIANT[badge.tone]} title={badge.title} data-state-badge={node.state} className={`max-w-full shrink ${badge.tone === 'quiet' && node.state !== 'blocked' ? 'text-muted-foreground' : ''}`}>
      <Icon aria-hidden className={node.state === 'working' ? 'motion-safe:animate-pulse' : undefined} />
      <span className="truncate">{badge.label}</span>
    </Badge>
  )
}

/** A node's buttons: Start, Stop or Open, the first its primary action. Words, never an icon alone. */
export function NodeButtons({ node }: { node: MapNode }) {
  const acts = useActs()
  const actions = actionsOf(node.state, acts.started(node))
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {actions.map((action, index) => (
        <Button
          key={action}
          size="sm"
          variant={index === 0 && primaryLoud(node.state) ? 'default' : 'outline'}
          className="nodrag nopan h-6 px-2 text-xs"
          aria-label={actionSaid(action, node.name)}
          title={actionSaid(action, node.name)}
          data-map-action={action}
          onClick={() => acts.action(node, action)}
        >
          {ACTION_LABEL[action]}
        </Button>
      ))}
    </div>
  )
}

/**
 * A node's menu: its actions, going into it, linking it to a sibling, and moving it to another section — the
 * keyboard's and a single pointer's way to do what the canvas does by dragging (WCAG 2.2, 2.5.7 Dragging Movements).
 */
export function NodeMenuItems({ node, siblings }: { node: MapNode; siblings: readonly MapNode[] }) {
  const acts = useActs()
  const others = siblings.filter((one) => one.key !== node.key)
  const places = placeChoices(node, acts.sections)
  return (
    <>
      <DropdownMenuLabel className="max-w-64 truncate">{node.name}</DropdownMenuLabel>
      {actionsOf(node.state, acts.started(node)).map((action) => (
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

/** The word of each tag a line carries, as small outlined words on its label: never a colour alone. */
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
