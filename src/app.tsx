import { Activity, ArrowDown, Check, ChevronDown, ChevronRight, Circle, CircleHelp, Clock, Play, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'

import type { HeaderItem, PressValue, SpaceLinkAct, SpaceLinkKind, SpaceState } from 'kehikot-module-protocol'
import { Cover, coverFor, useServerStanding } from 'kehikot-module-protocol/client/react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger, GetStarted } from 'kehikot-module-protocol/client/ui'

import { HeaderMenus } from '@/components/header-menus'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { headerItems, placePressed, pressed, type Place, type Showing } from '@/header'
import {
  ACT_LABEL,
  ACTION_LABEL,
  EMPTY_LEDE,
  GET_STARTED_LEDE,
  LINK_MEANS,
  LOOSE_SAID,
  ROOT_NAME,
  actionSaid,
  actionsOf,
  actsOn,
  activityOf,
  badgeOf,
  callSaid,
  declinedSaid,
  eachNode,
  edgeSaid,
  editorCall,
  failureSaid,
  flowOf,
  readFailSaid,
  linkCall,
  linkNote,
  nodeKey,
  nodeSaid,
  offSaid,
  primaryLoud,
  roadmapOf,
  subSpacesSaid,
  subStatesSaid,
  toReview,
  unlinked,
  type BadgeTone,
  type CardAction,
  type FlowEdge,
  type LinkCall,
  type MapNode,
  type MapRead,
  type PathStep,
} from '@/map'
import { spacesOf, type Spaces } from '@/wire/spaces'
import { PAGE_SKILLS } from '../skills-offered.ts'
import { useKehikot, type Host } from '@/wire/use-kehikot'

type Press = { item: string; value?: PressValue }

/** What the page does for the two place items of its header (`placePressed`): set by the Map shown, called by a press. */
type Acts = { up(depth: number): void; open(): void }

/**
 * The page. It owns every bit of its state: the view the header switch is on, the space whose Map is shown, and the
 * Map as last read. The host draws the header from what is declared here, and is told the whole list again whenever
 * it changes. Everything about the spaces is the host's, read and edited through `spaces.*` (`wire/spaces.ts`).
 */
export function App() {
  const [showing, setShowing] = useState<Showing>('all')
  /* One handler for a press from the host's menus and from this page's own copy of them. A sentence is "not taken, and why". */
  /* The spaces above the Map's, only while it shows one the canvas is not in; the Map reports it, a press acts on it. */
  const [place, setPlace] = useState<Place>(null)
  const acts = useRef<Acts | null>(null)
  const press = useCallback(
    ({ item, value }: Press) => {
      if (item === 'up' || item === 'open') {
        const asked = placePressed(item, value, place)
        if (typeof asked === 'string') return asked
        if ('open' in asked) acts.current?.open()
        else acts.current?.up(asked.up)
        return
      }
      const view = pressed(item, value)
      if (view !== 'all' && view !== 'not-done') return view
      setShowing(view)
    },
    [place],
  )
  const host = useKehikot({ onPress: press })
  const items = useMemo(() => headerItems(showing, place), [showing, place])
  const { header } = host
  useEffect(() => header(items), [header, items])
  return <Screen host={host} items={items} showing={showing} onPress={press} onPlace={setPlace} acts={acts} />
}

/** Everything drawn, from a plain `Host`, so a test draws it with a made-up context and a fake `Spaces`. */
export function Screen({
  host,
  spaces,
  items = headerItems('all'),
  showing = 'all',
  onPress = () => {},
  onPlace,
  acts,
}: {
  host: Host
  spaces?: Spaces
  items?: HeaderItem[]
  showing?: Showing
  onPress?: (press: Press) => void
  /** Told the spaces above the Map's whenever it shows a space the canvas is not in (null when it does not). */
  onPlace?: (place: Place) => void
  /** Where the Map puts what the header's place items do. */
  acts?: MutableRefObject<Acts | null>
}) {
  const server = useServerStanding()
  const [again, setAgain] = useState(0)
  const cover = coverFor({ ...host, server }, { project: true })
  const { request } = host
  const asks = useMemo(() => spaces ?? spacesOf(request), [spaces, request])

  return (
    <div className="flex h-screen min-w-0 flex-col text-sm">
      {host.where === 'unhosted' ? (
        <header className="flex min-h-9 shrink-0 items-center gap-2 border-b px-2">
          <span className="text-xs font-medium">Map</span>
          <HeaderMenus items={items} onPress={onPress} />
        </header>
      ) : null}
      <main className="flex min-h-0 flex-1 flex-col overflow-auto p-2">
        {cover ? (
          <Cover state={cover} name="Map" onRetry={() => setAgain((n) => n + 1)} />
        ) : (
          <SpacesMap key={`${host.projectPath}:${again}`} host={host} spaces={asks} showing={showing} onPlace={onPlace} acts={acts} />
        )}
      </main>
    </div>
  )
}

/** One line under a card or the editor: what came of a press. `state`: the card's state when it was said; a new state takes it away. */
type Note = { text: string; alert: boolean; state?: SpaceState }

/**
 * The Map of one space: its direct sub-spaces as a numbered path, first to last, each card with its status in words
 * and its buttons (Start, Stop, Open, and its sub-spaces). It follows the space the canvas stands in; going into a
 * card is the person's own press and moves only the Map, never the canvas. It reads when the host says the spaces
 * changed (`CONTENT_SPACES`), one read at a time: news while a read is out asks for one more read after it, never a
 * pile of them. It never scrolls or moves focus on its own: only after a press that took away the button pressed does
 * focus go to the Map itself.
 */
function SpacesMap({
  host,
  spaces,
  showing,
  onPlace,
  acts,
}: {
  host: Host
  spaces: Spaces
  showing: Showing
  onPlace?: ((place: Place) => void) | undefined
  acts?: MutableRefObject<Acts | null> | undefined
}) {
  const followed = host.space ? nodeKey(host.space) : ''
  const [at, setAt] = useState<string[]>(() => host.space ?? [])
  /* The canvas moved to another space: the Map follows it. A re-read with the same space changes nothing. */
  useEffect(() => setAt(followed ? followed.split('/') : []), [followed])
  const [map, setMap] = useState<MapRead | null>(null)
  const [readFail, setReadFail] = useState('')
  const [said, setSaid] = useState('')
  const [notes, setNotes] = useState<ReadonlyMap<string, Note>>(new Map())
  const [started, setStarted] = useState<ReadonlySet<string>>(new Set())
  const [finishedOpen, setFinishedOpen] = useState(false)
  const region = useRef<HTMLElement | null>(null)
  const atKey = at.join('/')

  /* One read at a time. What to read is taken when the read starts, so news or a move while one is out reads once more, with the latest. */
  const wanted = useRef({ spaces, at: atKey, stamp: host.spacesStamp })
  wanted.current = { spaces, at: atKey, stamp: host.spacesStamp }
  const reading = useRef<'idle' | 'busy' | 'again'>('idle')
  const [updating, setUpdating] = useState(false)
  const load = useCallback(async () => {
    if (reading.current !== 'idle') {
      reading.current = 'again'
      return
    }
    /* A slow answer is not an error: the Map it has stays, with a quiet "Updating…" once the read takes a moment. */
    const slow = setTimeout(() => setUpdating(true), UPDATING_AFTER_MS)
    do {
      reading.current = 'busy'
      const { spaces: asked, at: space, stamp } = wanted.current
      try {
        const read = await asked.read(space ? space.split('/') : [], stamp)
        setMap(read)
        setReadFail('')
      } catch (error) {
        setReadFail(readFailSaid(error))
      }
    } while (askedAgain(reading))
    reading.current = 'idle'
    clearTimeout(slow)
    setUpdating(false)
  }, [])

  /* Read on start, in another space, and whenever the host says the spaces may have changed. Never on a timer. */
  useEffect(() => void load(), [load, spaces, atKey, host.spacesStamp])

  const flow = useMemo(() => flowOf(map ?? { nodes: [], edges: [] }, at), [map, at])
  const names = useMemo(() => new Map(eachNode(map?.nodes ?? []).map((node) => [node.key, node.name])), [map])
  const shown = showing === 'not-done' ? flow.nodes.filter((node) => node.state !== 'done') : flow.nodes
  const roadmap = useMemo(() => roadmapOf(shown, flow.edges, flow.nodes), [shown, flow])
  const hereName = flow.here?.name ?? ROOT_NAME
  /* The host's bar already says where the canvas is. Only a Map gone INTO a card shows a space the bar does not. */
  const drilled = map !== null && flow.at.join('/') !== followed
  const above = drilled ? flow.crumbs.slice(0, -1) : []
  const aboveKey = above.map((crumb) => crumb.name).join('\u0000')

  const note = (key: string, said: Note | null) =>
    setNotes((was) => {
      const next = new Map(was)
      if (said) next.set(key, said)
      else next.delete(key)
      return next
    })
  const go = (path: readonly string[]) => {
    setAt([...path])
    setFinishedOpen(false)
    setSaid('')
    /* The button pressed is gone from the new Map: focus goes to the Map, never left on nothing. No scroll. */
    queueMicrotask(() => region.current?.focus({ preventScroll: true }))
  }
  const edit = async (call: LinkCall) => {
    try {
      const done = await spaces.link(call)
      setSaid(done.outcome === 'declined' ? declinedSaid(done.why) : '')
      if (done.outcome === 'changed') void load()
    } catch (error) {
      setSaid(failureSaid('change the link', error))
    }
  }
  const openHere = async () => {
    try {
      const why = await spaces.open(flow.at)
      setSaid(why ? `Could not open ${hereName}. ${why}` : '')
    } catch (error) {
      setSaid(failureSaid(`open ${hereName}`, error))
    }
  }
  /** A card's button: go there, or ask Kehikot to start or stop agent work there (its dialog asks the person). */
  const onAction = async (node: MapNode, action: CardAction) => {
    note(node.key, null)
    const doing = action === 'start' ? `start work in ${node.name}` : action === 'stop' ? `stop the work in ${node.name}` : `open ${node.name}`
    try {
      if (action === 'open') {
        const why = await spaces.open(node.path)
        if (why) note(node.key, { text: `Could not open ${node.name}. ${why}`, alert: true })
        return
      }
      const result = action === 'start' ? await spaces.start(node) : await spaces.stop(node)
      if (action === 'start' && (result.outcome === 'asked' || result.outcome === 'answered')) setStarted((was) => new Set(was).add(node.key))
      const words = callSaid(action, result)
      if (words) note(node.key, { ...words, state: node.state })
    } catch (error) {
      note(node.key, { text: failureSaid(doing, error), alert: true, state: node.state })
    }
  }
  /* Tell the header, and give it what its place items do. A name has no NUL, so the key says when the list changes. */
  const place = useMemo<Place>(() => (aboveKey ? aboveKey.split('\u0000') : null), [aboveKey])
  useEffect(() => {
    onPlace?.(place)
  }, [onPlace, place])
  useEffect(() => {
    if (!acts) return
    acts.current = { up: (depth) => { const crumb = flow.crumbs[depth]; if (crumb) go(crumb.path) }, open: () => void openHere() }
    return () => { acts.current = null }
  })
  const card = (node: MapNode, step?: PathStep) => {
    const kept = notes.get(node.key)
    return (
      <Card
        key={node.key}
        node={node}
        step={step}
        actions={actionsOf(node.state, started.has(node.key))}
        note={kept && (kept.state === undefined || kept.state === node.state) ? kept : null}
        onAction={(action) => void onAction(node, action)}
        onInto={() => go(node.path)}
      />
    )
  }
  /* No sub-space here is in order yet: the page offers the host's skill that orders them. */
  const noLinks = unlinked(flow)
  const empty = flow.nodes.length === 0 && flow.finished.length === 0

  return (
    <section ref={region} tabIndex={-1} aria-label={`The Map of ${hereName}`} data-map-at={flow.at.join('/')} className="flex min-w-0 flex-col gap-2 outline-none">
      {drilled ? (
        <h2 className="min-w-0 break-words text-sm font-medium" data-map-title>
          {hereName}
        </h2>
      ) : null}
      {readFail ? <Failure text={readFail} quiet={map !== null} onRetry={() => void load()} /> : null}
      {updating && map !== null && !readFail ? (
        <p className="text-muted-foreground text-xs" role="status" data-map-updating>
          Updating…
        </p>
      ) : null}
      {map === null ? (
        readFail ? null : (
          <p className="text-muted-foreground text-xs" role="status">
            Reading the spaces…
          </p>
        )
      ) : (
        <>
          {map.off ? (
            <p role="alert" className="text-destructive text-xs" data-map-links-off>
              {offSaid(map.off)}
            </p>
          ) : null}
          {said ? (
            <p role="alert" className="text-destructive text-xs" data-map-said>
              {said}
            </p>
          ) : null}
          {empty || noLinks ? (
            <div data-map-get-started>
              <GetStarted manifest={PAGE_SKILLS} agent={host.agent}>
                {empty ? EMPTY_LEDE(flow.at.length ? hereName : 'This project') : GET_STARTED_LEDE}
              </GetStarted>
            </div>
          ) : null}
          {flow.nodes.length && !shown.length ? (
            <p className="text-muted-foreground text-xs" data-map-empty>
              Every sub-space here is done.
            </p>
          ) : null}
          {roadmap.steps.length ? (
            <ol className="flex flex-col" aria-label="The order, first to last" data-map-path>
              {roadmap.steps.map((step, index) => (
                <li key={step.node.key} className="flex flex-col" data-map-step={step.number}>
                  {index > 0 ? <Joint follows={step.followsAbove} /> : null}
                  {card(step.node, step)}
                </li>
              ))}
            </ol>
          ) : null}
          {roadmap.loose.length ? (
            <div className="flex flex-col gap-1.5" data-map-loose>
              {roadmap.steps.length ? <h3 className="text-muted-foreground text-xs font-medium">{LOOSE_SAID}</h3> : null}
              <ul className="flex flex-col gap-1.5" aria-label={roadmap.steps.length ? LOOSE_SAID : 'Sub-spaces'}>
                {roadmap.loose.map((node) => (
                  <li key={node.key}>{card(node)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {flow.nodes.length > 1 ? <LinkEditor nodes={flow.nodes} edges={flow.edges} names={names} onEdit={(call) => void edit(call)} /> : null}
          <FinishedLine nodes={flow.finished} open={finishedOpen} onOpen={setFinishedOpen} />
        </>
      )}
    </section>
  )
}

/** Whether news came while a read was out: read once more. A function, so the loop sees what the news set. */
const askedAgain = (reading: { current: string }): boolean => reading.current === 'again'

/** How long a read may take, in ms, before the Map says it is updating. */
const UPDATING_AFTER_MS = 1500

/**
 * A read that failed: the one line, and the button that reads again. `quiet` when the Map read before is still shown
 * under it: then it is a note, not an alarm.
 */
function Failure({ text, quiet, onRetry }: { text: string; quiet: boolean; onRetry(): void }) {
  return (
    <div role={quiet ? 'status' : 'alert'} className={`${quiet ? 'text-muted-foreground' : 'text-destructive'} flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs`} data-map-read-failed>
      <span className="min-w-0 break-words">{text}</span>
      <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={onRetry}>
        Retry
      </Button>
    </div>
  )
}

/** Between two steps: an arrow where the lower waits for the one above it, a gap where it does not. Drawn, not said: the list's order and the card say it. */
function Joint({ follows }: { follows: boolean }) {
  return (
    <span aria-hidden className="text-muted-foreground flex h-5 items-center pl-2.5" data-map-joint={follows ? 'follows' : 'gap'}>
      {follows ? <ArrowDown className="size-3.5" /> : null}
    </span>
  )
}

/** The icon beside each state's word: decoration only, the word carries the meaning. */
const ICONS: Record<SpaceState, LucideIcon> = { you: CircleHelp, working: Activity, blocked: Clock, ready: Play, idle: Circle, done: Check }

const BADGE_VARIANT: Record<BadgeTone, 'default' | 'secondary' | 'outline'> = { strong: 'default', calm: 'secondary', quiet: 'outline' }

/** A card's status as a labelled badge: the word always, the icon beside it, the host's why in the tooltip. Never colour alone. */
function StateBadge({ node, after }: { node: MapNode; after: readonly MapNode[] }) {
  const badge = badgeOf(node, after)
  const Icon = ICONS[node.state]
  return (
    <Badge variant={BADGE_VARIANT[badge.tone]} title={badge.title} data-state-badge={node.state} className={`max-w-full shrink ${badge.tone === 'quiet' && node.state !== 'blocked' ? 'text-muted-foreground' : ''}`}>
      <Icon aria-hidden />
      <span className="truncate">{badge.label}</span>
    </Badge>
  )
}

/** Names, as a short list: "Design", "Design and API", "Design, API and UI". */
const namesSaid = (nodes: readonly MapNode[]): string => {
  const all = nodes.map((one) => one.name)
  return all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`
}

/**
 * One sub-space: its number on the path, its name and status; what is going on there, only when something is; what
 * it waits for when that is not simply the step above, and what it shares with; then its buttons — Start, Stop or
 * Open, and the one that goes into its own sub-spaces — and what came of the last press.
 */
function Card({
  node,
  step,
  actions,
  note,
  onAction,
  onInto,
}: {
  node: MapNode
  step?: PathStep | undefined
  actions: CardAction[]
  note: Note | null
  onAction(action: CardAction): void
  onInto(): void
}) {
  const after = step?.after ?? []
  const activity = activityOf(node, after)
  const under = subStatesSaid(node)
  return (
    <div aria-label={`${step ? `Step ${step.number}, ` : ''}${nodeSaid(node, after)}`} role="group" className="bg-background flex min-w-0 flex-col gap-1 rounded-md border px-2 py-1.5" data-map-node={node.key}>
      {/* The name takes its own width, so a badge that does not fit beside it goes to the next line rather than over it. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex min-w-0 grow basis-auto items-center gap-1.5">
          {step ? (
            <span aria-hidden className="text-muted-foreground flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] tabular-nums" data-map-number>
              {step.number}
            </span>
          ) : null}
          <span className="min-w-0 break-words text-xs font-medium" data-map-name>
            {node.name}
          </span>
        </span>
        <StateBadge node={node} after={after} />
      </div>
      {activity ? (
        <p className="text-muted-foreground line-clamp-2 text-[11px] leading-snug" data-map-activity={node.key}>
          {activity}
        </p>
      ) : null}
      {step && !step.followsAbove && step.after.length ? (
        <p className="text-muted-foreground text-[11px] leading-snug" data-map-after={node.key}>
          After {namesSaid(step.after)}
        </p>
      ) : null}
      {step?.shares.length ? (
        <p className="text-muted-foreground text-[11px] leading-snug" data-map-shares={node.key}>
          Shares with {namesSaid(step.shares)}
        </p>
      ) : null}
      {under ? (
        <p className="text-muted-foreground text-[11px] leading-snug" data-map-under={node.key}>
          Sub-spaces: {under}
        </p>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {actions.map((action, index) => (
          <Button
            key={action}
            size="sm"
            variant={index === 0 && primaryLoud(node.state) ? 'default' : 'outline'}
            className="h-7 px-2 text-xs"
            aria-label={actionSaid(action, node.name)}
            title={actionSaid(action, node.name)}
            data-map-action={action}
            onClick={() => onAction(action)}
          >
            {ACTION_LABEL[action]}
          </Button>
        ))}
        {node.children.length ? (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-label={`${subSpacesSaid(node)} of ${node.name}: show them here`} data-map-into={node.key} onClick={onInto}>
            {subSpacesSaid(node)}
            <ChevronRight aria-hidden className="size-3" />
          </Button>
        ) : null}
      </div>
      {note ? (
        <p role={note.alert ? 'alert' : 'status'} className={`text-[11px] leading-snug ${note.alert ? 'text-destructive' : 'text-muted-foreground'}`} data-map-note={node.key}>
          {note.text}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Editing the links, folded until pressed: what "waits for" and "shares with" mean, one line each; every link of this
 * Map in words with what the person can do to it — remove their own, keep or take back an agent's, let a step start
 * before the merge or wait for it — and a short line only where there is something to say (`linkNote`); and adding a
 * link with three pickers. The button says how many links an agent added for the person to keep or take back.
 */
function LinkEditor({ nodes, edges, names, onEdit }: { nodes: readonly MapNode[]; edges: readonly FlowEdge[]; names: ReadonlyMap<string, string>; onEdit(call: LinkCall): void }) {
  const [open, setOpen] = useState(false)
  const review = toReview(edges)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex min-w-0 flex-col gap-1.5" data-map-editor>
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 w-fit max-w-full px-2 text-xs">
          {open ? <ChevronDown aria-hidden className="size-3" /> : <ChevronRight aria-hidden className="size-3" />}
          <span className="truncate">{review ? `Edit links · ${review} to review` : 'Edit links'}</span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex min-w-0 flex-col gap-1.5" data-map-editor-body>
        <ul className="text-muted-foreground flex flex-col gap-0.5 text-[11px] leading-snug" data-map-means>
          <li>{LINK_MEANS.blocks}</li>
          <li>{LINK_MEANS.shares}</li>
        </ul>
        {edges.length ? (
          <ul aria-label="Links" className="flex flex-col gap-2.5" data-map-edges>
            {edges.map((edge) => (
              <LinkRow key={edge.key} edge={edge} names={names} onAct={(act) => onEdit(linkCall(edge, act))} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-xs">No links yet.</p>
        )}
        <AddLink nodes={nodes} onAdd={onEdit} />
      </CollapsibleContent>
    </Collapsible>
  )
}

function LinkRow({ edge, names, onAct }: { edge: FlowEdge; names: ReadonlyMap<string, string>; onAct(act: SpaceLinkAct): void }) {
  const words = edgeSaid(edge, names)
  const note = linkNote(edge, names)
  return (
    <li className="flex min-w-0 flex-col gap-0.5 text-xs" data-map-edge={edge.key} data-map-edge-kind={edge.kind}>
      <span className="min-w-0 break-words">{words}</span>
      {note ? <span className="text-muted-foreground min-w-0 break-words text-[11px]">{note}</span> : null}
      {actsOn(edge).length ? (
        <span className="flex flex-wrap gap-1">
          {actsOn(edge).map((act) => (
            <Button key={act} variant="outline" size="sm" className="h-6 px-1.5 text-[11px]" data-map-act={act} aria-label={`${ACT_LABEL[act]}: ${words}`} onClick={() => onAct(act)}>
              {ACT_LABEL[act]}
            </Button>
          ))}
        </span>
      ) : null}
    </li>
  )
}

/** The words of the kind picker: how "X … Y" reads. */
const KIND_SAID: Record<SpaceLinkKind, string> = { blocks: 'waits for', shares: 'shares with' }

/** A new link: "[step] waits for / shares with [other step]", and the person's press. */
function AddLink({ nodes, onAdd }: { nodes: readonly MapNode[]; onAdd(call: LinkCall): void }) {
  const [step, setStep] = useState(nodes[1]!.key)
  const [other, setOther] = useState(nodes[0]!.key)
  const [kind, setKind] = useState<SpaceLinkKind>('blocks')
  const a = nodes.find((one) => one.key === step) ?? nodes[1]!
  const b = nodes.find((one) => one.key === other) ?? nodes[0]!
  const call = editorCall(a, kind, b)
  const trigger = 'h-7 min-w-0 max-w-full px-2 text-xs'
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-1 text-xs"
      aria-label="Add a link"
      data-map-add
      onSubmit={(event) => {
        event.preventDefault()
        if (call) onAdd(call)
      }}
    >
      <Select value={a.key} onValueChange={setStep}>
        <SelectTrigger size="sm" aria-label="Step" className={trigger} data-map-pick="step">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {nodes.map((node) => (
            <SelectItem key={node.key} value={node.key}>
              {node.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={kind} onValueChange={(value) => setKind(value as SpaceLinkKind)}>
        <SelectTrigger size="sm" aria-label="Link" className={trigger} data-map-pick="kind">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(['blocks', 'shares'] as const).map((one) => (
            <SelectItem key={one} value={one}>
              {KIND_SAID[one]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={b.key} onValueChange={setOther}>
        <SelectTrigger size="sm" aria-label="Other step" className={trigger} data-map-pick="other">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {nodes.map((node) => (
            <SelectItem key={node.key} value={node.key}>
              {node.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="submit" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={!call}>
        {ACT_LABEL.add}
      </Button>
    </form>
  )
}

/** The one "Finished (n)" line: folded until pressed, then each finished space by name. Nothing when none is finished. */
function FinishedLine({ nodes, open, onOpen }: { nodes: readonly MapNode[]; open: boolean; onOpen(open: boolean): void }) {
  if (!nodes.length) return null
  return (
    <div data-map-finished>
      <Button variant="ghost" size="sm" aria-expanded={open} className="text-muted-foreground h-7 px-2 text-xs" onClick={() => onOpen(!open)}>
        {open ? <ChevronDown aria-hidden className="size-3" /> : <ChevronRight aria-hidden className="size-3" />}
        Finished ({nodes.length})
      </Button>
      {open ? (
        <ul className="text-muted-foreground mt-1 space-y-0.5 pl-4 text-xs">
          {nodes.map((node) => (
            <li key={node.key}>{node.name}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
