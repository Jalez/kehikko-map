import {
  ArrowLeft,
  Ban,
  Box,
  Check,
  CircleX,
  Columns3,
  CornerRightDown,
  GitBranch,
  Handshake,
  Hourglass,
  LayoutGrid,
  Link2,
  PencilLine,
  Pin,
  Play,
  Square,
  Unlink,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { LIMITS } from 'kehikot-module-protocol'
import { Button, Textarea, Tooltip, TooltipContent, TooltipTrigger } from 'kehikot-module-protocol/client/ui'

import { DropdownMenuContent } from '@/components/ui/dropdown-menu'
import type { MapNode } from '@/map'
import { linkRowsOf, menuOf, picksOf, stepIn, summaryState, type Page, type Tile } from '@/tiles'
import { TIP, TIP_EDGE, useActs } from '@/parts'

/** Each tile's icon, by the start of its id. */
const ICON: Record<string, LucideIcon> = {
  open: LayoutGrid,
  start: Play,
  stop: Square,
  cancel: CircleX,
  into: CornerRightDown,
  summary: PencilLine,
  section: Columns3,
  waits: Hourglass,
  shares: Handshake,
  links: Link2,
  early: GitBranch,
  keep: Pin,
  unlink: Unlink,
  back: ArrowLeft,
  save: Check,
}
const iconOf = (id: string): LucideIcon => ICON[id.split(':')[0]!] ?? Box

const PAGE_TITLE: Record<Page, string> = { section: 'Section', waits: 'Waits for', shares: 'Shares', links: 'Links', summary: 'Summary' }

/** The tiles of one menu: one press each, wrapping into as many columns as fit. */
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1'

/**
 * A node's menu, as tiles (0.1.12): a square each, its icon above its one- or two-word title, grouped under Run, Space
 * and Links; the longer words are its tooltip. A tile that cannot be pressed now is dimmed and its tooltip says why. A
 * switch (Early start) is filled when on and a ring when off, and flips with one press, the menu staying open. Arrow
 * keys move between tiles (`stepIn`), Enter or Space presses one, Escape closes the menu and focus goes back to the
 * node. The rules are `node-menu.ts`; this draws them inside the node's own dropdown, which places it and closes it.
 */
export function NodeMenuContent(props: MenuProps) {
  const { node } = props
  return (
    <DropdownMenuContent
      align="start"
      role="dialog"
      aria-label={`${node.name}: what you can do`}
      className="max-h-(--radix-dropdown-menu-content-available-height) w-[min(17rem,calc(100vw-1rem))] overflow-y-auto p-2"
      data-map-node-menu={node.key}
    >
      <NodeMenu {...props} />
    </DropdownMenuContent>
  )
}

/** What a minimal tile's pen, and the tooltip on it, say of a space with no summary. */
export const NO_SUMMARY_SAID = 'No summary yet'

/**
 * "No summary", where a node with room shows its summary: muted and italic, the same size, and a press that opens the
 * node's menu at its Summary editor (`onPress`). A button, so the keyboard reaches it; `nodrag` so a press is not a drag.
 */
export function NoSummary({ node, onPress, size }: { node: MapNode; onPress: () => void; size: number }) {
  return (
    <button
      type="button"
      className="nodrag nopan text-muted-foreground focus-visible:ring-ring hover:text-foreground w-full truncate rounded-sm text-left italic outline-none focus-visible:ring-2"
      style={{ fontSize: size, lineHeight: 1.25 }}
      aria-label={`No summary. Say what ${node.name} provides`}
      data-map-no-summary={node.key}
      onClick={onPress}
    >
      No summary
    </button>
  )
}

const tilesIn = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[data-map-tile]')]
/** The first tile that can be pressed, past a page's Back; the first tile when none can. */
const firstTile = (root: HTMLElement): HTMLElement | undefined => {
  const tiles = tilesIn(root)
  return tiles.find((one) => one.getAttribute('aria-disabled') !== 'true' && one.getAttribute('data-map-tile') !== 'back') ?? tiles[0]
}

interface MenuProps {
  node: MapNode
  siblings: readonly MapNode[]
  waiting: readonly MapNode[]
  /** Close the menu after a press that did something: the dropdown then gives focus back to the node. */
  onClose: () => void
  /** The page it opens at (the node's "No summary" opens the Summary editor); its tiles when null or absent. */
  start?: Page | null
}

function NodeMenu({ node, siblings, waiting, onClose, start = null }: MenuProps) {
  const acts = useActs()
  const [page, setPage] = useState<Page | null>(start)
  const root = useRef<HTMLDivElement>(null)
  const queued = acts.runs.get(node.key)?.waiting ?? []
  const of = { started: acts.started(node), waiting, siblings, sections: acts.sections, edges: acts.edges, queued }
  /*
   * The menu opened, or a page of it: the first tile that can be pressed has focus (the summary's field on its page).
   * Before the dropdown's own focus, which leaves focus where it is when it is already inside.
   */
  useEffect(() => {
    const at = root.current
    if (at) (at.querySelector<HTMLElement>('[data-map-summary-field]') ?? firstTile(at))?.focus({ preventScroll: true })
  }, [page])
  const turn = setPage
  const done = (send: () => void) => {
    send()
    onClose()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tiles = root.current ? tilesIn(root.current) : []
    const from = tiles.indexOf(event.target as HTMLElement)
    if (from < 0) return
    const to = stepIn(
      tiles.map((one) => one.getBoundingClientRect()),
      from,
      event.key,
    )
    if (to === null) return
    /* Taken here, so the dropdown does not also act on the key (it looks for menu items, and there are none). */
    event.preventDefault()
    event.stopPropagation()
    tiles[to]?.focus({ preventScroll: true })
  }

  let body: ReactNode
  if (page === null) {
    body = menuOf(node, of).map((group) => (
      <section key={group.id} className="flex flex-col gap-1" aria-label={group.title} data-map-tile-group={group.id}>
        <h3 className="text-muted-foreground px-0.5 text-[11px] font-medium tracking-wide uppercase">{group.title}</h3>
        <div className={GRID}>
          {group.tiles.map((tile) => (
            <TileButton
              key={tile.id}
              tile={tile}
              onPress={() => {
                if (tile.page) return turn(tile.page)
                if (tile.id === 'into') return done(() => acts.into(node))
                if (tile.id === 'cancel' && queued[0]) return done(() => acts.unqueue(node, queued[0]!))
                if (tile.id === 'open' || tile.id === 'start' || tile.id === 'stop') done(() => acts.action(node, tile.id as 'open' | 'start' | 'stop'))
              }}
            />
          ))}
        </div>
      </section>
    ))
  } else if (page === 'links') {
    body = (
      <div className="flex flex-col gap-2">
        {linkRowsOf(node, acts.edges, acts.names).map((row) => (
          <section key={row.key} className="flex flex-col gap-1" aria-label={row.said} data-map-link-row={row.key}>
            <h3 className="text-muted-foreground px-0.5 text-xs">{row.said}</h3>
            <div className={GRID}>
              {row.tiles.map((tile) => (
                <TileButton key={tile.id} tile={tile} onPress={() => (tile.on === undefined ? done(() => acts.link(tile.call)) : acts.link(tile.call))} />
              ))}
            </div>
          </section>
        ))}
      </div>
    )
  } else if (page === 'summary') {
    body = <SummaryForm node={node} onSave={(summary) => done(() => acts.describe(node, summary))} />
  } else {
    const picks = picksOf(page, node, of)
    body = (
      <div className={GRID}>
        {picks.map((tile) => (
          <TileButton key={tile.id} tile={tile} onPress={() => done(() => ('link' in tile.call ? acts.link(tile.call.link) : acts.section(tile.call.section)))} />
        ))}
      </div>
    )
  }

  return (
    <div ref={root} className="flex flex-col gap-2" onKeyDown={onKeyDown} data-map-menu-page={page ?? 'main'}>
      <div className="flex min-w-0 items-center gap-1">
        {page ? <TileButton tile={{ id: 'back', title: 'Back', said: `Back to what you can do in ${node.name}`, off: null }} onPress={() => turn(null)} small /> : null}
        <p className="min-w-0 truncate text-sm font-medium">{page ? `${PAGE_TITLE[page]}: ${node.name}` : node.name}</p>
      </div>
      {body}
    </div>
  )
}

/**
 * One tile: a square button with its icon over its title, its longer words the tooltip. Off: dimmed, not pressable,
 * still reached by the keyboard so its tooltip can say why. A switch: `role="switch"`, filled when on, a ring when off.
 * The press shrinks it a little, unless the person asked for less motion. `small`: the Back tile in a page's heading.
 */
function TileButton({ tile, onPress, small = false }: { tile: Tile; onPress: () => void; small?: boolean }) {
  const Icon = iconOf(tile.id)
  const switched = tile.on !== undefined
  const look = switched
    ? tile.on
      ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
      : 'bg-transparent ring-2 ring-primary ring-inset'
    : 'bg-muted/50'
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          role={switched ? 'switch' : undefined}
          aria-checked={switched ? tile.on : undefined}
          aria-disabled={tile.off ? true : undefined}
          aria-label={tile.off ? `${tile.title}. ${tile.said}. ${tile.off}` : `${tile.title}. ${tile.said}`}
          data-map-tile={tile.id}
          className={`${small ? 'size-7 p-0' : 'aspect-square h-auto w-full min-w-0 flex-col gap-1 p-1 text-xs leading-tight font-medium whitespace-normal'} ${look} motion-safe:transition-transform motion-safe:active:scale-95 ${tile.off ? 'cursor-not-allowed opacity-50 motion-safe:active:scale-100' : ''}`}
          onClick={() => {
            if (!tile.off) onPress()
          }}
        >
          {tile.off && !small ? <Ban aria-hidden className="text-muted-foreground absolute size-3 translate-x-5 -translate-y-5" /> : null}
          <Icon aria-hidden className={small ? 'size-4' : 'size-5'} />
          {small ? null : <span className="line-clamp-2 max-w-full text-center [overflow-wrap:anywhere]">{tile.title}</span>}
        </Button>
      </TooltipTrigger>
      <TooltipContent className={TIP} collisionPadding={TIP_EDGE} data-map-tile-tip={tile.id}>
        {tile.off ? `${tile.said}. ${tile.off}` : tile.said}
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * The summary's page: what the space provides, in at most ten words (`spaces.describe`). It counts the words as they
 * are typed and says why a summary would not be taken (the protocol's own words, `summaryRefusal`) before it is sent;
 * Enter or Save sends it. A summary cannot be taken away, only changed, so empty is one that would not be taken.
 */
function SummaryForm({ node, onSave }: { node: MapNode; onSave: (summary: string) => void }) {
  const [text, setText] = useState(node.summary ?? '')
  /* Typed in, or Save pressed: only then is an empty field an error. */
  const [tried, setTried] = useState(false)
  const { refused, said, wrong } = summaryState(text, tried)
  const save = () => {
    setTried(true)
    if (!refused) onSave(text.trim())
  }
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Textarea
        value={text}
        rows={2}
        className="min-h-12 resize-none text-sm"
        aria-label={`What ${node.name} provides, in at most ${LIMITS.SPACE_SUMMARY_WORDS} words`}
        aria-invalid={wrong ? true : undefined}
        aria-describedby={`map-summary-said-${node.key}`}
        data-map-summary-field={node.key}
        onChange={(event) => {
          setTried(true)
          setText(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            save()
          }
        }}
      />
      <p id={`map-summary-said-${node.key}`} className={`text-xs ${wrong ? 'text-destructive' : 'text-muted-foreground'}`} role="status" data-map-summary-said>
        {said}
      </p>
      <div className={GRID}>
        {/* Pressable on an untouched empty field, so that a press can say why it is not taken. */}
        <TileButton tile={{ id: 'save', title: 'Save', said: `Save what ${node.name} provides`, off: wrong ? refused : null }} onPress={save} />
      </div>
    </form>
  )
}
