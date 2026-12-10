import { ChevronDown, ChevronRight, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'

import type { HeaderItem, PressValue, SpaceState, TrackerRow } from 'kehikot-module-protocol'
import { Cover, coverFor, useServerStanding } from 'kehikot-module-protocol/client/react'
import { Button } from 'kehikot-module-protocol/client/ui'

import { FLOW_STROKE, FlowCanvas, dashOf } from '@/canvas'
import { HeaderMenus } from '@/components/header-menus'
import { headerItems, placePressed, pressed, type Place, type Showing, type View } from '@/header'
import { columnsFit, directionFor, type Direction } from '@/layout'
import { ListView } from '@/list-view'
import { MARK_ICON } from '@/parts'
import {
  FLOW_SAID,
  KIND_SAID,
  ROOT_NAME,
  TAG_SAID,
  callSaid,
  declinedSaid,
  drawnEdges,
  eachNode,
  failureSaid,
  flowOf,
  legendOf,
  nextStepSaid,
  nodeKey,
  offSaid,
  readFailSaid,
  unlinked,
  type CardAction,
  type LegendEntry,
  type LinkCall,
  type MapNode,
  type MapRead,
} from '@/map'
import { Acts, type MapActs } from '@/parts'
import { columnsOf, type SectionCall } from '@/sections'
import { spacesOf, type Spaces } from '@/wire/spaces'
import { useKehikot, type Host } from '@/wire/use-kehikot'

type Press = { item: string; value?: PressValue }

/** What the page does for the two place items of its header (`placePressed`): set by the Map shown, called by a press. */
type PlaceActs = { up(depth: number): void; open(): void }

/**
 * The page. It owns every bit of its state: the view and filter the header switches are on, the space whose Map is
 * shown, and the Map as last read. The host draws the header from what is declared here, and is told the whole list
 * again whenever it changes. Everything about the spaces is the host's, read and edited through `spaces.*`
 * (`wire/spaces.ts`).
 */
export function App() {
  const [showing, setShowing] = useState<Showing>('all')
  /* The view the person picked, or null: the Map picks (the list when a space's columns do not fit); `drawn` is the one shown. */
  const [view, setView] = useState<View | null>(null)
  const [drawn, setDrawn] = useState<View>('canvas')
  /* The spaces above the Map's, only while it shows one the canvas is not in; the Map reports it, a press acts on it. */
  const [place, setPlace] = useState<Place>(null)
  const acts = useRef<PlaceActs | null>(null)
  /* One handler for a press from the host's menus and from this page's own copy of them. A sentence is "not taken, and why". */
  const press = useCallback(
    ({ item, value }: Press) => {
      if (item === 'up' || item === 'open') {
        const asked = placePressed(item, value, place)
        if (typeof asked === 'string') return asked
        if ('open' in asked) acts.current?.open()
        else acts.current?.up(asked.up)
        return
      }
      const asked = pressed(item, value)
      if (typeof asked === 'string') return asked
      if ('show' in asked) setShowing(asked.show)
      else setView(asked.view)
    },
    [place],
  )
  const host = useKehikot({ onPress: press })
  const items = useMemo(() => headerItems(showing, place, drawn), [showing, place, drawn])
  const { header } = host
  useEffect(() => header(items), [header, items])
  return <Screen host={host} items={items} showing={showing} view={view} onView={setDrawn} onPress={press} onPlace={setPlace} acts={acts} />
}

/** Everything drawn, from a plain `Host`, so a test draws it with a made-up context and a fake `Spaces`. */
export function Screen({
  host,
  spaces,
  items = headerItems('all'),
  showing = 'all',
  view = null,
  onView,
  onPress = () => {},
  onPlace,
  acts,
}: {
  host: Host
  spaces?: Spaces
  items?: HeaderItem[]
  showing?: Showing
  /** The view the person picked; null lets the Map pick: the list where a space's columns would not fit, else the canvas. */
  view?: View | null
  /** Told the view shown whenever it changes, for the header's switch to say it. */
  onView?: (view: View) => void
  onPress?: (press: Press) => void
  /** Told the spaces above the Map's whenever it shows a space the canvas is not in (null when it does not). */
  onPlace?: (place: Place) => void
  /** Where the Map puts what the header's place items do. */
  acts?: MutableRefObject<PlaceActs | null>
}) {
  const server = useServerStanding()
  const [again, setAgain] = useState(0)
  const cover = coverFor({ ...host, server }, { project: true })
  const { request } = host
  const asks = useMemo(() => spaces ?? spacesOf(request), [spaces, request])
  /* Columns too wide for the container at a readable zoom (the Map says so): the list, grouped by section, unless the person picked. */
  const [narrow, setNarrow] = useState(false)
  const shown: View = view ?? (narrow ? 'list' : 'canvas')
  useEffect(() => {
    onView?.(shown)
  }, [onView, shown])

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
          <SpacesMap key={`${host.projectPath}:${again}`} host={host} spaces={asks} showing={showing} view={shown} onNarrow={setNarrow} onPlace={onPlace} acts={acts} />
        )}
      </main>
    </div>
  )
}

