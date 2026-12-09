import { Activity, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, CircleHelp, Eye, LayoutGrid, Layers, Lock, Pause, Play, Share2, Workflow, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { SPACE_STATE_WORDS, STATE_ICONS, type HeaderItem, type ParentMark, type PressValue, type SpaceKehikko, type SpaceLinkAct, type SpaceLinkKind, type SpaceState } from 'kehikot-module-protocol'
import { Cover, coverFor, useServerStanding, useTileSize } from 'kehikot-module-protocol/client/react'

import { HeaderMenus } from '@/components/header-menus'
import { Button } from '@/components/ui/button'
import { headerItems, pressed, type Showing } from '@/header'
import {
  ACT_LABEL,
  BOX,
  LEGEND,
  NARROW,
  ROOT_NAME,
  STACKED_SAID,
  UNCONNECTED_LABEL,
  actsOn,
  addCall,
  childrenSaid,
  eachNode,
  edgeSaid,
  ghostSaid,
  kehikkoSaid,
  flowOf,
  flowOrder,
  layoutSpace,
  linkCall,
  nodeKey,
  nodeSaid,
  parentCall,
  parentSaid,
  unconnectedSaid,
  watchedSaid,
  whoseOf,
  type FlowEdge,
  type LinkCall,
  type MapNode,
  type MapRead,
} from '@/map'
import { saidError, spacesOf, type Spaces } from '@/wire/spaces'
import { useKehikot, type Host } from '@/wire/use-kehikot'

type Press = { item: string; value?: PressValue }

/**
 * The page. It owns every bit of its state: the view the header switch is on, the space whose Map is shown, and the
 * Map as last read. The host draws the header from what is declared here, and is told the whole list again whenever
 * it changes. Everything about the spaces is the host's, read and edited through `spaces.*` (`wire/spaces.ts`).
 */
export function App() {
  const [showing, setShowing] = useState<Showing>('all')
  /* One handler for a press from the host's menus and from this page's own copy of them. A sentence is "not taken, and why". */
  const press = useCallback(({ item, value }: Press) => {
    const view = pressed(item, value)
    if (view !== 'all' && view !== 'not-done') return view
    setShowing(view)
  }, [])
  const host = useKehikot({ onPress: press })
  const items = useMemo(() => headerItems(showing), [showing])
  const { header } = host
  useEffect(() => header(items), [header, items])
  return <Screen host={host} items={items} showing={showing} onPress={press} />
}

/** Everything drawn, from a plain `Host`, so a test draws it with a made-up context and a fake `Spaces`. */
export function Screen({
  host,
  spaces,
  items = headerItems('all'),
  showing = 'all',
  onPress = () => {},
  width,
}: {
  host: Host
  spaces?: Spaces
  items?: HeaderItem[]
  showing?: Showing
  onPress?: (press: Press) => void
  /** The page's width; measured when not given. */
  width?: number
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
          <SpacesMap key={`${host.projectPath}:${again}`} host={host} spaces={asks} showing={showing} width={width} />
        )}
      </main>
    </div>
  )
}

/** The Lucide icon of each state's name (`STATE_ICONS`). */
const ICONS: Record<string, LucideIcon> = { 'circle-help': CircleHelp, check: Check, activity: Activity, lock: Lock, play: Play, pause: Pause }

/** The colour that goes WITH a state's icon and word, never instead of them. */
const TONE: Record<SpaceState, string> = {
  you: 'text-amber-600 dark:text-amber-400',
  working: 'text-blue-600 dark:text-blue-400',
  blocked: 'text-red-600 dark:text-red-400',
  ready: 'text-primary',
  idle: 'text-muted-foreground',
  done: 'text-green-700 dark:text-green-400',
}

/**
 * The Map of one space: its direct sub-spaces as a flow. It follows the space the canvas stands in; going into a node
 * or up the breadcrumb is the person's own press and moves only the Map, never the canvas, and opening a space on the
 * canvas is its own button. It re-reads when the host says the spaces changed, and never scrolls or moves focus on
 * its own: only after the person's press that took away the button they pressed does focus go to the Map itself.
 */
