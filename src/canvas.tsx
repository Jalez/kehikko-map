import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ViewportPortal,
  type Connection,
  type Edge,
  type EdgeProps,
  type EdgeTypes,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react'
import { Hourglass, Info, PenLine, X } from 'lucide-react'
import { createContext, memo, useContext, useId, useMemo, useState, type ReactNode } from 'react'

import { Button, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { COLUMNS, LEGIBLE_ZOOM, SIZE, TEXT, columnAt, type Direction, type Fit, type Point, type Step } from '@/layout'
import { NO_KEHIKKO, connectChoices, edgeFlow, edgeMark, edgeTold, nodeSaid, nodeTone, subStatesSaid, waitingFor, type EdgeFlow, type FlowEdge, type MapNode } from '@/map'
import { NO_SUMMARY_SAID, NoSummary, NodeMenuContent } from '@/node-menu'
import type { Page } from '@/tiles'
import { runsSaid } from '@/runs'
import { EdgeMenuItems, HeldChips, HeldCount, KehikkoChip, LINKED_CLASS, LinkedMark, MARK_ICON, NodeButtons, QueuedMark, StateBadge, StateIcon, TIP, TIP_EDGE, stillMotion, toneClass, useActs } from '@/parts'
import { AddSection, SectionHead } from '@/section-head'
import { sectionCall, type Column } from '@/sections'

/**
 * One space's Map as a flow canvas (React Flow): its sub-spaces as nodes where `layout.ts` puts them, every line
 * between two shown ones drawn, its style saying what it is — a blocks line solid with an arrow to the one that waits,
 * a shares line dashed with none, a line set inside the two dotted — and no words on it at rest: who waits for whom,
 * the why and the rest are its tooltip, its menu and its accessible name (`LinkEdgeView`). A waits-for line is red
 * with an X while the space waited for is not done and green with a running dash once it is; a small icon at a line's
 * middle marks what asks the person for something (an agent's link to keep). A node's border says where it stands
 * (green done and nothing else, blue working with a sweep round it, red blocked beside its lock, amber needs you, magenta stalled, grey paused: each with its word). Nothing is a colour alone.
 *
 * The person links two spaces by dragging from one node's handle to another's (or clicking one handle, then the
 * other), then picks the kind in a small menu; a line's own menu (a click on it or its mark) keeps or takes back an
 * agent's line. A node's name opens its menu (Enter, or a click); a double click goes into it. Nodes are tabbed
 * through in the order of their chain. In a space with sections, each is a column with its header (`SectionHead`), and
 * dragging a node into another column puts it in that section (its menu does the same).
 *
 * Nobody moves the view: no pan, no zoom, no controls for either (`FIXED`). The Map always shows every node and line,
 * standing where `fitOf` puts it for the module's size — at full, compact or minimal nodes (`SpaceNodeView`) — and moves
 * only when the module's size or the Map does. What the Map says besides the flow (notes) and its legend are panels in
 * it; the legend shows when the person presses its button.
 */

type SpaceData = { node: MapNode; waiting: MapNode[]; siblings: MapNode[]; direction: Direction; step: Step }
type SpaceFlowNode = Node<SpaceData, 'space'>
/** An empty section's drop hint: a node like the others, inside the bounds the Map is fitted to. */
type HintFlowNode = Node<{ column: string; step: Step }, 'hint'>
type LinkData = { edge: FlowEdge; path: string; mid: Point; flow: EdgeFlow | null; step: Step }
type LinkFlowEdge = Edge<LinkData, 'link'>

/**
 * Which line's menu is open (set by a click on the line itself as well as on its mark), and which line the pointer is
 * over (its tooltip shows then, from anywhere along it).
 */
const Lines = createContext<{ open: string | null; set(key: string | null): void; hover: string | null }>({ open: null, set: () => {}, hover: null })

/**
 * The view is fixed: the person never pans or zooms it, and React Flow never pans it on its own (to a focused node, or
 * while a link or a node is dragged near the edge). Linking by dragging, and dragging a node to another column, stay.
 */
export const FIXED = {
  panOnDrag: false,
  panOnScroll: false,
  zoomOnScroll: false,
  zoomOnPinch: false,
  zoomOnDoubleClick: false,
  autoPanOnNodeFocus: false,
  autoPanOnConnect: false,
  autoPanOnNodeDrag: false,
} as const

/** What the canvas's controls and handles say to a screen reader (React Flow's own words, made ours). */
const ARIA = {
  'handle.ariaLabel': 'Drag to another space to link them',
  'edge.a11yDescription.default': 'A link between two sub-spaces. The button at its middle says what it is and opens what you can do with it.',
  'node.a11yDescription.default': 'A sub-space. Its name opens its menu.',
} as const

export function FlowCanvas({
  nodes,
  edges,
  columns,
  fit,
  theme,
  legend,
  legendShown,
  onLegend,
}: {
  /** The sub-spaces shown in the order of their chain (the tab order), and the lines between them (`drawnEdges`). */
  nodes: readonly MapNode[]
  edges: readonly FlowEdge[]
  /** One column per section, in a space with sections. */
  columns: readonly Column[] | null
  /** How the Map is drawn at the module's size (`fitOf`): the step, the layout, and where the view stands. */
  fit: Fit
  theme: 'light' | 'dark'
  /** What the lines and borders mean: a panel at the bottom left while `legendShown`, its button beside the others. */
  legend?: ReactNode
  legendShown?: boolean
  onLegend?: (shown: boolean) => void
}) {
  const acts = useActs()
  const [open, setOpen] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [pending, setPending] = useState<{ from: MapNode; to: MapNode } | null>(null)
  const { layout, step, viewport } = fit
  const flows = layout.direction
  const size = SIZE[step]
  /* A node being dragged to another column: where the pointer has it, until it is let go and goes back to the layout. */
  const [dragged, setDragged] = useState<{ key: string; at: Point } | null>(null)
  const hints = useMemo<HintFlowNode[]>(
    () =>
      layout.columns.flatMap((column) =>
        columns?.find((one) => one.key === column.key)?.nodes.length === 0
          ? [{ id: `hint:${column.key}`, type: 'hint' as const, position: { x: column.x, y: column.y + COLUMNS[step].head }, width: column.width, height: size.height, draggable: false, connectable: false, selectable: false, focusable: false, data: { column: column.key, step } }]
          : [],
      ),
    [layout, columns, step, size],
  )
  const flowNodes = useMemo<(SpaceFlowNode | HintFlowNode)[]>(
    () => [
      ...hints,
      ...nodes.map((node): SpaceFlowNode => {
        const at = dragged?.key === node.key ? dragged.at : layout.nodes.get(node.key)!
        return {
          id: node.key,
          type: 'space',
          position: at,
          width: size.width,
          height: size.height,
          /* A linked space's section and links are at its home: it is not dragged into a column nor linked from here. */
          draggable: columns !== null && !node.linked,
          connectable: !node.linked,
          selectable: false,
          focusable: false,
          /* Fixed handles, so the lines are drawn without measuring the nodes. */
          handles: handlesFor(flows, size),
          data: { node, waiting: waitingFor(node, nodes, edges), siblings: [...nodes], direction: flows, step },
        }
      }),
    ],
    [hints, layout, flows, columns, dragged, nodes, edges, size, step],
  )
  const onNodeDrag = (_event: unknown, flowNode: SpaceFlowNode | HintFlowNode) => setDragged({ key: flowNode.id, at: flowNode.position })
  /* Let go over another column: the sub-space is put in that section (`spaces.sections` place); the Map redraws from what the host says. */
  const onNodeDragStop = (_event: unknown, flowNode: SpaceFlowNode | HintFlowNode) => {
    setDragged(null)
    if (flowNode.type !== 'space') return
    const column = columns && columnAt(layout.columns, flowNode.position.x + size.width / 2, flowNode.position.y + size.height / 2)
    const section = column ? (columns.find((one) => one.key === column)?.section?.id ?? null) : undefined
    if (section !== undefined && section !== flowNode.data.node.section) acts.section(sectionCall.place(flowNode.data.node, section))
  }
  const byKey = useMemo(() => new Map(nodes.map((node) => [node.key, node])), [nodes])
  const flowEdges = useMemo<LinkFlowEdge[]>(
    () =>
      edges.flatMap((edge) => {
        const line = layout.lines.get(edge.key)
        if (!line) return []
        return [{ id: edge.key, type: 'link', source: edge.from, target: edge.to, focusable: false, selectable: false, data: { edge, path: line.path, mid: line.mid, flow: edgeFlow(edge, byKey), step } }]
      }),
    [edges, layout, byKey, step],
  )
  const onConnect = (connection: Connection) => {
    const from = byKey.get(connection.source)
    const to = byKey.get(connection.target)
    if (from && to && from.key !== to.key) setPending({ from, to })
  }
  const choices = pending ? connectChoices(pending.from, pending.to) : null
  const at = pending ? layout.nodes.get(pending.to.key) : null

  return (
    <Lines.Provider value={{ open, set: setOpen, hover }}>
      <div className="absolute inset-0" data-map-canvas data-map-direction={flows} data-map-step={step} data-map-columns={columns ? columns.length : undefined}>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          forceColorMode={theme}
          /* Where the view stands is the fit's, never the person's: controlled, and nothing they do moves it. */
          viewport={viewport}
          minZoom={LEGIBLE_ZOOM}
          maxZoom={1}
          {...FIXED}
          /* Only in columns: dragging a node puts it in another section. Its buttons and name are `nodrag`. */
          nodesDraggable={columns !== null}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          nodesConnectable
          connectOnClick
          deleteKeyCode={null}
          isValidConnection={(connection) => connection.source !== connection.target}
          onConnect={onConnect}
          onEdgeClick={(_event, edge) => setOpen(edge.id)}
          onEdgeMouseEnter={(_event, edge) => setHover(edge.id)}
          onEdgeMouseLeave={() => setHover(null)}
          ariaLabelConfig={ARIA}
        >
          <Controls adding={columns === null} legend={legend ? { shown: legendShown ?? false, set: (shown) => onLegend?.(shown) } : null} />
          {legend && legendShown ? (
            <Panel position="bottom-left" className="bg-background/90 m-1! max-w-[calc(100%-1rem)] rounded-md border p-1.5" data-map-legend-panel>
              {legend}
            </Panel>
          ) : null}
          {columns ? (
            <ViewportPortal>
              {layout.columns.map((column) => {
                const one = columns.find((each) => each.key === column.key)!
                return (
                  <div key={column.key} className="pointer-events-auto absolute" style={{ transform: `translate(${column.x}px, ${column.y}px)`, width: column.width }} data-map-column={column.key}>
                    <SectionHead column={one} />
                  </div>
                )
              })}
            </ViewportPortal>
          ) : null}
          {pending && choices && at ? (
            <ViewportPortal>
              <div className="absolute" style={{ transform: `translate(${at.x}px, ${at.y}px)` }}>
                <DropdownMenu open onOpenChange={(still) => (still ? null : setPending(null))}>
                  <DropdownMenuTrigger asChild>
                    <span aria-hidden className="block size-px" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" data-map-connect>
                    <DropdownMenuLabel>Link these two</DropdownMenuLabel>
                    {choices.map((choice) => (
                      <DropdownMenuItem key={choice.kind} data-map-connect-kind={choice.kind} onSelect={() => acts.link(choice.call)}>
                        {choice.said}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuItem onSelect={() => setPending(null)}>Cancel</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </ViewportPortal>
          ) : null}
        </ReactFlow>
      </div>
    </Lines.Provider>
  )
}

/** Where a node's two handles are: a line comes in on the side the flow comes from and leaves on the side it goes to. */
function handlesFor(direction: Direction, size: { width: number; height: number }) {
  const across = direction === 'LR'
  return [
    { type: 'target' as const, position: across ? Position.Left : Position.Top, x: across ? 0 : size.width / 2, y: across ? size.height / 2 : 0, width: 1, height: 1, id: null },
    { type: 'source' as const, position: across ? Position.Right : Position.Bottom, x: across ? size.width : size.width / 2, y: across ? size.height / 2 : size.height, width: 1, height: 1, id: null },
  ]
}

/** The band at the Map's top its buttons stand in (a 28-pixel button and its margins): the flow is fitted below it. */
export const BAND = 36

/**
 * The Map's own buttons, in a row at its top right: show or hide the legend (pressed while it shows), and in a space with no
 * sections yet, Add a section; once there are some, each column's menu adds more. Nothing moves the view.
 */
function Controls({ adding, legend }: { adding: boolean; legend: { shown: boolean; set(shown: boolean): void } | null }) {
  if (!adding && !legend) return null
  const said = legend?.shown ? 'Hide legend' : 'Show legend'
  return (
    <Panel position="top-right" className="m-1! flex gap-1" aria-label="The Map" role="toolbar" aria-orientation="horizontal">
      {legend ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="bg-background size-7" aria-label={said} aria-pressed={legend.shown} data-map-legend-toggle onClick={() => legend.set(!legend.shown)}>
              <Info aria-hidden className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className={TIP} collisionPadding={TIP_EDGE}>
            {said}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {adding ? <AddSection icon /> : null}
    </Panel>
  )
}

/**
 * A sub-space on the canvas, its border in its tone (`nodeTone`), as much of it as its step shows (`Step`):
 * - full: its name (at most two lines) and its summary (one quiet line) — the button that opens its menu, or goes into
 *   it on a double click — its kehikko chip (`KehikkoChip`), how its sub-spaces stand, what it holds (one row), and one
 *   footer row: its badge and its lock or Start or Stop;
 * - compact: its name and its summary (one line each), then one row: its kehikko chip, what it holds as a count, and
 *   its lock or Start or Stop;
 * A space with no summary says "No summary" in its place, muted and italic: a press that opens its menu at the Summary
 * editor. A minimal tile has no room for it: a small pen beside its state's icon, and the tooltip says it.
 * - minimal: a small tile with its state's icon and its name, two lines at most, then cut; its whole sentence (name,
 *   summary, state, its kehikko's name, or that it has none) is its tooltip. Never an initial alone: up to 0.1.10 it
 *   was, and a letter told nobody anything.
 * Whatever is cut is whole in the tooltip of the name. Never what it waits for in words: its lines draw that and its
 * lock's tooltip says it. Fixed in size, so the layout needs no measuring; its type is `TEXT`'s, so `fitOf` keeps it at
 * least `TEXT_FLOOR` on screen. Its accessible name is whole at every step (`nodeSaid`).
 */
const SpaceNodeView = memo(function SpaceNodeView({ data }: NodeProps<SpaceFlowNode>) {
  const acts = useActs()
  const [open, setOpen] = useState(false)
  /* The page the menu opens at: its tiles, or the Summary editor when "No summary" was pressed. */
  const [start, setStart] = useState<Page | null>(null)
  const [tip, setTip] = useState(false)
  const { node, waiting, siblings, direction, step } = data
  const under = subStatesSaid(node)
  const across = direction === 'LR'
  const tone = nodeTone(node, waiting)
  /* Which conversation works in it and since when, and each start of it that waits (`runsSaid`): tooltip words only. */
  const runs = acts.runs.get(node.key)
  const ran = runsSaid(runs, acts.names, Date.now())
  const said = [nodeSaid(node, waiting), ...ran].join('. ')
  /* A minimal tile has no room for a summary, a kehikko chip or a queued mark: its sentence says what it lacks of them. */
  const minimalSaid = [said, node.summary ? '' : NO_SUMMARY_SAID, node.kehikko ? '' : NO_KEHIKKO].filter(Boolean).join('. ')
  const text = TEXT[step]
  const trigger = (
    <button
      type="button"
      className={`nodrag nopan focus-visible:ring-ring flex min-w-0 rounded-sm text-left outline-none focus-visible:ring-2 ${step === 'minimal' ? 'size-full items-center gap-1 px-1 font-medium' : `w-full flex-col items-start ${node.linked ? 'pr-4' : ''}`}`}
      style={step === 'minimal' ? { fontSize: text.name } : undefined}
      aria-label={`${step === 'minimal' ? minimalSaid : said}. Opens its menu${node.children.length ? '; a double click shows its sub-spaces' : ''}.`}
      data-map-open-menu={node.key}
      /* A press opens the menu on click, not on pointer down, so a double click can go into the space instead. */
      onPointerDown={(event) => event.preventDefault()}
      onClick={(event) => {
        if (event.detail === 2 && node.children.length) {
          setOpen(false)
          acts.into(node)
        } else {
          setStart(null)
          setOpen(true)
        }
      }}
    >
      {step === 'minimal' ? (
        <>
          <StateIcon node={node} waiting={waiting} />
          {node.summary ? null : <PenLine aria-hidden className="text-muted-foreground -ml-0.5 size-2.5 shrink-0" data-map-no-summary-mark={node.key} />}
          {runs?.waiting.length ? <Hourglass aria-hidden className="text-muted-foreground -ml-0.5 size-2.5 shrink-0" data-map-queued-mark={node.key} /> : null}
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" style={{ lineHeight: 1.15 }} data-map-name>
            {node.name}
          </span>
        </>
      ) : (
        <>
          <span className={`w-full font-medium [overflow-wrap:anywhere] ${step === 'compact' ? 'truncate' : 'line-clamp-2'}`} style={{ fontSize: text.name, lineHeight: 1.25 }} data-map-name>
            {node.name}
          </span>
          {node.summary ? (
            <span className="text-muted-foreground w-full truncate" style={{ fontSize: text.small, lineHeight: 1.25 }} data-map-summary={node.key}>
              {node.summary}
            </span>
          ) : null}
        </>
      )}
    </button>
  )
  /* The tooltip of the name: at minimal the whole sentence (its kehikko's name among it) and what it lacks; otherwise the name and summary, which the node may cut. */
  const tipSaid = step === 'minimal' ? minimalSaid : [node.summary ? `${node.name}: ${node.summary}` : node.name, ...ran].join('. ')
  /* "No summary": a press opens the menu at its Summary editor. */
  const describe = () => {
    setStart('summary')
    setOpen(true)
  }
  return (
    /* `pointer-events-auto`: React Flow gives a node that is neither selectable nor draggable none, which left its
       buttons and menu unpressable with a pointer (the shots found it; a test DOM does no hit-testing). */
    <div
      className={`${node.linked ? LINKED_CLASS : 'bg-card text-card-foreground'} pointer-events-auto relative flex size-full min-w-0 shadow-xs ${STEP_CLASS[step]} ${toneClass(tone, stillMotion())}`}
      style={{ fontSize: text.small }}
      data-map-node={node.key}
      data-state={node.state}
      data-map-tone={tone ?? undefined}
      data-map-linked-node={node.linked ? '' : undefined}
    >
      <Handle type="target" position={across ? Position.Left : Position.Top} className={step === 'minimal' ? SMALL_HANDLE : HANDLE} />
      {/* A linked space's marker: in its top corner at every step, the one marker that never drops (`LinkedMark`). */}
      <LinkedMark node={node} className={step === 'minimal' ? 'absolute -top-2 -right-2 z-10 size-4 p-0.5' : 'absolute top-1 right-1 z-10 size-4 p-0.5'} />
      <DropdownMenu
        open={open}
        onOpenChange={(now) => {
          /* Opened from its name (a press or the keyboard): its tiles. Only "No summary" opens the editor. */
          if (now) setStart(null)
          setOpen(now)
        }}
        modal={false}
      >
        <Tooltip open={!open && tip} onOpenChange={setTip}>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-node-tip={node.key}>
            {tipSaid}
          </TooltipContent>
        </Tooltip>
        <NodeMenuContent node={node} siblings={siblings} waiting={waiting} start={start} onClose={() => setOpen(false)} />
      </DropdownMenu>
      {step !== 'minimal' && !node.summary ? <NoSummary node={node} onPress={describe} size={text.small} /> : null}
      {step === 'full' ? <KehikkoChip node={node} /> : null}
      {step === 'full' ? <QueuedMark node={node} /> : null}
      {step === 'full' && under ? (
        <p className="text-muted-foreground truncate leading-tight" title={`Sub-spaces: ${under}`} data-map-under={node.key}>
          {under}
        </p>
      ) : null}
      {step === 'full' ? <HeldChips node={node} /> : null}
      {step === 'full' ? (
        <div className="mt-auto flex min-w-0 items-center gap-1" data-map-footer={node.key}>
          <StateBadge node={node} waiting={waiting} />
          <NodeButtons node={node} waiting={waiting} />
        </div>
      ) : null}
      {step === 'compact' ? (
        /* No room for a line of its own (`SIZE`): the kehikko chip leads the bottom row, and is what gives way. */
        /* As tall as a button with none in it, so the row stands at the same height on every node. */
        <div className="mt-auto flex min-h-6 min-w-0 items-center gap-1">
          <KehikkoChip node={node} />
          <HeldCount node={node} />
          <QueuedMark node={node} short />
          <div className="ml-auto shrink-0">
            <NodeButtons node={node} waiting={waiting} />
          </div>
        </div>
      ) : null}
      <Handle type="source" position={across ? Position.Right : Position.Bottom} className={step === 'minimal' ? SMALL_HANDLE : HANDLE} />
    </div>
  )
})

/** A node's box at each step: a card with room inside at full and compact, a small tile with a thicker border at minimal. */
const STEP_CLASS: Record<Step, string> = {
  full: 'flex-col gap-1 overflow-hidden rounded-md border px-2.5 py-2',
  compact: 'flex-col overflow-hidden rounded-md border px-2 py-0.5',
  minimal: 'items-center overflow-hidden rounded-sm border-2',
}

/**
 * A handle: a small dot on the node's edge, with a 24-pixel area around it to grab (WCAG 2.2, 2.5.8 Target Size), which
 * reaches no further into the gap than a line's mark leaves free. Smaller on a minimal tile, so it does not hide it.
 */
const HANDLE = "size-3! rounded-full border-2 border-card before:absolute before:-inset-1.5 before:content-['']"
const SMALL_HANDLE = "size-1.5! rounded-full border border-card before:absolute before:-inset-2 before:content-['']"

/** The dash of each kind of line: solid for waits for, dashed for shares work, dotted for one set inside the two. */
export function dashOf(edge: Pick<FlowEdge, 'kind' | 'carried'>): string | undefined {
  if (edge.carried) return '1 5'
  return edge.kind === 'shares' ? '6 4' : undefined
}

/** A waits-for line's stroke and arrowhead in each state (`edgeFlow`), in the theme's tokens; the legend draws the same. */
export const FLOW_STROKE: Record<EdgeFlow, { line: string; head: string }> = {
  blocking: { line: 'stroke-destructive', head: 'fill-destructive' },
  cleared: { line: 'stroke-success', head: 'fill-success' },
}

/** How wide a line is to the pointer: an invisible stroke this wide over it, so it is easy to hover and click. */
const HIT = 20

/**
 * A line on the canvas, where the layout runs it, with no words at rest: its dash says its kind and its arrow its
 * direction. A waits-for line is red while the space waited for is not done, with an X at its middle, and green once
 * it is, with a dash running along it toward the waiting space (still for reduced motion). At its middle, a small
 * round button: the icons of what it marks (`edgeMark`, and the X), and nothing to see when there is nothing to mark
 * until it has keyboard focus. Hovering the line or the button, or focusing the button, shows its words in a tooltip
 * (`edgeTold`, which is also the button's accessible name); a click on either, or Enter, opens its menu.
 */
const LinkEdgeView = memo(function LinkEdgeView({ id, data }: EdgeProps<LinkFlowEdge>) {
  const acts = useActs()
  const line = useContext(Lines)
  const [tip, setTip] = useState(false)
  const arrow = `map-arrow-${useId().replace(/:/g, '')}`
  if (!data) return null
  const { edge, path, mid, flow, step } = data
  const told = edgeTold(edge, acts.names, flow)
  const mark = edgeMark(edge)
  /* A minimal Map has no room for marks: its lines' colours and dashes stay, their words are the tooltip and the button's name. */
  const Mark = mark && step !== 'minimal' ? MARK_ICON[mark] : undefined
  const marked = (flow === 'blocking' && step !== 'minimal') || Mark !== undefined
  const hovered = line.hover === id
  const menuOpen = line.open === id
  const stroke = flow ? FLOW_STROKE[flow] : edge.kind === 'blocks' ? { line: 'stroke-foreground/70', head: 'fill-foreground' } : { line: 'stroke-muted-foreground', head: '' }
  return (
    <>
      {/* A waits-for line's arrow, defined inside the line's own group: no other element on the canvas for it. */}
      {edge.kind === 'blocks' ? (
        <defs>
          <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" className={stroke.head} />
          </marker>
        </defs>
      ) : null}
      <BaseEdge
        path={path}
        markerEnd={edge.kind === 'blocks' ? `url(#${arrow})` : undefined}
        interactionWidth={HIT}
        className={stroke.line}
        style={{ strokeWidth: hovered || menuOpen ? 2.5 : 1.5, strokeDasharray: dashOf(edge), strokeLinecap: edge.carried ? 'round' : undefined }}
        data-map-line={edge.key}
        data-map-line-kind={edge.kind}
        data-map-line-flow={flow ?? undefined}
      />
      {flow === 'cleared' && !stillMotion() ? <path d={path} className="map-stream stroke-success" strokeWidth={2.5} data-map-stream={edge.key} /> : null}
      <EdgeLabelRenderer>
        <div className="nodrag nopan pointer-events-auto absolute" style={{ transform: `translate(-50%, -50%) translate(${mid.x}px, ${mid.y}px)` }} data-map-mid={edge.key}>
          <DropdownMenu open={menuOpen} onOpenChange={(open) => line.set(open ? id : null)} modal={false}>
            <Tooltip open={!menuOpen && (tip || hovered)} onOpenChange={setTip}>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={`focus-visible:ring-ring flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-full px-0.5 outline-none focus-visible:ring-2 ${marked ? 'bg-background hover:bg-accent border' : 'focus-visible:bg-background opacity-0 focus-visible:border focus-visible:opacity-100'}`}
                    aria-label={told}
                    data-map-edge={edge.key}
                    data-map-edge-kind={edge.kind}
                    data-map-mark={mark ?? undefined}
                  >
                    {flow === 'blocking' && marked ? <X aria-hidden className="text-destructive size-3" data-map-blocked-mark /> : null}
                    {Mark ? <Mark aria-hidden className="size-3" /> : null}
                  </button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-edge-tip={edge.key}>
                {told}
              </TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="center" data-map-edge-menu={edge.key}>
              <EdgeMenuItems edge={edge} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </EdgeLabelRenderer>
    </>
  )
})

/**
 * An empty column's drop hint: plain words on the flow's background, no box around them (only nodes and the floating
 * buttons are framed); on a minimal Map, no room for words, so nothing to see.
 */
function HintNodeView({ data }: NodeProps<HintFlowNode>) {
  return (
    <p
      className="text-muted-foreground flex h-full items-center justify-center overflow-hidden p-1 text-center leading-tight"
      style={{ fontSize: TEXT[data.step].small }}
      aria-label={HINT_SAID}
      data-map-column-hint={data.column}
    >
      {data.step === 'minimal' ? null : HINT_SAID}
    </p>
  )
}

const HINT_SAID = 'Drag a sub-space here, or use its menu.'

const NODE_TYPES: NodeTypes = { space: SpaceNodeView as NodeTypes[string], hint: HintNodeView as NodeTypes[string] }
const EDGE_TYPES: EdgeTypes = { link: LinkEdgeView as EdgeTypes[string] }