/** The one line under the bar: what came of a press. `key` and `state`: the node it was said of, and its state then; a new state takes it away. */
type Note = { text: string; alert: boolean; key?: string; state?: SpaceState }

/**
 * The Map of one space: its direct sub-spaces as a flow canvas (`FlowCanvas`) or an ordered list (`ListView`), each
 * with its status in words and its buttons, and every line between them. It follows the space the canvas stands in;
 * going into a node is the person's own press and moves only the Map, never the canvas. It reads when the host says
 * the spaces changed (`CONTENT_SPACES`), one read at a time: news while a read is out asks for one more read after
 * it, never a pile of them. It never scrolls or moves focus on its own: only after going into a node, whose button is
 * gone, does focus go to the Map itself.
 */
function SpacesMap({
  host,
  spaces,
  showing,
  view,
  onNarrow,
  onPlace,
  acts,
}: {
  host: Host
  spaces: Spaces
  showing: Showing
  view: View
  /** Told whether the space shown has columns that do not fit its width at a readable zoom (`columnsFit`). */
  onNarrow?: (narrow: boolean) => void
  onPlace?: ((place: Place) => void) | undefined
  acts?: MutableRefObject<PlaceActs | null> | undefined
}) {
  const followed = host.space ? nodeKey(host.space) : ''
  const [at, setAt] = useState<string[]>(() => host.space ?? [])
  /* The canvas moved to another space: the Map follows it. A re-read with the same space changes nothing. */
  useEffect(() => setAt(followed ? followed.split('/') : []), [followed])
  const [map, setMap] = useState<MapRead | null>(null)
  const [readFail, setReadFail] = useState('')
  const [note, setNote] = useState<Note | null>(null)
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
  const shown = useMemo(() => (showing === 'not-done' ? flow.nodes.filter((node) => node.state !== 'done') : flow.nodes), [showing, flow])
  const lines = useMemo(() => drawnEdges(shown, flow.edges), [shown, flow])

  /*
   * The Map's width, measured as it changes (0 before it is laid out, which decides nothing), and whether this space's
   * columns fit it at a zoom where a node can be read. When they do not, the page shows the list unless the person picked.
   */
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const at = region.current
    if (!at) return
    setWidth(at.clientWidth)
    if (typeof ResizeObserver !== 'function') return
    const watch = new ResizeObserver(() => setWidth(at.clientWidth))
    watch.observe(at)
    return () => watch.disconnect()
  }, [])
  const narrow = useMemo(() => {
    const columns = columnsOf(shown, flow.sections)
    return width > 0 && columns !== null && !columnsFit(columns, lines, width)
  }, [shown, lines, flow.sections, width])
  useEffect(() => {
    onNarrow?.(narrow)
  }, [onNarrow, narrow])

  /*
   * What each node shown holds of the trackers: asked for the nodes shown, again when the host's reading moves
   * (`trackerAt`), never on a timer. An answer for nodes no longer shown is dropped.
   */
  const [held, setHeld] = useState<ReadonlyMap<string, readonly TrackerRow[]>>(NONE_HELD)
  const shownKeys = shown.map((node) => node.key).join('\n')
  useEffect(() => {
    if (!shownKeys) return setHeld(NONE_HELD)
    let live = true
    spaces
      .held(shownKeys.split('\n').map((key) => key.split('/')))
      .then((read) => live && setHeld(read))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [spaces, shownKeys, host.trackerAt])
  const hereName = flow.here?.name ?? ROOT_NAME
  /* The host's bar already says where the canvas is. Only a Map gone INTO a node shows a space the bar does not. */
  const drilled = map !== null && flow.at.join('/') !== followed
  const above = drilled ? flow.crumbs.slice(0, -1) : []
  const aboveKey = above.map((crumb) => crumb.name).join('\u0000')

  /* Left to right in a wide container, top down in a narrow one: chosen once for each space shown, never again on a resize, so the view does not move under the person. */
  const box = useRef<HTMLDivElement | null>(null)
  const [direction, setDirection] = useState<{ at: string; is: Direction }>({ at: '', is: 'TB' })
  useLayoutEffect(() => {
    if (direction.at !== flow.at.join('/') && box.current) setDirection({ at: flow.at.join('/'), is: directionFor(box.current.clientWidth) })
  })

  const go = (path: readonly string[]) => {
    setAt([...path])
    setFinishedOpen(false)
    setNote(null)
    /* The node pressed is gone from the new Map: focus goes to the Map, never left on nothing. No scroll. */
    queueMicrotask(() => region.current?.focus({ preventScroll: true }))
  }
  const edit = async (call: LinkCall) => {
    try {
      const done = await spaces.link(call)
      setNote(done.outcome === 'declined' ? { text: declinedSaid(done.why), alert: true } : null)
      if (done.outcome === 'changed') void load()
    } catch (error) {
      setNote({ text: failureSaid('change the link', error), alert: true })
    }
  }
  const editSections = async (call: SectionCall) => {
    try {
      const done = await spaces.sections(call)
      setNote(done.outcome === 'declined' ? { text: declinedSaid(done.why), alert: true } : null)
      if (done.outcome === 'changed') void load()
    } catch (error) {
      setNote({ text: failureSaid('change the sections', error), alert: true })
    }
  }
  const openHere = async () => {
    try {
      const why = await spaces.open(flow.at)
      setNote(why ? { text: `Could not open ${hereName}. ${why}`, alert: true } : null)
    } catch (error) {
      setNote({ text: failureSaid(`open ${hereName}`, error), alert: true })
    }
  }
  /** A node's button: go there, or ask Kehikot to start or stop agent work there (its dialog asks the person). */
  const onAction = async (node: MapNode, action: CardAction) => {
    setNote(null)
    const doing = action === 'start' ? `start work in ${node.name}` : action === 'stop' ? `stop the work in ${node.name}` : `open ${node.name}`
    try {
      if (action === 'open') {
        const why = await spaces.open(node.path)
        if (why) setNote({ text: `Could not open ${node.name}. ${why}`, alert: true, key: node.key })
        return
      }
      const result = action === 'start' ? await spaces.start(node) : await spaces.stop(node)
      if (action === 'start' && (result.outcome === 'asked' || result.outcome === 'answered')) setStarted((was) => new Set(was).add(node.key))
      const words = callSaid(action, result)
      if (words) setNote({ ...words, key: node.key, state: node.state })
    } catch (error) {
      setNote({ text: failureSaid(doing, error), alert: true, key: node.key, state: node.state })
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
  /* What a press on a node or a line does: the handlers as of this draw, read when pressed, so the canvas's nodes and lines are not drawn again for a new handler. */
  const handlers = useRef({ onAction, go, edit, editSections })
  handlers.current = { onAction, go, edit, editSections }
  const mapActs = useMemo<MapActs>(
    () => ({
      action: (node, action) => void handlers.current.onAction(node, action),
      into: (node) => handlers.current.go(node.path),
      link: (call) => void handlers.current.edit(call),
      section: (call) => void handlers.current.editSections(call),
      started: (node) => started.has(node.key),
      names,
      held,
      at: flow.at,
      sections: flow.sections,
    }),
    [names, started, held, flow],
  )
  const empty = flow.nodes.length === 0 && flow.finished.length === 0
  /* A note said of a node is gone once that node's state moves on (the work it asked for began, or ended). */
  const noteNode = note?.key ? flow.nodes.find((one) => one.key === note.key) : undefined
  const said = note && (note.state === undefined || noteNode === undefined || noteNode.state === note.state) ? note : null

  return (
    <section ref={region} tabIndex={-1} aria-label={`The Map of ${hereName}`} data-map-at={flow.at.join('/')} className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 outline-none">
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
      ) : empty ? (
        <p className="text-muted-foreground text-xs" data-map-next-step="empty">
          {nextStepSaid(flow.at.length ? hereName : 'This project', host.agent, true)}
        </p>
      ) : (
        <Acts.Provider value={mapActs}>
          {map.off ? (
            <p role="alert" className="text-destructive text-xs" data-map-links-off>
              {offSaid(map.off)}
            </p>
          ) : null}
          {said ? (
            <p role={said.alert ? 'alert' : 'status'} className={`text-xs ${said.alert ? 'text-destructive' : 'text-muted-foreground'}`} data-map-said={said.key ?? ''}>
              {said.text}
            </p>
          ) : null}
          {unlinked(flow) ? (
            <p className="text-muted-foreground text-xs" data-map-next-step="unlinked">
              {nextStepSaid(hereName, host.agent, false)}
            </p>
          ) : null}
          {flow.nodes.length && !shown.length ? (
            <p className="text-muted-foreground text-xs" data-map-empty>
              Every sub-space here is done.
            </p>
          ) : shown.length ? (
            view === 'list' ? (
              <ListView nodes={shown} edges={lines} />
            ) : (
              <div ref={box} className="bg-background relative min-h-64 flex-1 rounded-md border" data-map-box>
                {direction.at === flow.at.join('/') ? <FlowCanvas key={direction.at} nodes={shown} edges={lines} direction={direction.is} theme={host.theme === 'dark' ? 'dark' : 'light'} /> : null}
              </div>
            )
          ) : null}
          {lines.length ? <Legend entries={legendOf(lines, new Map(shown.map((one) => [one.key, one])))} /> : null}
          <FinishedLine nodes={flow.finished} open={finishedOpen} onOpen={setFinishedOpen} />
        </Acts.Provider>
      )}
    </section>
  )
}