function SpacesMap({ host, spaces, showing, width: given }: { host: Host; spaces: Spaces; showing: Showing; width?: number | undefined }) {
  const measured = useTileSize()
  const width = given ?? measured.width
  const followed = host.space ? nodeKey(host.space) : ''
  const [at, setAt] = useState<string[]>(() => host.space ?? [])
  /* The canvas moved to another space: the Map follows it. A re-read with the same space changes nothing. */
  useEffect(() => setAt(followed ? followed.split('/') : []), [followed])
  const [map, setMap] = useState<MapRead | null>(null)
  const [said, setSaid] = useState('')
  const [finishedOpen, setFinishedOpen] = useState(false)
  const region = useRef<HTMLElement | null>(null)
  const asked = useRef(0)
  const top = at[0] ?? null

  const load = useCallback(async () => {
    const mine = ++asked.current
    try {
      const read = await spaces.read(top)
      if (mine === asked.current) setMap(read)
    } catch (error) {
      if (mine === asked.current) setSaid(saidError(error))
    }
  }, [spaces, top])

  /* Read on start, on another top-level space, and whenever the host says the spaces may have changed. */
  useEffect(() => void load(), [load, host.spacesStamp])

  const flow = useMemo(() => flowOf(map ?? { nodes: [], edges: [] }, at), [map, at])
  const names = useMemo(() => new Map(eachNode(map?.nodes ?? []).map((node) => [node.key, node.name])), [map])
  const shown = showing === 'not-done' ? flow.nodes.filter((node) => node.state !== 'done') : flow.nodes
  const hereName = flow.here?.name ?? ROOT_NAME
  const hereMark = flow.here ? flow.here.parent : (map?.root ?? null)
  const hereKehikko = flow.here ? flow.here.kehikko : (map?.rootKehikko ?? null)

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
      setSaid(done.outcome === 'declined' ? done.why : '')
      if (done.outcome === 'changed') void load()
    } catch (error) {
      setSaid(saidError(error))
    }
  }
  const switchParent = async (path: readonly string[], mark: ParentMark) => {
    const call = parentCall(path, mark)
    try {
      const done = await spaces.parent(call.space, call.runs)
      setSaid(done.outcome === 'declined' ? done.why : '')
      if (done.outcome === 'changed') void load()
    } catch (error) {
      setSaid(saidError(error))
    }
  }
  const open = async (path: readonly string[]) => {
    try {
      setSaid((await spaces.open(path)) ?? '')
    } catch (error) {
      setSaid(saidError(error))
    }
  }
  /* The sub-spaces linked to no sibling, each with where it would fit in the chain (`flow.chain`): a suggestion, never forced. */
  const alone = new Map((flow.chain?.unconnected ?? []).map((one) => [nodeKey(one.space), unconnectedSaid(one, names)]))
  const handlers: NodeHandlers = { alone, onInto: (node) => go(node.path), onOpen: (node) => void open(node.path), onSwitch: (node, mark) => void switchParent(node.path, mark) }

  return (
    <section ref={region} tabIndex={-1} aria-label={`The Map of ${hereName}`} data-map-at={flow.at.join('/')} className="flex min-w-0 flex-col gap-2 outline-none">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Crumbs crumbs={flow.crumbs} onGo={go} />
        <h2 className="min-w-0 truncate text-sm font-medium" data-map-title>
          {hereName}
        </h2>
        {hereKehikko ? <KehikkoMark kehikko={hereKehikko} /> : null}
        {hereMark ? <ParentSwitch mark={hereMark} name={hereName} onSwitch={() => void switchParent(flow.at, hereMark)} /> : null}
        {flow.at.length ? (
          <Button variant="ghost" size="sm" className="h-6 px-1.5 text-xs" data-map-open={flow.at.join('/')} onClick={() => void open(flow.at)}>
            <ArrowUpRight aria-hidden className="size-3" /> Open on the kehikko
          </Button>
        ) : null}
      </div>
      {map === null ? (
        <p className="text-muted-foreground text-xs" role="status">
          {said || 'Reading the spaces…'}
        </p>
      ) : (
        <>
          {map.off ? (
            <p role="alert" className="text-destructive text-xs" data-map-links-off>
              {map.off}
            </p>
          ) : null}
          {said ? (
            <p role="alert" className="text-destructive text-xs" data-map-said>
              {said}
            </p>
          ) : null}
          {shown.length === 0 ? (
            <p className="text-muted-foreground text-xs" data-map-empty>
              {flow.nodes.length ? 'Every sub-space here is done.' : flow.at.length ? `${hereName} has no sub-spaces yet.` : 'No spaces yet.'}
            </p>
          ) : width < NARROW ? (
            <FlowList nodes={shown} edges={flow.edges} {...handlers} />
          ) : (
            <div className="overflow-x-auto">
              <Drawn nodes={shown} edges={flow.edges} {...handlers} />
            </div>
          )}
          <Links edges={flow.edges} names={names} onAct={(edge, act) => void edit(linkCall(edge, act))} />
          {spacesOnly(flow.nodes).length > 1 ? <AddLink nodes={spacesOnly(flow.nodes)} onAdd={(call) => void edit(call)} /> : null}
          <FinishedLine nodes={flow.finished} open={finishedOpen} onOpen={setFinishedOpen} />
          <p className="text-muted-foreground text-[11px]" data-map-legend>
            {LEGEND}
          </p>
        </>
      )}
    </section>
  )
}

