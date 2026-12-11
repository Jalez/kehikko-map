import { useMemo, useState } from 'react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { edgeSaid, flowOrder, neighboursOf, nodeSaid, nodeTone, subStatesSaid, waitingFor, type FlowEdge, type MapNode } from '@/map'
import { NoSummary, NodeMenuContent } from '@/node-menu'
import type { Page } from '@/tiles'
import { runsSaid } from '@/runs'
import { EdgeMenuItems, EdgeTagWords, HeldChips, KehikkoChip, LINKED_CLASS, LinkedMark, NodeButtons, QueuedMark, StateBadge, stillMotion, toneClass, useActs } from '@/parts'
import { AddSection, SectionHead } from '@/section-head'
import { columnSaid, columnsOf } from '@/sections'

/**
 * The same Map as an ordered list, first to last in the order of its chain: the person's pick, for the keyboard and a
 * screen reader. No frame around it, as around the canvas: only each sub-space is a card. Each sub-space says in words what the canvas draws — what it waits for and what it
 * shares work with, each line a button to that line's menu — and offers the same name menu and buttons as its node.
 * In a space with sections, one group per section, as the canvas has one column each, with the same header and menu.
 */
export function ListView({ nodes, edges }: { nodes: readonly MapNode[]; edges: readonly FlowEdge[] }) {
  const acts = useActs()
  const order = useMemo(() => flowOrder(nodes, edges).map((one) => one.node), [nodes, edges])
  const columns = useMemo(() => columnsOf(order, acts.sections), [order, acts.sections])
  const list = (shown: readonly MapNode[], label: string) => (
    <ol className="flex min-w-0 flex-col gap-1.5" aria-label={label} data-map-list>
      {shown.map((node) => (
        <li key={node.key}>
          <ListItem node={node} nodes={nodes} edges={edges} siblings={order} />
        </li>
      ))}
    </ol>
  )
  if (!columns) {
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {list(order, 'Sub-spaces, first to last')}
        <AddSection />
      </div>
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-3" data-map-sections>
      {columns.map((column) => (
        <section key={column.key} className="flex min-w-0 flex-col gap-1.5" data-map-column={column.key}>
          <SectionHead column={column} />
          {column.nodes.length ? (
            list(column.nodes, `${columnSaid(column.section)}, first to last`)
          ) : (
            <p className="text-muted-foreground text-[11px]">No sub-spaces yet. A sub-space’s menu moves it here.</p>
          )}
        </section>
      ))}
    </div>
  )
}

function ListItem({ node, nodes, edges, siblings }: { node: MapNode; nodes: readonly MapNode[]; edges: readonly FlowEdge[]; siblings: readonly MapNode[] }) {
  const { lines } = neighboursOf(node, nodes, edges)
  const waiting = waitingFor(node, nodes, edges)
  const tone = nodeTone(node, waiting)
  const under = subStatesSaid(node)
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState<Page | null>(null)
  const acts = useActs()
  const ran = runsSaid(acts.runs.get(node.key), acts.names, Date.now())
  return (
    <div
      className={`${node.linked ? LINKED_CLASS : 'bg-card text-card-foreground'} relative flex min-w-0 flex-col gap-1 rounded-md border px-2 py-1.5 text-xs ${node.linked ? 'pr-7' : ''} ${toneClass(tone, stillMotion())}`}
      data-map-node={node.key}
      data-state={node.state}
      data-map-tone={tone ?? undefined}
      data-map-linked-node={node.linked ? '' : undefined}
    >
      <LinkedMark node={node} className="absolute top-1.5 right-1.5 size-5 p-1" />
      <DropdownMenu
        open={open}
        onOpenChange={(now) => {
          if (now) setStart(null)
          setOpen(now)
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="focus-visible:ring-ring flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-sm text-left outline-none focus-visible:ring-2"
            aria-label={`${[nodeSaid(node, waiting), ...ran].join('. ')}. Opens its menu.`}
            data-map-open-menu={node.key}
          >
            <span className="min-w-0 grow basis-auto break-words text-sm font-medium" data-map-name>
              {node.name}
            </span>
            {node.summary ? (
              <span className="text-muted-foreground basis-full break-words" data-map-summary={node.key}>
                {node.summary}
              </span>
            ) : null}
            <StateBadge node={node} waiting={waiting} />
          </button>
        </DropdownMenuTrigger>
        <NodeMenuContent node={node} siblings={siblings} waiting={waiting} start={start} onClose={() => setOpen(false)} />
      </DropdownMenu>
      {node.summary ? null : (
        <NoSummary
          node={node}
          size={12}
          onPress={() => {
            setStart('summary')
            setOpen(true)
          }}
        />
      )}
      <KehikkoChip node={node} />
      <QueuedMark node={node} />
      {lines.length ? (
        <ul className="flex min-w-0 flex-col items-start gap-0.5" aria-label={`Links of ${node.name}`}>
          {lines.map((edge) => (
            <li key={edge.key} className="max-w-full">
              <LineButton edge={edge} />
            </li>
          ))}
        </ul>
      ) : null}
      {under ? (
        <p className="text-muted-foreground text-[11px] leading-snug" data-map-under={node.key}>
          Sub-spaces: {under}
        </p>
      ) : null}
      <HeldChips node={node} />
      <NodeButtons node={node} waiting={waiting} />
    </div>
  )
}

/** One line in words, its tags beside it: the button that opens the line's menu. */
function LineButton({ edge }: { edge: FlowEdge }) {
  const acts = useActs()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="hover:bg-accent focus-visible:ring-ring text-muted-foreground flex max-w-full min-w-0 flex-wrap items-center gap-1 rounded-sm px-0.5 text-left text-[11px] leading-snug outline-none focus-visible:ring-2"
          data-map-edge={edge.key}
          data-map-edge-kind={edge.kind}
        >
          <EdgeTagWords edge={edge} />
          <span className="min-w-0 break-words">{edgeSaid(edge, acts.names)}</span>
          {edge.why && !edge.carried ? <span className="min-w-0 break-words">— {edge.why}</span> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" data-map-edge-menu={edge.key}>
        <EdgeMenuItems edge={edge} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
