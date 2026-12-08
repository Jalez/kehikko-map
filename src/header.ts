import { headerItemsSchema, type HeaderItem } from 'kehikot-module-protocol'

/**
 * What Map puts in its container's header: one Show switch, every sub-space or only those not done. The host draws
 * it and relays a press; this page owns the state and declares the whole list again whenever it changes.
 *
 * `agents: true` lets an agent press it with the host's `press_item`: switching a view loses nothing.
 *
 * Labels are text the host draws as text: short words, no markup, no links (`LABEL_FIT`).
 */
export type Showing = 'all' | 'not-done'

export const SHOWING: readonly Showing[] = ['all', 'not-done']

/** How long a label may be and still read in a menu 200 pixels wide. The protocol's bound is 48. */
export const LABEL_FIT = 24

export function headerItems(showing: Showing): HeaderItem[] {
  return headerItemsSchema.parse([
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
  ])
}

/** What a press asks for: the view, or a sentence saying why it was not taken. */
export function pressed(item: string, value: unknown): Showing | string {
  if (item !== 'show') return `Map has nothing called "${item.slice(0, 40)}" to press.`
  return SHOWING.includes(value as Showing) ? (value as Showing) : `"${String(value).slice(0, 40)}" is not a view of Map.`
}
