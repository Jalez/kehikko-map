import { ArrowUp, Check, ChevronDown, ChevronRight, Link2, Lock, MessageCircleQuestion, OctagonAlert, Pause, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'

import type { HeaderItem, PressValue, SpaceState, SpaceWaiting, TrackerRow } from 'kehikot-module-protocol'
import { Cover, coverFor, useServerStanding } from 'kehikot-module-protocol/client/react'
import { Button, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import { BAND, FLOW_STROKE, FlowCanvas, dashOf } from '@/canvas'
import { HeaderFallback, headerFallbackShows } from 'kehikot-module-protocol/client/header-fallback'
import { headerItems, placePressed, pressed, type Place, type Showing, type View } from '@/header'
import { fitOf, type Area } from '@/layout'
import { TreeView } from '@/tree-view'
import { ListView } from '@/list-view'
import { CONTROL, CONTROL_ICON, LINKED_CLASS, MARK_ICON, TIP, TIP_EDGE, toneClass } from '@/parts'
import {
  FLOW_SAID,
  KIND_SAID,
  LINKED_LEGEND,
  ROOT_NAME,
  TAG_SAID,
  callSaid,
  declinedSaid,
  drawnEdges,
  eachNode,
  failureSaid,
  flowOf,
  flowOrder,
  homeSaid,
  legendOf,
  nextStepSaid,
  nodeKey,
  offSaid,
  readFailSaid,
  tonesOf,
  tonesSaid,
  TONES,
  unlinked,
  type CardAction,
  type LegendEntry,
  type LinkCall,
  type MapNode,
  type MapRead,
  type NodeTone,
} from '@/map'
import { Acts, type MapActs } from '@/parts'
import { runsByKey, type NodeRuns } from '@/runs'
import { columnsOf, type SectionCall } from '@/sections'
import { onUnsaved } from '@/unsaved'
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
  /* The view the person picked, or null: the Map defaults to the canvas; `drawn` is the one shown. */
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
  const host = useKehikot({ onPress: press, onUnsaved })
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
  /** The view the person picked; null is the canvas. */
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
  /* The canvas fits any size by itself (`fitOf`): the list is only ever the person's pick. */
  const shown: View = view ?? 'canvas'
  useEffect(() => {
    onView?.(shown)
  }, [onView, shown])

  return (
    <div className="flex h-full min-w-0 flex-col text-sm" data-map-page>
      {headerFallbackShows(host, { whileListening: false }) ? (
        <header className="flex min-h-9 shrink-0 items-center gap-2 border-b px-2">
          <span className="text-xs font-medium">Map</span>
          <HeaderFallback host={host} items={items} onPress={onPress} align="left" className="relative shrink-0" />
        </header>
      ) : null}
      {/* No frame around the Map: the flow fills the module edge to edge; only the list and the notes before a read have room around them. */}
      <main className="flex min-h-0 flex-1 flex-col overflow-auto">
        {cover ? (
          <Cover state={cover} name="Map" onRetry={() => setAgain((n) => n + 1)} />
        ) : (
          <SpacesMap key={`${host.projectPath}:${again}`} host={host} spaces={asks} showing={showing} view={shown} onPlace={onPlace} acts={acts} />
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
  onPlace,
  acts,
}: {
  host: Host
  spaces: Spaces
  showing: Showing
  view: View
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
  /* The legend panel: hidden until the person shows it; their choice is kept by the host for this container (`useKept`). */
  const [legendShown, setLegendShown] = useState(host.legend)
  useEffect(() => setLegendShown(host.legend), [host.legend])
  const { showLegend } = host
  const setLegend = useCallback(
    (shown: boolean) => {
      setLegendShown(shown)
      showLegend(shown)
    },
    [showLegend],
  )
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
   * The chain's order (the tab order, kept by the layout among equals), one column per section where there are some,
   * and how the whole Map fits the module's area as measured, again on every change of either (`fitOf`): null when
   * not even minimal nodes can be read in it, and the module is one button (`MapButton`).
   */
  const order = useMemo(() => flowOrder(shown, lines).map((one) => one.node), [shown, lines])
  const columns = useMemo(() => columnsOf(order, flow.sections), [order, flow.sections])
  const [box, area] = useArea()
  /* The notes float at the flow's top left, its buttons at its top right: the flow is fitted below the taller of the two. */
  const [notesBox, notesArea] = useArea()
  const top = Math.max(BAND, notesArea.height ? notesArea.height + 8 : 0)
  const fit = useMemo(() => fitOf(order, lines, columns, area, top), [order, lines, columns, area, top])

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

  /*
   * The runs at work and waiting in the whole project (`spaces.runs`, 2.161.0): read on start and on the host's news of
   * the spaces (`CONTENT_SPACES`), never on a timer, and again after the person's Cancel changed something. An older
   * host, or an answer that does not read, marks nothing (`runsByKey(null)`).
   */
  const [runsRead, setRunsRead] = useState(0)
  const [runs, setRuns] = useState<ReadonlyMap<string, NodeRuns>>(NONE_RUNS)
  useEffect(() => {
    let live = true
    spaces
      .runs()
      .then((read) => live && setRuns(runsByKey(read)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [spaces, host.spacesStamp, runsRead])
  const hereName = flow.here?.name ?? ROOT_NAME
  /* The host's bar already says where the canvas is. Only a Map gone INTO a node shows a space the bar does not. */
  const drilled = map !== null && flow.at.join('/') !== followed
  const above = drilled ? flow.crumbs.slice(0, -1) : []
  const aboveKey = above.map((crumb) => crumb.name).join('\u0000')
  /* Where the Map is, as its back bar says it: from the space the container stands in when the Map went below it, else from Root. */
  const path = useMemo(() => pathOf(flow.crumbs, followed), [flow.crumbs, followed])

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
  const describe = async (node: MapNode, summary: string) => {
    try {
      const done = await spaces.describe(node.path, summary)
      setNote(done.outcome === 'declined' ? { text: declinedSaid(done.why), alert: true, key: node.key } : null)
      if (done.outcome === 'changed') void load()
    } catch (error) {
      setNote({ text: failureSaid(`change the summary of ${node.name}`, error), alert: true, key: node.key })
    }
  }
  /* The person's Cancel of a start waiting to work in a space: `spaces.unqueue`, right after their press. */
  const unqueue = async (node: MapNode, wait: SpaceWaiting) => {
    try {
      const done = await spaces.unqueue(wait.id)
      setNote(done.outcome === 'declined' ? { text: declinedSaid(done.why), alert: true, key: node.key } : null)
      if (done.outcome !== 'declined') setRunsRead((was) => was + 1)
    } catch (error) {
      setNote({ text: failureSaid(`cancel the start waiting in ${node.name}`, error), alert: true, key: node.key })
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
  /*
   * A linked space's link icon: where it lives, its home parent's Map. The canvas goes there (`view.goto`) and the Map
   * follows it; a space that lives at Root has no one space to go to, so the Map shows Root.
   */
  const home = async (node: MapNode) => {
    if (!node.linked) return
    setNote(null)
    if (!node.linked.home.length) return go([])
    try {
      const why = await spaces.open(node.linked.home)
      if (why) setNote({ text: `Could not go to ${homeSaid(node.linked)}. ${why}`, alert: true, key: node.key })
    } catch (error) {
      setNote({ text: failureSaid(`go to ${homeSaid(node.linked)}`, error), alert: true, key: node.key })
    }
  }
  /* The one button of a module too small for the Map: Kehikot shows this container large, where the Map fits (`view.expand`). */
  const expand = async () => {
    try {
      await host.request('view.expand', { expand: true })
      setNote(null)
    } catch (error) {
      setNote({ text: failureSaid('show the Map large', error), alert: true })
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
  const handlers = useRef({ onAction, go, edit, editSections, home, describe, unqueue })
  handlers.current = { onAction, go, edit, editSections, home, describe, unqueue }
  const mapActs = useMemo<MapActs>(
    () => ({
      action: (node, action) => void handlers.current.onAction(node, action),
      into: (node) => handlers.current.go(node.path),
      home: (node) => void handlers.current.home(node),
      link: (call) => void handlers.current.edit(call),
      section: (call) => void handlers.current.editSections(call),
      describe: (node, summary) => void handlers.current.describe(node, summary),
      unqueue: (node, wait) => void handlers.current.unqueue(node, wait),
      started: (node) => started.has(node.key),
      names,
      held,
      runs,
      at: flow.at,
      sections: flow.sections,
      edges: flow.edges,
    }),
    [names, started, held, runs, flow],
  )
  const empty = flow.nodes.length === 0 && flow.finished.length === 0
  /* A note said of a node is gone once that node's state moves on (the work it asked for began, or ended). */
  const noteNode = note?.key ? flow.nodes.find((one) => one.key === note.key) : undefined
  const said = note && (note.state === undefined || noteNode === undefined || noteNode.state === note.state) ? note : null

  /*
   * Every line the Map says besides the flow: the space gone into, a failed or slow read, links that do not read, what
   * came of a press, the next step, and what is finished. On the canvas they are a panel inside the flow (the module is
   * the flow, edge to edge); elsewhere, lines above what is shown.
   */
  const canvas = map !== null && !empty && shown.length > 0 && view === 'canvas'
  const notes = (
    <>
      {drilled ? <BackBar path={path} parent={flow.crumbs.at(-2)} onGo={go} narrow={canvas && fit?.step === 'minimal'} /> : null}
      {readFail ? <Failure text={readFail} quiet={map !== null} onRetry={() => void load()} /> : null}
      {updating && map !== null && !readFail ? (
        <p className="text-muted-foreground text-xs" role="status" data-map-updating>
          Updating…
        </p>
      ) : null}
      {map?.off ? (
        <p role="alert" className="text-destructive text-xs" data-map-links-off>
          {offSaid(map.off)}
        </p>
      ) : null}
      {said ? (
        <p role={said.alert ? 'alert' : 'status'} className={`text-xs ${said.alert ? 'text-destructive' : 'text-muted-foreground'}`} data-map-said={said.key ?? ''}>
          {said.text}
        </p>
      ) : null}
      {view !== 'tree' && map && unlinked(flow) ? (
        <p className="text-muted-foreground text-xs" data-map-next-step="unlinked">
          {nextStepSaid(hereName, host.agent, false)}
        </p>
      ) : null}
      {view !== 'tree' && flow.nodes.length && !shown.length ? (
        <p className="text-muted-foreground text-xs" data-map-empty>
          Every sub-space here is done.
        </p>
      ) : null}
      {/* A module too narrow for the line beside the Map's buttons leaves it out: the Map itself comes first. */}
      {view !== 'tree' && (area.width === 0 || area.width >= FINISHED_FROM) ? <FinishedLine nodes={flow.finished} open={finishedOpen} onOpen={setFinishedOpen} /> : null}
    </>
  )

  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label={`The Map of ${hereName}`}
      aria-keyshortcuts={drilled && flow.at.length ? 'Backspace Alt+ArrowUp' : undefined}
      data-map-at={flow.at.join('/')}
      onKeyDown={(event) => {
        /* Up one level: only for keys pressed in the Map itself (not in a menu it portals out, nor while typing a name). */
        if (!drilled || !upKey(event) || !region.current?.contains(event.target as Node)) return
        const parent = flow.crumbs.at(-2)
        if (!parent) return
        event.preventDefault()
        go(parent.path)
      }}
      className={`flex min-h-0 min-w-0 flex-1 flex-col outline-none ${canvas ? '' : 'gap-2 p-2'}`}
    >
      {map === null ? (
        <>
          {notes}
          {readFail ? null : (
            <p className="text-muted-foreground text-xs" role="status">
              Reading the spaces…
            </p>
          )}
        </>
      ) : view === 'tree' ? (
        <>
          {notes}
          <TreeView key={flow.at.join('/')} here={flow.here} roots={map.nodes} showing={showing}
            open={(node) => void onAction(node, 'open')} />
        </>
      ) : empty ? (
        <>
          {notes}
          <p className="text-muted-foreground text-xs" data-map-next-step="empty">
            {nextStepSaid(flow.at.length ? hereName : 'This project', host.agent, true)}
          </p>
        </>
      ) : (
        <Acts.Provider value={mapActs}>
          {canvas ? (
            <div ref={box} className="relative min-h-0 flex-1 overflow-hidden" data-map-box>
              {/* Over the flow, first in the page (read before the nodes), and no box: words on the flow's background. */}
              {fit ? (
                <div
                  ref={notesBox}
                  className="bg-background/90 absolute top-1 left-1 z-10 flex max-w-[min(20rem,calc(100%-4.75rem))] flex-col gap-1 px-1 py-0.5 empty:hidden"
                  data-map-notes
                >
                  {notes}
                </div>
              ) : null}
              {fit ? (
                <FlowCanvas
                  key={flow.at.join('/')}
                  nodes={order}
                  edges={lines}
                  columns={columns}
                  fit={fit}
                  theme={host.theme === 'dark' ? 'dark' : 'light'}
                  legend={<Legend entries={legendOf(lines, new Map(shown.map((one) => [one.key, one])))} linked={shown.some((one) => one.linked)} />}
                  legendShown={legendShown}
                  onLegend={setLegend}
                />
              ) : (
                <MapButton name={hereName} counts={tonesOf(shown, lines)} failed={said?.alert ? said.text : null} onPress={() => void expand()} />
              )}
            </div>
          ) : (
            <>
              {notes}
              {shown.length ? <ListView nodes={shown} edges={lines} /> : null}
              {/* The list has no flow to float a legend in: what its lines' words mean stands under it. */}
              {lines.length ? <LineLegend entries={legendOf(lines, new Map(shown.map((one) => [one.key, one])))} /> : null}
              {shown.some((one) => one.linked) ? <LinkedLegend /> : null}
            </>
          )}
        </Acts.Provider>
      )}
    </section>
  )
}

const NONE_HELD: ReadonlyMap<string, readonly TrackerRow[]> = new Map()
const NONE_RUNS: ReadonlyMap<string, NodeRuns> = new Map()

type Crumb = { path: string[]; name: string }

/**
 * The path the back bar says: from the space the container stands in (`followed`) when the Map is below it, else from
 * Root. Pure.
 */
export function pathOf(crumbs: readonly Crumb[], followed: string): Crumb[] {
  const from = crumbs.findIndex((crumb) => crumb.path.join('/') === followed)
  return crumbs.slice(Math.max(0, from))
}

/**
 * Whether a key press asks the Map to go up one level: Backspace alone, or Alt+↑, never while typing (a section's name).
 * Neither is taken by React Flow here (`deleteKeyCode` is off) nor by the host (its chord is Alt+Shift+N). Pure.
 */
export function upKey(event: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; target: EventTarget | null }): boolean {
  const target = event.target as HTMLElement | null
  if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return false
  if (event.ctrlKey || event.metaKey || event.shiftKey) return false
  return event.key === 'Backspace' ? !event.altKey : event.key === 'ArrowUp' && event.altKey
}

/**
 * Where the Map is, once a double click (or a node's menu) went below where the container stands: an up button in the
 * node controls' quiet look ("Back to <parent>"), then the path, each earlier part a button straight to it and the last
 * the Map's heading. At the minimal step only the button shows; the path is in its tooltip. It moves the same one
 * place the header's "Back up to" does (`go`), so the two never disagree.
 */
function BackBar({ path, parent, onGo, narrow }: { path: readonly Crumb[]; parent: Crumb | undefined; onGo: (path: readonly string[]) => void; narrow: boolean }) {
  const here = path.at(-1)
  const said = path.map((crumb) => crumb.name).join(' › ')
  return (
    <nav aria-label="Where the Map is" className="flex min-w-0 items-center gap-1 text-xs" data-map-back-bar>
      {parent ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className={CONTROL} aria-label={`Back to ${parent.name}`} data-map-up onClick={() => onGo(parent.path)}>
              <ArrowUp aria-hidden className={CONTROL_ICON} />
            </Button>
          </TooltipTrigger>
          <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-up-tip>
            {narrow ? `Back to ${parent.name}. Here: ${said}` : `Back to ${parent.name}`}
          </TooltipContent>
        </Tooltip>
      ) : null}
      <ol className={narrow ? 'sr-only' : 'flex min-w-0 flex-wrap items-center gap-x-1'} data-map-path>
        {path.slice(0, -1).map((crumb) => (
          <li key={crumb.path.join('/')} className="flex min-w-0 items-center gap-x-1">
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring min-w-0 truncate rounded-sm outline-none hover:underline focus-visible:ring-2"
              data-map-crumb={crumb.path.join('/')}
              onClick={() => onGo(crumb.path)}
            >
              {crumb.name}
            </button>
            <span aria-hidden className="text-muted-foreground">
              ›
            </span>
          </li>
        ))}
        <li className="min-w-0">
          <h2 aria-current="location" className="min-w-0 break-words font-medium" data-map-title>
            {here?.name}
          </h2>
        </li>
      </ol>
    </nav>
  )
}

/** The narrowest module, in CSS pixels, whose notes say "Finished (n)": below it the line does not fit beside the buttons. */
const FINISHED_FROM = 200

/** Whether news came while a read was out: read once more. A function, so the loop sees what the news set. */
const askedAgain = (reading: { current: string }): boolean => reading.current === 'again'

/** How long a read may take, in ms, before the Map says it is updating. */
const UPDATING_AFTER_MS = 1500

/** What each border on a node means, as the legend says it; the sign beside it on the node is drawn here too. */
const BORDER_SAID: Record<NodeTone, string> = {
  you: 'needs you: the question sign goes to it',
  stalled: 'stalled: a conversation stopped without finishing',
  blocked: 'blocked: the lock says what it waits for',
  working: 'a conversation works there',
  paused: 'paused: its turn ended, the work is still open',
  ready: 'ready: nothing holds it, Start is there',
  done: 'done: finished, or its change merged',
}

/**
 * What this Map's lines and borders look like and mean: only the kinds and words drawn for the lines, one short line
 * each, then the four borders, most pressing first. A drawn sample beside the words; the words alone carry the meaning.
 * A panel in the flow, shown on the person's press (`FlowCanvas`).
 */
function Legend({ entries, linked }: { entries: readonly LegendEntry[]; linked: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1" data-map-legend>
      {entries.length ? <LineLegend entries={entries} /> : null}
      {linked ? <LinkedLegend /> : null}
      <ul className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" aria-label="What the borders mean">
        {TONES.map((tone) => (
          <li key={tone} className="flex items-center gap-1" data-map-legend-border={tone}>
            <span aria-hidden className={`bg-card inline-block h-3 w-4 shrink-0 rounded-sm border-2 ${toneClass(tone, true)}`} />
            {tone === 'blocked' ? <Lock aria-hidden className="size-3 shrink-0" /> : null}
            {tone === 'you' ? <MessageCircleQuestion aria-hidden className="size-3 shrink-0" /> : null}
            {tone === 'stalled' ? <OctagonAlert aria-hidden className="size-3 shrink-0" /> : null}
            {tone === 'paused' ? <Pause aria-hidden className="size-3 shrink-0" /> : null}
            {tone === 'done' ? <Check aria-hidden className="size-3 shrink-0" /> : null}
            {BORDER_SAID[tone]}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The linked-space marker as a node draws it (a dashed box, its link icon) and its one line, while one is on the Map. */
function LinkedLegend() {
  return (
    <p className="text-muted-foreground flex min-w-0 items-center gap-1 text-[11px]" data-map-legend-linked>
      <span aria-hidden className={`relative inline-block h-3 w-4 shrink-0 rounded-sm border-2 ${LINKED_CLASS}`} />
      <Link2 aria-hidden className="size-3 shrink-0" />
      {LINKED_LEGEND}
    </p>
  )
}

function LineLegend({ entries }: { entries: readonly LegendEntry[] }) {
  return (
    <ul className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" aria-label="What the lines mean" data-map-legend-lines>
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

/**
 * The module's area, measured as it changes (0 before it is laid out): a ref to put on the element that holds the
 * flow, and its width and height. A new object only when a size moved, so nothing is laid out again for nothing.
 */
function useArea(): [(element: HTMLElement | null) => void, Area] {
  const [area, setArea] = useState<Area>({ width: 0, height: 0 })
  const watch = useRef<ResizeObserver | null>(null)
  const ref = useCallback((element: HTMLElement | null) => {
    watch.current?.disconnect()
    watch.current = null
    if (!element) return
    const read = () => setArea((was) => (was.width === element.clientWidth && was.height === element.clientHeight ? was : { width: element.clientWidth, height: element.clientHeight }))
    read()
    if (typeof ResizeObserver !== 'function') return
    watch.current = new ResizeObserver(read)
    watch.current.observe(element)
  }, [])
  return [ref, area]
}

/** Each tone's dot on the Map's one button, in the colour of its border on the canvas. */
const DOT: Record<NodeTone, string> = { you: 'bg-warning', stalled: 'bg-stalled', blocked: 'bg-destructive', working: 'bg-info', paused: 'bg-muted-foreground', ready: 'bg-primary', done: 'bg-success' }

/**
 * The whole Map as one button, in a module too small for even minimal nodes to be read: a dot and a count each for
 * needs you, blocked, working and ready, most pressing first (`TONES`), in their borders' colours; the words are its tooltip and its name.
 * A press asks Kehikot to show this container large, where the Map fits (`view.expand`). `failed`: why it could not.
 */
function MapButton({ name, counts, failed, onPress }: { name: string; counts: Record<NodeTone, number>; failed: string | null; onPress(): void }) {
  const said = tonesSaid(counts)
  return (
    <div className="flex size-full flex-col items-center justify-center gap-1 p-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline" className="h-auto min-h-8 max-w-full flex-wrap gap-1 px-1.5 py-1" aria-label={`The Map of ${name}: ${said}. Shows it large.`} data-map-button onClick={onPress}>
            {TONES.map((tone) => (
              <span key={tone} className="inline-flex items-center gap-0.5 text-xs tabular-nums" data-map-count={tone}>
                <span aria-hidden className={`size-2 rounded-full ${DOT[tone]}`} />
                {counts[tone]}
              </span>
            ))}
          </Button>
        </TooltipTrigger>
        <TooltipContent className={TIP} collisionPadding={TIP_EDGE}>
          {said}
        </TooltipContent>
      </Tooltip>
      {failed ? (
        <p role="alert" className="text-destructive line-clamp-3 text-center text-[10px] leading-tight" data-map-said="">
          {failed}
        </p>
      ) : null}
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
