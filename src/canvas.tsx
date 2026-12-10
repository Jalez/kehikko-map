import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ViewportPortal,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeProps,
  type EdgeTypes,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react'
import { Maximize, Minus, Plus, X } from 'lucide-react'
import { createContext, memo, useContext, useId, useMemo, useState } from 'react'

import { Button, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { COLUMN, FIT_ROOM, NODE, READABLE_ZOOM, columnAt, columnsLayoutOf, layoutOf, type Direction, type Point } from '@/layout'
import { connectChoices, edgeFlow, edgeMark, edgeTold, flowOrder, nodeSaid, nodeTone, subStatesSaid, waitingFor, type EdgeFlow, type FlowEdge, type MapNode } from '@/map'
import { EdgeMenuItems, HeldChips, MARK_ICON, NodeButtons, NodeMenuItems, StateBadge, stillMotion, toneClass, useActs } from '@/parts'
import { AddSection, SectionHead } from '@/section-head'
import { columnsOf, sectionCall } from '@/sections'

/**
 * One space's Map as a flow canvas (React Flow): its sub-spaces as nodes where `layout.ts` puts them, every line
 * between two shown ones drawn, its style saying what it is — a blocks line solid with an arrow to the one that waits,
 * a shares line dashed with none, a line set inside the two dotted — and no words on it at rest: who waits for whom,
 * the why and the rest are its tooltip, its menu and its accessible name (`LinkEdgeView`). A waits-for line is red
 * with an X while the space waited for is not done and green with a running dash once it is; a small icon at a line's
 * middle marks what asks the person for something (an agent's link to keep). A node's border says where it stands
 * (green ready, blue working with a sweep round it, red blocked beside its lock). Nothing is a colour alone.
 *
 * The person links two spaces by dragging from one node's handle to another's (or clicking one handle, then the
 * other), then picks the kind in a small menu; a line's own menu (a click on it or its mark) keeps or takes back an
 * agent's line. A node's name opens its menu (Enter, or a click); a double click goes into it. Nodes are tabbed
 * through in the order of their chain. In a space with sections, each is a column with its header (`SectionHead`), and
 * dragging a node into another column puts it in that section (its menu does the same). The canvas fits the whole Map once, when a space is shown, and never moves
 * again on its own: zoom, pan and Fit are the person's.
 */

type SpaceData = { node: MapNode; waiting: MapNode[]; siblings: MapNode[]; direction: Direction }
type SpaceFlowNode = Node<SpaceData, 'space'>
/** An empty section's drop hint: a node, so that a fit (the first one, and Fit) takes in every column. */
type HintFlowNode = Node<{ column: string }, 'hint'>
type LinkData = { edge: FlowEdge; path: string; mid: Point; flow: EdgeFlow | null }
type LinkFlowEdge = Edge<LinkData, 'link'>

/**
 * Which line's menu is open (set by a click on the line itself as well as on its mark), and which line the pointer is
 * over (its tooltip shows then, from anywhere along it).
 */
const Lines = createContext<{ open: string | null; set(key: string | null): void; hover: string | null }>({ open: null, set: () => {}, hover: null })

/** How far a fit leaves room around the Map, and how far it may zoom: never past 1, never so far out that a node cannot be read. */
export const FIT = { padding: FIT_ROOM / 2, maxZoom: 1, minZoom: READABLE_ZOOM } as const

/** What the canvas's controls and handles say to a screen reader (React Flow's own words, made ours). */
const ARIA = {
  'handle.ariaLabel': 'Drag to another space to link them',
  'edge.a11yDescription.default': 'A link between two sub-spaces. The button at its middle says what it is and opens what you can do with it.',
  'node.a11yDescription.default': 'A sub-space. Its name opens its menu.',
} as const

export function FlowCanvas({
  nodes,
  edges,
  direction,
  theme,
}: {
  /** The sub-spaces shown, and the lines between them (`drawnEdges`). */
  nodes: readonly MapNode[]
  edges: readonly FlowEdge[]
  direction: Direction
  theme: 'light' | 'dark'
}) {
  const acts = useActs()
  const [open, setOpen] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [pending, setPending] = useState<{ from: MapNode; to: MapNode } | null>(null)

  /* The chain's order is the tab order; the layout keeps it among equals. In a space with sections, one column each. */
  const order = useMemo(() => flowOrder(nodes, edges).map((one) => one.node), [nodes, edges])
  const columns = useMemo(() => columnsOf(order, acts.sections), [order, acts.sections])
  const flows: Direction = columns ? 'TB' : direction
  const layout = useMemo(() => {
    return columns ? columnsLayoutOf(columns, edges) : { ...layoutOf(order, edges, direction), columns: [] }
  }, [order, columns, edges, direction])
  /* A node being dragged to another column: where the pointer has it, until it is let go and goes back to the layout. */
  const [dragged, setDragged] = useState<{ key: string; at: Point } | null>(null)
  const hints = useMemo<HintFlowNode[]>(
    () =>
      layout.columns.flatMap((column) =>
        columns?.find((one) => one.key === column.key)?.nodes.length === 0
          ? [{ id: `hint:${column.key}`, type: 'hint' as const, position: { x: column.x, y: COLUMN.head }, width: column.width, height: NODE.height, draggable: false, connectable: false, selectable: false, focusable: false, data: { column: column.key } }]
          : [],
      ),
    [layout, columns],
  )
  const flowNodes = useMemo<(SpaceFlowNode | HintFlowNode)[]>(
    () => [
      ...hints,
      ...order.map((node): SpaceFlowNode => {
        const at = dragged?.key === node.key ? dragged.at : layout.nodes.get(node.key)!
        return {
          id: node.key,
          type: 'space',
          position: at,
          width: NODE.width,
          height: NODE.height,
          draggable: columns !== null,
          selectable: false,
          focusable: false,
          /* Fixed handles, so the lines are drawn without measuring the nodes. */
          handles: handlesFor(flows),
          data: { node, waiting: waitingFor(node, nodes, edges), siblings: order, direction: flows },
        }
      }),
    ],
    [hints, order, layout, flows, columns, dragged, nodes, edges],
  )
  const onNodeDrag = (_event: unknown, flowNode: SpaceFlowNode | HintFlowNode) => setDragged({ key: flowNode.id, at: flowNode.position })
  /* Let go over another column: the sub-space is put in that section (`spaces.sections` place); the Map redraws from what the host says. */
  const onNodeDragStop = (_event: unknown, flowNode: SpaceFlowNode | HintFlowNode) => {
    setDragged(null)
    if (flowNode.type !== 'space') return
    const column = columns && columnAt(layout.columns, flowNode.position.x + NODE.width / 2)
    const section = column ? (columns.find((one) => one.key === column)?.section?.id ?? null) : undefined
    if (section !== undefined && section !== flowNode.data.node.section) acts.section(sectionCall.place(flowNode.data.node, section))
  }
  const byKey = useMemo(() => new Map(nodes.map((node) => [node.key, node])), [nodes])
  const flowEdges = useMemo<LinkFlowEdge[]>(
    () =>
      edges.flatMap((edge) => {
        const line = layout.lines.get(edge.key)
        if (!line) return []
        return [{ id: edge.key, type: 'link', source: edge.from, target: edge.to, focusable: false, selectable: false, data: { edge, path: line.path, mid: line.mid, flow: edgeFlow(edge, byKey) } }]
      }),
    [edges, layout, byKey],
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
      <div className="relative h-full min-h-0 w-full" data-map-canvas data-map-direction={flows} data-map-columns={columns ? columns.length : undefined}>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          forceColorMode={theme}
          fitView
          fitViewOptions={FIT}
          /* Never move the person's view unasked: React Flow pans to a node when focus or a press reaches it. */
          autoPanOnNodeFocus={false}
          minZoom={0.25}
          maxZoom={2}
          /* Only in columns: dragging a node puts it in another section. Its buttons and name are `nodrag`. */
          nodesDraggable={columns !== null}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          nodesConnectable
          connectOnClick
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          isValidConnection={(connection) => connection.source !== connection.target}
          onConnect={onConnect}
          onEdgeClick={(_event, edge) => setOpen(edge.id)}
          onEdgeMouseEnter={(_event, edge) => setHover(edge.id)}
          onEdgeMouseLeave={() => setHover(null)}
          ariaLabelConfig={ARIA}
        >
          <ZoomControls adding={columns === null} />
          {columns ? (
            <ViewportPortal>
              {layout.columns.map((column) => {
                const one = columns.find((each) => each.key === column.key)!
                return (
                  <div key={column.key} className="pointer-events-auto absolute" style={{ transform: `translate(${column.x}px, 0px)`, width: column.width }} data-map-column={column.key}>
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
function handlesFor(direction: Direction) {
  const across = direction === 'LR'
  return [
    { type: 'target' as const, position: across ? Position.Left : Position.Top, x: across ? 0 : NODE.width / 2, y: across ? NODE.height / 2 : 0, width: 1, height: 1, id: null },
    { type: 'source' as const, position: across ? Position.Right : Position.Bottom, x: across ? NODE.width : NODE.width / 2, y: across ? NODE.height / 2 : NODE.height, width: 1, height: 1, id: null },
  ]
}

/**
 * Zoom in, zoom out and fit the whole Map: the person's own moves of the view, labelled, with a tooltip each. In a
 * space with no sections yet, Add a section under them (`adding`); once there are some, each column's menu adds more.
 */
function ZoomControls({ adding }: { adding: boolean }) {
  const flow = useReactFlow()
  const duration = stillMotion() ? 0 : 200
  const controls = [
    { key: 'in', label: 'Zoom in', Icon: Plus, run: () => void flow.zoomIn({ duration }) },
    { key: 'out', label: 'Zoom out', Icon: Minus, run: () => void flow.zoomOut({ duration }) },
    { key: 'fit', label: 'Fit the whole map', Icon: Maximize, run: () => void flow.fitView({ ...FIT, duration }) },
  ]
  return (
    <Panel position="top-right" className="m-1! flex flex-col gap-1" aria-label="Zoom" role="toolbar" aria-orientation="vertical">
      {controls.map(({ key, label, Icon, run }) => (
        <Tooltip key={key}>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="bg-background size-7" aria-label={label} data-map-zoom={key} onClick={run}>
              <Icon aria-hidden className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">{label}</TooltipContent>
        </Tooltip>
      ))}
      {adding ? <AddSection icon /> : null}
    </Panel>
  )
}

/**
 * A sub-space on the canvas: its name and labelled status (a button that opens its menu, or goes into it on a double
 * click), what is under it in one line, and its buttons; its border in its tone (`nodeTone`). Never what it waits for
 * in words: its lines draw that and its lock's tooltip says it. Fixed in size, so the layout needs no measuring.
 */
const SpaceNodeView = memo(function SpaceNodeView({ data }: NodeProps<SpaceFlowNode>) {
  const acts = useActs()
  const [open, setOpen] = useState(false)
  const { node, waiting, siblings, direction } = data
  const under = subStatesSaid(node)
  const across = direction === 'LR'
  const tone = nodeTone(node, waiting)
  return (
    /* `pointer-events-auto`: React Flow gives a node that is neither selectable nor draggable none, which left its
       buttons and menu unpressable with a pointer (the shots found it; a test DOM does no hit-testing). */
    <div
      className={`bg-card text-card-foreground pointer-events-auto flex size-full min-w-0 flex-col gap-1 rounded-md border px-2 py-1.5 shadow-xs ${toneClass(tone, stillMotion())}`}
      data-map-node={node.key}
      data-state={node.state}
      data-map-tone={tone ?? undefined}
    >
      <Handle type="target" position={across ? Position.Left : Position.Top} className={HANDLE} />
      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="nodrag nopan focus-visible:ring-ring flex min-w-0 flex-col items-start gap-1 rounded-sm text-left outline-none focus-visible:ring-2"
            aria-label={`${nodeSaid(node, waiting)}. Opens its menu${node.children.length ? '; a double click shows its sub-spaces' : ''}.`}
            data-map-open-menu={node.key}
            /* A press opens the menu on click, not on pointer down, so a double click can go into the space instead. */
            onPointerDown={(event) => event.preventDefault()}
            onClick={(event) => {
              if (event.detail === 2 && node.children.length) {
                setOpen(false)
                acts.into(node)
              } else setOpen(true)
            }}
          >
            <span className="line-clamp-2 w-full text-xs font-medium [overflow-wrap:anywhere]" title={node.name} data-map-name>
              {node.name}
            </span>
            <StateBadge node={node} waiting={waiting} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" data-map-node-menu={node.key}>
          <NodeMenuItems node={node} siblings={siblings} waiting={waiting} />
        </DropdownMenuContent>
      </DropdownMenu>
      {under ? (
        <p className="text-muted-foreground line-clamp-2 text-[11px] leading-snug" title={`Sub-spaces: ${under}`} data-map-under={node.key}>
          {under}
        </p>
      ) : null}
      <HeldChips node={node} />
      <div className="mt-auto">
        <NodeButtons node={node} waiting={waiting} />
      </div>
      <Handle type="source" position={across ? Position.Right : Position.Bottom} className={HANDLE} />
    </div>
  )
})

/** A handle: a small dot on the node's edge, with a 28-pixel area around it to grab (WCAG 2.2, 2.5.8 Target Size). */
const HANDLE = "size-3! rounded-full border-2 border-card before:absolute before:-inset-2 before:content-['']"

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
  const { edge, path, mid, flow } = data
  const told = edgeTold(edge, acts.names, flow)
  const mark = edgeMark(edge)
  const Mark = mark ? MARK_ICON[mark] : undefined
  const marked = flow === 'blocking' || Mark !== undefined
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
                    {flow === 'blocking' ? <X aria-hidden className="text-destructive size-3" data-map-blocked-mark /> : null}
                    {Mark ? <Mark aria-hidden className="size-3" /> : null}
                  </button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent className="max-w-64" data-map-edge-tip={edge.key}>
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

function HintNodeView({ data }: NodeProps<HintFlowNode>) {
  return (
    <p className="text-muted-foreground flex h-full items-center justify-center rounded-md border border-dashed p-2 text-center text-[11px]" data-map-column-hint={data.column}>
      Drag a sub-space here, or use its menu.
    </p>
  )
}

const NODE_TYPES: NodeTypes = { space: SpaceNodeView as NodeTypes[string], hint: HintNodeView as NodeTypes[string] }
const EDGE_TYPES: EdgeTypes = { link: LinkEdgeView as EdgeTypes[string] }