const NONE_HELD: ReadonlyMap<string, readonly TrackerRow[]> = new Map()

/** Whether news came while a read was out: read once more. A function, so the loop sees what the news set. */
const askedAgain = (reading: { current: string }): boolean => reading.current === 'again'

/** How long a read may take, in ms, before the Map says it is updating. */
const UPDATING_AFTER_MS = 1500

/**
 * What the lines on this Map look like and mean: only the kinds and words drawn, one short line each, under the
 * canvas. A drawn sample beside the words; the words alone carry the meaning.
 */
function Legend({ entries }: { entries: readonly LegendEntry[] }) {
  return (
    <ul className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" aria-label="What the lines mean" data-map-legend>
      {entries.map((entry) => (
        <li key={entry} className="flex items-center gap-1" data-map-legend-entry={entry}>
          {entry === 'blocks' || entry === 'shares' ? (
            <>
              <svg aria-hidden width="22" height="8" viewBox="0 0 22 8" className="shrink-0">
                <line x1="1" y1="4" x2={entry === 'blocks' ? 16 : 21} y2="4" strokeWidth="1.5" strokeDasharray={dashOf({ kind: entry })} className={entry === 'blocks' ? 'stroke-foreground/70' : 'stroke-muted-foreground'} />
                {entry === 'blocks' ? <path d="M15 0.5L21 4L15 7.5z" className="fill-foreground" /> : null}
              </svg>
              {KIND_SAID[entry]}
            </>
          ) : entry === 'blocking' || entry === 'cleared' ? (
            <>
              <svg aria-hidden width="22" height="8" viewBox="0 0 22 8" className="shrink-0">
                <line x1="1" y1="4" x2="16" y2="4" strokeWidth="1.5" className={FLOW_STROKE[entry].line} />
                <path d="M15 0.5L21 4L15 7.5z" className={FLOW_STROKE[entry].head} />
              </svg>
              {entry === 'blocking' ? <X aria-hidden className="text-destructive size-3" /> : null}
              {FLOW_SAID[entry]}
            </>
          ) : (
            <>
              {MARK_ICON[entry] ? <LegendMark Icon={MARK_ICON[entry]} /> : null}
              <span className="rounded border px-1 text-[10px] leading-4">{TAG_SAID[entry].word}</span>
              {TAG_SAID[entry].means.toLowerCase()}
            </>
          )}
        </li>
      ))}
    </ul>
  )
}

/** A mark's icon in the legend, as the canvas draws it at a line's middle. */
function LegendMark({ Icon }: { Icon: LucideIcon }) {
  return <Icon aria-hidden className="size-3 shrink-0" />
}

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
