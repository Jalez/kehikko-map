import { Activity, Columns3, Ellipsis, Hourglass } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'

import { Button, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { MapNode } from '@/map'
import { TIP, TIP_EDGE, useActs } from '@/parts'
import { runsUnder, sectionRunsSaid } from '@/runs'
import { columnSaid, columnTold, moveChoices, nameRefusedSaid, sectionCall, sectionName, type Column } from '@/sections'

/**
 * A column's header, the same on the canvas and in the list: its section's name, renamed in place (a double click on
 * it, or Rename in its menu: Enter keeps, Escape leaves it), and its menu — rename, move left or right, add a section
 * after it, remove it. The column of the sub-spaces in no section offers only adding one. Every edit is one
 * `spaces.sections` call on the person's press; the Map draws what the host then says.
 */
export function SectionHead({ column, className = '' }: { column: Pick<Column, 'key' | 'section' | 'nodes'>; className?: string }) {
  const acts = useActs()
  const [editing, setEditing] = useState<'rename' | 'add' | null>(null)
  const [open, setOpen] = useState(false)
  /* An item that opens an input: the menu's closing leaves focus to the input instead of taking it back to the trigger. */
  const typing = useRef(false)
  const type = (what: 'rename' | 'add') => {
    typing.current = true
    setEditing(what)
  }
  const section = column.section
  const moves = section ? moveChoices(acts.sections, section.id) : {}
  const done = (name: string | null) => {
    setEditing(null)
    if (name === null) return
    if (editing === 'rename' && section && name !== section.name) acts.section(sectionCall.rename(acts.at, section.id, name))
    if (editing === 'add') acts.section(sectionCall.add(acts.at, name, section ? section.id : null))
  }
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`} data-map-column-head={column.key} aria-label={columnTold(column)} role="group">
      <div className="flex min-w-0 items-center gap-1 border-b pb-1">
        {editing === 'rename' && section ? (
          <SectionNameInput initial={section.name} label={`Rename ${section.name}`} onDone={done} />
        ) : (
          /* Cut to the column's width when the Map squeezes; whole in its tooltip. */
          <Tooltip>
            <TooltipTrigger asChild>
              <h3
                className={`min-w-0 grow truncate text-xs font-medium ${section ? '' : 'text-muted-foreground font-normal'}`}
                onDoubleClick={section ? () => setEditing('rename') : undefined}
                data-map-column-name
              >
                {columnSaid(section)}
              </h3>
            </TooltipTrigger>
            <TooltipContent className={TIP} collisionPadding={TIP_EDGE}>{columnSaid(section)}</TooltipContent>
          </Tooltip>
        )}
        <SectionRuns nodes={column.nodes} />
        <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="nodrag nopan size-6 shrink-0" aria-label={`What you can do with ${columnSaid(section)}`} data-map-column-menu={column.key}>
                  <Ellipsis aria-hidden className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>{section ? `${section.name}: rename, move, add or remove` : 'Add a section'}</TooltipContent>
          </Tooltip>
          <DropdownMenuContent
            align="end"
            data-map-column-items={column.key}
            onCloseAutoFocus={(event) => {
              if (typing.current) event.preventDefault()
              typing.current = false
            }}
          >
            {section ? (
              <>
                <DropdownMenuItem data-map-section-act="rename" onSelect={() => type('rename')}>
                  Rename
                </DropdownMenuItem>
                {moves.left !== undefined ? (
                  <DropdownMenuItem data-map-section-act="left" onSelect={() => acts.section(sectionCall.move(acts.at, section.id, moves.left!))}>
                    Move left
                  </DropdownMenuItem>
                ) : null}
                {moves.right !== undefined ? (
                  <DropdownMenuItem data-map-section-act="right" onSelect={() => acts.section(sectionCall.move(acts.at, section.id, moves.right!))}>
                    Move right
                  </DropdownMenuItem>
                ) : null}
              </>
            ) : null}
            <DropdownMenuItem data-map-section-act="add" onSelect={() => type('add')}>
              {section ? 'Add a section after it' : 'Add a section'}
            </DropdownMenuItem>
            {section ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem data-map-section-act="remove" onSelect={() => acts.section(sectionCall.remove(acts.at, section.id))}>
                  {column.nodes.length ? `Remove ${section.name}; its sub-spaces stay, in no section` : `Remove ${section.name}`}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {editing === 'add' ? <SectionNameInput initial="" label="The new section’s name" onDone={done} /> : null}
    </div>
  )
}

/**
 * How many runs work and wait in a section's sub-spaces, at any depth (`runsUnder`, 2.161.0), in its heading's row so
 * the column needs no taller head: an icon and a number each, the words ("2 running · 1 waiting") its tooltip and its
 * accessible name. Nothing when nothing runs or waits there.
 */
function SectionRuns({ nodes }: { nodes: readonly MapNode[] }) {
  const acts = useActs()
  const count = runsUnder(nodes, acts.runs)
  const said = sectionRunsSaid(count)
  if (!said) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" tabIndex={0} aria-label={said} className="text-muted-foreground focus-visible:ring-ring inline-flex shrink-0 items-center gap-1.5 rounded-sm text-[11px] tabular-nums outline-none focus-visible:ring-2" data-map-section-runs={said}>
          {count.running ? (
            <span className="inline-flex items-center gap-0.5">
              <Activity aria-hidden className="size-3" />
              {count.running}
            </span>
          ) : null}
          {count.waiting ? (
            <span className="inline-flex items-center gap-0.5">
              <Hourglass aria-hidden className="size-3" />
              {count.waiting}
            </span>
          ) : null}
        </span>
      </TooltipTrigger>
      <TooltipContent className={TIP} collisionPadding={TIP_EDGE}>{said}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Where a section's name is typed, in place: Enter keeps it, Escape leaves it as it was, and leaving the field keeps
 * a changed name. A name it cannot take (empty, too long) says why under it and stays open.
 */
function SectionNameInput({ initial, label, onDone }: { initial: string; label: string; onDone(name: string | null): void }) {
  const [typed, setTyped] = useState(initial)
  const [refused, setRefused] = useState('')
  const keep = () => {
    const name = sectionName(typed)
    if (name === null) return setRefused(nameRefusedSaid(typed))
    onDone(name)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation()
    if (event.key === 'Enter') keep()
    if (event.key === 'Escape') onDone(null)
  }
  return (
    <div className="flex min-w-0 grow flex-col gap-0.5">
      <Input
        autoFocus
        value={typed}
        aria-label={label}
        aria-invalid={refused ? true : undefined}
        className="nodrag nopan h-6 px-1.5 text-xs md:text-xs"
        onChange={(event) => (setTyped(event.target.value), setRefused(''))}
        onKeyDown={onKeyDown}
        onBlur={() => (typed.trim() && typed !== initial ? keep() : onDone(null))}
        data-map-section-input
      />
      {refused ? (
        <p role="alert" className="text-destructive text-[11px]">
          {refused}
        </p>
      ) : null}
    </div>
  )
}

/** Add the first section of the space shown, from the canvas's toolbar or under the list: a labelled button, then its name in place. */
export function AddSection({ icon = false }: { icon?: boolean }) {
  const acts = useActs()
  const [adding, setAdding] = useState(false)
  const done = (name: string | null) => {
    setAdding(false)
    if (name !== null) acts.section(sectionCall.add(acts.at, name))
  }
  if (adding) return <SectionNameInput initial="" label="The new section’s name" onDone={done} />
  const button = (
    <Button variant="outline" size={icon ? 'icon' : 'sm'} className={icon ? 'bg-background size-7' : 'h-7 self-start text-xs'} aria-label="Add a section" data-map-add-section onClick={() => setAdding(true)}>
      <Columns3 aria-hidden className="size-3.5" />
      {icon ? null : 'Add a section'}
    </Button>
  )
  if (!icon) return button
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="left">Add a section: sub-spaces grouped in columns</TooltipContent>
    </Tooltip>
  )
}