/** The spaces above the one shown, from Root: each goes back up to it. Nothing at Root. */
function Crumbs({ crumbs, onGo }: { crumbs: readonly { path: string[]; name: string }[]; onGo(path: readonly string[]): void }) {
  if (crumbs.length < 2) return null
  return (
    <nav aria-label="The spaces above this Map" data-map-crumbs className="flex min-w-0 shrink items-center gap-0.5 text-xs">
      {crumbs.slice(0, -1).map((crumb, index) => (
        <span key={crumb.path.join('/') || '(root)'} className="flex min-w-0 shrink items-center gap-0.5">
          {index > 0 ? <span aria-hidden className="text-muted-foreground shrink-0">›</span> : null}
          <button type="button" className="text-muted-foreground hover:text-foreground min-w-0 truncate" aria-label={`Back up to the Map of ${crumb.name}`} data-map-crumb={crumb.path.join('/')} onClick={() => onGo(crumb.path)}>
            {crumb.name}
          </button>
        </span>
      ))}
      <span aria-hidden className="text-muted-foreground shrink-0">›</span>
    </nav>
  )
}

/** One state as a badge: the icon, its word the tooltip and the spoken name. Never colour alone. */
function StateBadge({ state }: { state: SpaceState }) {
  const Icon = ICONS[STATE_ICONS[state]] ?? Pause
  const word = SPACE_STATE_WORDS[state]
  return (
    <span role="img" aria-label={word} title={word} data-state-badge={state} className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-current ${TONE[state]}`}>
      <Icon aria-hidden className="size-2.5" />
    </span>
  )
}

/** The spaces among a Map's nodes: a ghost (a step not started) is no space to link. */
const spacesOnly = (nodes: readonly MapNode[]): MapNode[] => nodes.filter((node) => !node.ghost)

/** The one kehikko a space uses, by name: its own, or the one above it (said in the tooltip). Text, never a link. */
function KehikkoMark({ kehikko }: { kehikko: SpaceKehikko }) {
  const words = kehikkoSaid(kehikko)
  return (
    <span title={words} aria-label={words} role="img" data-map-kehikko={kehikko.own ? 'own' : 'above'} className="text-muted-foreground inline-flex min-w-0 shrink items-center gap-0.5 text-[10px]">
      <LayoutGrid aria-hidden className="size-3 shrink-0" />
      <span className={`truncate ${kehikko.own ? '' : 'italic'}`}>{kehikko.name || kehikko.key}</span>
    </span>
  )
}

/** A parent space's eye: its parent's conversation watches it. */
function WatchedEye({ n }: { n: number }) {
  if (!n) return null
  const words = watchedSaid(n)
  return (
    <span role="img" aria-label={words} title={words} data-map-watched={n} className="text-muted-foreground inline-flex shrink-0">
      <Eye aria-hidden className="size-3" />
    </span>
  )
}

/** A parent space's switch: whether its conversation runs its sub-spaces; pressed, the person switches it. */
function ParentSwitch({ mark, name, onSwitch, quiet = false }: { mark: ParentMark; name: string; onSwitch(): void; quiet?: boolean }) {
  const words = parentSaid(mark, name)
  return (
    <button
      type="button"
      title={words.title}
      aria-label={`${words.label}. ${words.title}`}
      aria-pressed={mark === 'on'}
      data-map-parent={mark}
      className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center gap-0.5 rounded px-0.5 text-[10px]"
      onClick={(event) => {
        event.stopPropagation()
        onSwitch()
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <Workflow aria-hidden className={`size-3 ${mark === 'on' ? '' : 'opacity-50'}`} />
      {quiet ? null : <span>{words.label}</span>}
    </button>
  )
}

interface NodeHandlers {
  /** What a sub-space linked to no sibling says, by its key (`unconnectedSaid`). */
  alone: ReadonlyMap<string, string>
  onInto(node: MapNode): void
  onOpen(node: MapNode): void
  onSwitch(node: MapNode, mark: ParentMark): void
}

/**
 * A node's own face: its name, marks and state; its why; its kehikko and sub-spaces with Open on the kehikko and the
 * arrow into it. A ghost — a step of a plan with no space yet — says so, and has nothing to go into or open.
 */
/** A sub-space linked to no sibling: one word, the suggestion as its tooltip and spoken name. Text, never a link. */
function Unlinked({ node, said }: { node: MapNode; said: string | undefined }) {
  if (!said) return null
  return (
    <span title={said} aria-label={said} className="shrink-0 rounded border border-dashed px-1 text-[10px] text-amber-700 dark:text-amber-400" data-map-unconnected={node.key}>
      {UNCONNECTED_LABEL}
    </span>
  )
}

function NodeFace({ node, alone, onInto, onOpen, onSwitch }: { node: MapNode } & NodeHandlers) {
  if (node.ghost) {
    return (
      <>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs font-medium italic" data-map-name>
            {node.name}
          </span>
          <Unlinked node={node} said={alone.get(node.key)} />
          <StateBadge state={node.state} />
        </div>
        {node.why ? <p className="text-muted-foreground line-clamp-2 text-[11px] leading-snug">{node.why}</p> : null}
        <p className="text-muted-foreground mt-auto truncate border-t border-dashed pt-1 text-[10px]" data-map-ghost={node.key}>
          {ghostSaid(node.ghost)}
        </p>
      </>
    )
  }
  return (
    <>
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-xs font-medium" data-map-name>
          {node.name}
        </span>
        {node.parent ? <ParentSwitch mark={node.parent} name={node.name} onSwitch={() => onSwitch(node, node.parent!)} quiet /> : null}
        <WatchedEye n={node.watched} />
        <Unlinked node={node} said={alone.get(node.key)} />
        <StateBadge state={node.state} />
      </div>
      {node.why ? <p className="text-muted-foreground line-clamp-2 text-[11px] leading-snug">{node.why}</p> : null}
      <div className="mt-auto flex items-center gap-1 border-t border-dashed pt-1">
        {node.kehikko ? <KehikkoMark kehikko={node.kehikko} /> : null}
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-[10px]" data-map-under={node.key}>
          {childrenSaid(node)}
        </span>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center rounded px-0.5"
          aria-label={`Open ${node.name} on the kehikko`}
          title={`Open ${node.name} on the kehikko`}
          data-map-open={node.key}
          onClick={(event) => {
            event.stopPropagation()
            onOpen(node)
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <ArrowUpRight aria-hidden className="size-3" />
        </button>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground inline-flex shrink-0 items-center rounded px-0.5"
          aria-label={`Into ${node.name}: the Map of its sub-spaces`}
          title={`Into ${node.name}: the Map of its sub-spaces`}
          data-map-into={node.key}
          onClick={(event) => {
            event.stopPropagation()
            onInto(node)
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <ArrowRight aria-hidden className="size-3" />
        </button>
      </div>
    </>
  )
}

/** Enter on a node (not on a button inside it) goes into it, as its arrow does. */
const enterGoesInto = (node: MapNode, onInto: (node: MapNode) => void) => (event: React.KeyboardEvent) => {
  if (event.target !== event.currentTarget || event.key !== 'Enter' || node.ghost) return
  event.preventDefault()
  onInto(node)
}

/**
 * One space’s Map drawn: its sub-spaces as boxes in columns by their chain (`layoutSpace`), and every line between
 * two of them in an SVG layer under the boxes that never catches a press — blocks a solid arrow, shares dashed with a
 * dot at both ends, a line carried from below dotted and fainter — each with its label on the line. The same lines,
 * with what can be done to each, are listed in words under the drawing (`Links`).
 */
function Drawn({ nodes, edges, ...handlers }: { nodes: readonly MapNode[]; edges: readonly FlowEdge[] } & NodeHandlers) {
  const layout = useMemo(() => layoutSpace(nodes, edges), [nodes, edges])
  return (
    <div className="relative" style={{ width: layout.width, height: layout.height }} data-map-drawn>
      <svg aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-visible" width={layout.width} height={layout.height} data-map-lines>
        <defs>
          <marker id="map-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0L10 5L0 10z" className="fill-red-600 dark:fill-red-400" />
          </marker>
          <marker id="map-dot" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6">
            <circle cx="5" cy="5" r="4" className="fill-muted-foreground" />
          </marker>
        </defs>
        {layout.lines.map(({ edge, d }) =>
          edge.kind === 'blocks' ? (
            <path key={edge.key} d={d} fill="none" strokeWidth={2} strokeDasharray={edge.carried ? '1 4' : undefined} strokeLinecap={edge.carried ? 'round' : undefined} opacity={edge.carried ? 0.6 : 1} markerEnd="url(#map-arrow)" className="stroke-red-600 dark:stroke-red-400" data-map-line={edge.key} data-map-line-kind="blocks" data-map-line-carried={edge.carried ? edge.carried.length : undefined} />
          ) : (
            <path key={edge.key} d={d} fill="none" strokeWidth={1.4} strokeDasharray={edge.carried ? '1 4' : '5 5'} strokeLinecap={edge.carried ? 'round' : undefined} opacity={edge.carried ? 0.6 : 1} markerStart="url(#map-dot)" markerEnd="url(#map-dot)" className="stroke-muted-foreground" data-map-line={edge.key} data-map-line-kind="shares" data-map-line-carried={edge.carried ? edge.carried.length : undefined} />
          ),
        )}
      </svg>
      {nodes.map((node) => {
        const at = layout.boxes.get(node.key)!
        return (
          <div
            key={node.key}
            role="group"
            aria-label={nodeSaid(node)}
            tabIndex={0}
            style={{ left: at.x, top: at.y, width: BOX.width, height: BOX.height }}
            className={`bg-background focus-visible:ring-primary absolute z-10 flex flex-col gap-1 overflow-hidden rounded-md border px-2 py-1.5 outline-none focus-visible:ring-2 ${node.ghost ? 'border-dashed' : ''}`}
            data-map-node={node.key}
            onDoubleClick={() => (node.ghost ? undefined : handlers.onInto(node))}
            onKeyDown={enterGoesInto(node, handlers.onInto)}
          >
            <NodeFace node={node} {...handlers} />
          </div>
        )
      })}
      {layout.lines.map(({ edge, mid }) => (
        <span key={edge.key} aria-hidden className="pointer-events-none absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5" style={{ left: mid.x, top: mid.y }} data-map-label={edge.key}>
          {edge.stacked ? (
            <span title={STACKED_SAID} className="bg-background text-muted-foreground inline-flex rounded border p-0.5">
              <Layers className="size-2.5" />
            </span>
          ) : null}
          <span className="bg-background text-muted-foreground rounded px-1 font-mono text-[10px]">{edge.carried ? `${edge.kind} · from below` : edge.by ? `${edge.kind} · agent` : edge.kind}</span>
        </span>
      ))}
    </div>
  )
}

/** The Map in a narrow container: the same sub-spaces in flow order, one under the other, indented by column. */
function FlowList({ nodes, edges, ...handlers }: { nodes: readonly MapNode[]; edges: readonly FlowEdge[] } & NodeHandlers) {
  const order = useMemo(() => flowOrder(nodes, edges), [nodes, edges])
  return (
    <ol className="flex flex-col gap-1.5" aria-label="Sub-spaces, in the order the flow runs" data-map-list>
      {order.map(({ node, column }) => (
        <li
          key={node.key}
          aria-label={nodeSaid(node)}
          tabIndex={0}
          style={{ marginLeft: Math.min(column, 4) * 8 }}
          className={`bg-background focus-visible:ring-primary flex min-w-0 flex-col gap-1 rounded-md border px-2 py-1.5 outline-none focus-visible:ring-2 ${node.ghost ? 'border-dashed' : ''}`}
          data-map-node={node.key}
          data-map-column={column}
          onDoubleClick={() => (node.ghost ? undefined : handlers.onInto(node))}
          onKeyDown={enterGoesInto(node, handlers.onInto)}
        >
          <NodeFace node={node} {...handlers} />
        </li>
      ))}
    </ol>
  )
}

/**
 * The lines of this Map in words — who waits for whom, who shares with whom, and whose each is — with what the person
 * can do to each: stack or unstack a blocks link, remove their own, keep or take back an agent's. A line carried from
 * below says the links it stands for; each is changed on the Map where it is drawn as it is.
 */
function Links({ edges, names, onAct }: { edges: readonly FlowEdge[]; names: ReadonlyMap<string, string>; onAct(edge: FlowEdge, act: SpaceLinkAct): void }) {
  if (!edges.length) return null
  return (
    <section aria-label="Links on this Map" className="flex flex-col gap-1" data-map-edges>
      <h3 className="text-muted-foreground text-[11px] font-medium">Links</h3>
      <ul className="flex flex-col gap-1">
        {edges.map((edge) => (
          <li key={edge.key} className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs" data-map-edge={edge.key} data-map-edge-kind={edge.kind}>
            {edge.kind === 'blocks' ? <Lock aria-hidden className="size-3 shrink-0 text-red-600 dark:text-red-400" /> : <Share2 aria-hidden className="text-muted-foreground size-3 shrink-0" />}
            <span className="min-w-0 break-words">{edgeSaid(edge, names)}</span>
            <span className="text-muted-foreground min-w-0 break-words">
              · {edge.carried ? `carried from below: ${edge.carried.map((one) => `${edgeSaid(one, names)} (${whoseOf(one)})`).join('; ')}` : whoseOf(edge)}
            </span>
            {edge.stacked ? <span className="text-muted-foreground">· {STACKED_SAID}</span> : null}
            {actsOn(edge).map((act) => (
              <Button key={act} variant={act === 'take-back' || act === 'remove' ? 'outline' : 'ghost'} size="sm" className="h-5 px-1.5 text-[11px]" data-map-act={act} aria-label={`${ACT_LABEL[act]}: ${edgeSaid(edge, names)}`} onClick={() => onAct(edge, act)}>
                {ACT_LABEL[act]}
              </Button>
            ))}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A new link between two of the sub-spaces shown: from, kind, to, and the person's press. */
function AddLink({ nodes, onAdd }: { nodes: readonly MapNode[]; onAdd(call: LinkCall): void }) {
  const [from, setFrom] = useState(nodes[0]!.key)
  const [to, setTo] = useState(nodes[1]!.key)
  const [kind, setKind] = useState<SpaceLinkKind>('blocks')
  const a = nodes.find((one) => one.key === from) ?? nodes[0]!
  const b = nodes.find((one) => one.key === to) ?? nodes[1]!
  const call = addCall(a, b, kind)
  const pick = 'border-input bg-background h-6 min-w-0 max-w-40 rounded border px-1 text-xs'
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-1 text-xs"
      aria-label="Link two sub-spaces"
      data-map-add
      onSubmit={(event) => {
        event.preventDefault()
        if (call) onAdd(call)
      }}
    >
      <select aria-label="From" className={pick} value={a.key} onChange={(event) => setFrom(event.target.value)}>
        {nodes.map((node) => (
          <option key={node.key} value={node.key}>
            {node.name}
          </option>
        ))}
      </select>
      <select aria-label="Kind" className={pick} value={kind} onChange={(event) => setKind(event.target.value as SpaceLinkKind)}>
        <option value="blocks">blocks</option>
        <option value="shares">shares with</option>
      </select>
      <select aria-label="To" className={pick} value={b.key} onChange={(event) => setTo(event.target.value)}>
        {nodes.map((node) => (
          <option key={node.key} value={node.key}>
            {node.name}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline" size="sm" className="h-6 px-2 text-xs" disabled={!call}>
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
      <button type="button" aria-expanded={open} className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs" onClick={() => onOpen(!open)}>
        {open ? <ChevronDown aria-hidden className="size-3" /> : <ChevronRight aria-hidden className="size-3" />} Finished ({nodes.length})
      </button>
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
