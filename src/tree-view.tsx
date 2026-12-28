import { fitTree } from '@/tree-fit'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { toneClass } from '@/parts'
import { badgeOf, nodeTone, ROOT_NAME, type MapNode } from '@/map'
import type { Showing } from '@/header'

interface Props {
  here: MapNode | null
  roots: MapNode[]
  showing: Showing
  open(node: MapNode): void
}

export function TreeView({ here, roots, showing, open }: Props) {
  const [folded, setFolded] = useState(new Set<string>())
  const viewport = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = viewport.current!
    const observer = new ResizeObserver(() => fitTree(box))
    observer.observe(box)
    box.querySelectorAll('li > div').forEach(row => observer.observe(row))
    fitTree(box)
    return () => observer.disconnect()
  }, [here, roots, showing, folded])

  // Keep the path to unfinished descendants even through a completed parent.
  function visible(nodes: MapNode[]): MapNode[] {
    if (showing === 'all') return nodes
    return nodes.flatMap(node => {
      const children = visible(node.children)
      return children.length || badgeOf(node).kind !== 'done' ? [{ ...node, children }] : []
    })
  }

  function branch(node: MapNode | null, children: MapNode[], current = false): ReactNode {
    const name = node?.name ?? ROOT_NAME
    const key = node?.key ?? ''
    const expanded = !folded.has(key)
    const Arrow = expanded ? ChevronDown : ChevronRight
    const badge = node && badgeOf(node)
    return (
      <li key={key}>
        <div className={`flex h-9 w-max items-center gap-1 rounded-md border bg-background pr-2 hover:bg-muted ${node ? toneClass(nodeTone(node, []), true) : ""}`}>
          {children.length ? (
            <button type="button" className="grid size-7 place-items-center rounded hover:bg-accent"
              aria-expanded={expanded} aria-label={name} title={expanded ? "Collapse" : "Expand"}
              onClick={() => setFolded(previous => {
                const next = new Set(previous)
                if (expanded) next.add(key)
                else next.delete(key)
                return next
              })}>
              <Arrow aria-hidden className="size-4" />
            </button>
          ) : <span className="w-1" />}
          {current ? <strong>{name}</strong> : node && (
            <button type="button" className="rounded px-1 py-1 font-medium hover:underline"
              title={node.summary ?? name} aria-label={`Open ${name}`} onClick={() => open(node)}>{name}</button>
          )}
          {badge && <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs" title={badge.title}>{badge.label}</span>}
        </div>
        {expanded && children.length > 0 && <ul>{children.map(child => branch(child, child.children))}</ul>}
      </li>
    )
  }

  return (
    <div ref={viewport} className="min-h-0 flex-1 overflow-auto p-2 text-sm" data-map-tree>
      <ul className="w-max whitespace-nowrap">{branch(here, visible(here?.children ?? roots), true)}</ul>
    </div>
  )
}
