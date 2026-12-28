import { LIMITS, headerItemsSchema, type HeaderItem } from 'kehikot-module-protocol'

/**
 * What Map puts in its container's header: a View switch (flow canvas, ordered list or space tree) and a Show switch
 * (every sub-space or only those not done). The host draws them and relays a press; this page owns the state and declares the whole list again whenever it changes.
 *
 * The page draws no breadcrumb, heading or "Open" button of its own: the host's bar already says which space the
 * canvas is in. Only when the person has gone INTO a node, so the Map shows a space the canvas is not in, two more
 * items are declared: "Back up to" (a go, one option per space above) and "Open on the kehikko" (a run).
 *
 * `agents: true` lets an agent press it with the host's `press_item`: switching a view loses nothing. "Open on the
 * kehikko" moves the person's canvas, so no agent presses it.
 *
 * Labels are text the host draws as text: short words, no markup, no links (`LABEL_FIT`).
 */
export type Showing = 'all' | 'not-done'

export const SHOWING: readonly Showing[] = ['all', 'not-done']

/**
 * How the Map is drawn: as a flow canvas (the default), a hierarchy of descendants, or as an ordered list, first to last, that reads the same
 * links in words — for whoever would rather read than look, the keyboard and a screen reader. A switch an agent may press:
 * switching a view loses nothing.
 */
export type View = 'canvas' | 'list' | 'tree'

export const VIEWS: readonly View[] = ['canvas', 'list', 'tree']

/** How long a label may be and still read in a menu 200 pixels wide. The protocol's bound is 48. */
export const LABEL_FIT = 24

/** The spaces above the one the Map shows, from Root, when it shows a space the canvas is not in; otherwise null. */
export type Place = readonly string[] | null

/** `go` options are bounded: keep the nearest ancestors, as the ids say how far up each one is. */
function above(names: readonly string[]) {
  const first = Math.max(0, names.length - LIMITS.HEADER_OPTIONS)
  return names.slice(first).map((name, index) => ({
    id: `up-${first + index}`,
    label: name.length > LABEL_FIT ? `${name.slice(0, LABEL_FIT - 1)}…` : name,
  }))
}

export function headerItems(showing: Showing, place: Place = null, view: View = 'canvas'): HeaderItem[] {
  return headerItemsSchema.parse([
    {
      kind: 'switch',
      id: 'view',
      label: 'View',
      agents: true,
      options: [
        { id: 'canvas', label: 'Flow' },
        { id: 'list', label: 'List' },
        { id: 'tree', label: 'Tree' },
      ],
      value: view,
    },
    {
      kind: 'switch',
      id: 'show',
      label: 'Show',
      agents: true,
      options: [
        { id: 'all', label: 'All sub-spaces' },
        { id: 'not-done', label: 'Not done' },
      ],
      value: showing,
    },
    ...(place && place.length
      ? [
          { kind: 'go', id: 'up', label: 'Back up to', agents: true, options: above(place) },
          { kind: 'run', id: 'open', label: 'Open on the kehikko', icon: 'external' },
        ]
      : []),
  ])
}

/** What a press of a switch asks for: which sub-spaces to show, or how to draw them; else a sentence saying why it was not taken. */
export function pressed(item: string, value: unknown): { show: Showing } | { view: View } | string {
  if (item === 'show') return SHOWING.includes(value as Showing) ? { show: value as Showing } : `"${String(value).slice(0, 40)}" is not a choice of Show.`
  if (item === 'view') return VIEWS.includes(value as View) ? { view: value as View } : `"${String(value).slice(0, 40)}" is not a view of Map.`
  return `Map has nothing called "${item.slice(0, 40)}" to press.`
}

/** What a press of the place items asks for: go up to the space with this many ids, open the space shown, or why not. */
export type PlacePress = { up: number } | { open: true } | string

export function placePressed(item: string, value: unknown, place: Place): PlacePress {
  if (!place || !place.length) return 'Map is on the space the canvas is in: there is nowhere to go up to or open.'
  if (item === 'open') return { open: true }
  const depth = typeof value === 'string' && /^up-\d{1,3}$/.test(value) ? Number(value.slice(3)) : -1
  return depth >= 0 && depth < place.length ? { up: depth } : `"${String(value).slice(0, 40)}" is not a space above this Map.`
}
