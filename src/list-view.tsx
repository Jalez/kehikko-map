import { useMemo, useState } from 'react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { edgeSaid, flowOrder, neighboursOf, nodeSaid, subStatesSaid, type FlowEdge, type MapNode } from '@/map'
import { EdgeMenuItems, EdgeTagWords, HeldChips, NodeButtons, NodeMenuItems, StateBadge, useActs } from '@/parts'

/**
 * The same Map as an ordered list, first to last in the order of its chain: the view for a narrow container, the
 * keyboard and a screen reader. Each sub-space says in words what the canvas draws — what it waits for and what it
 * shares work with, each line a button to that line's menu — and offers the same name menu and buttons as its node.
 */
export function ListView({ nodes, edges }: { nodes: readonly MapNode[]; edges: readonly FlowEdge[] }) {
  const order = useMemo(() => flowOrder(nodes, edges).map((one) => one.node), [nodes, edges])
  return (
    <ol className="flex min-w-0 flex-col gap-1.5" aria-label="Sub-spaces, first to last" data-map-list>
      {order.map((node) => (
        <li key={node.key}>
          <ListItem node={node} nodes={nodes} edges={edges} siblings={order} />
        </li>
      ))}
    </ol>
  )
}

function ListItem({ node, nodes, edges, siblings }: { node: MapNode; nodes: readonly MapNode[]; edges: readonly FlowEdge[]; siblings: readonly MapNode[] }) {
  const { after, lines } = neighboursOf(node, nodes, edges)
  const under = subStatesSaid(node)
  const [open, setOpen] = useState(false)
  return (
    <div className="bg-card text-card-foreground flex min-w-0 flex-col gap-1 rounded-md border px-2 py-1.5" data-map-node={node.key} data-state={node.state}>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="focus-visible:ring-ring flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-sm text-left outline-none focus-visible:ring-2"
            aria-label={`${nodeSaid(node, after)}. Opens its menu.`}
            data-map-open-menu={node.key}
          >
            <span className="min-w-0 grow basis-auto break-words text-xs font-medium" data-map-name>
              {node.name}
            </span>
            <StateBadge node={node} after={after} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" data-map-node-menu={node.key}>
          <NodeMenuItems node={node} siblings={siblings} />
        </DropdownMenuContent>
      </DropdownMenu>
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
      <NodeButtons node={node} />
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
