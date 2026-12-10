import type { TrackerRow } from 'kehikot-module-protocol'

/**
 * What a node says about the issues and changes its space holds, at any depth below it: each one's number, where it
 * stands, its CI and its review, read from the host's shared tracker reading (`tracker.get` with the space,
 * `src/wire/spaces.ts`). A node draws each as one compact row of icons and its number, and the words (`heldSaid`)
 * are its tooltip and its accessible name, so nothing is said by an icon alone. Pure, so every rule is a line in
 * `test/held.test.ts`.
 */

/** A node shows this many of what its space holds, the most pressing first, and says how many more. */
export const HELD_SHOWN = 2

export type Pipeline = NonNullable<TrackerRow['pipeline']>
export type Review = NonNullable<TrackerRow['review']>
/** Where one item stands, in one word: an open change marked draft is `draft`. */
export type Standing = 'open' | 'draft' | 'merged' | 'closed'

/** What a node draws of what its space holds: the first few, and the rest (its "+N", whose tooltip lists them). */
export interface Held {
  shown: TrackerRow[]
  more: number
  rest: TrackerRow[]
}

export const STANDING_SAID: Record<Standing, string> = { open: 'open', draft: 'draft', merged: 'merged', closed: 'closed' }

/** A change's CI, in words a chip can carry. */
export const PIPELINE_SAID: Record<Pipeline, string> = {
  success: 'CI passed',
  failed: 'CI failed',
  running: 'CI running',
  pending: 'CI pending',
  canceled: 'CI canceled',
  skipped: 'CI skipped',
  manual: 'CI waits for a press',
}

/** A change's review, in words a chip can carry. */
export const REVIEW_SAID: Record<Review, string> = { approved: 'approved', 'changes-requested': 'changes requested', required: 'review needed' }

export function standingOf(row: Pick<TrackerRow, 'state' | 'draft'>): Standing {
  return row.state === 'open' && row.draft ? 'draft' : row.state
}

/** `#12` for an issue and for a GitHub pull request, `!12` for a GitLab merge request: the number as its tracker writes it. */
export function numberOf(row: Pick<TrackerRow, 'tracker' | 'kind' | 'number'>): string {
  return `${row.tracker === 'gitlab' && row.kind === 'change' ? '!' : '#'}${row.number}`
}

/** What the item is called on its tracker. */
export function kindSaid(row: Pick<TrackerRow, 'tracker' | 'kind'>): string {
  if (row.kind === 'issue') return 'Issue'
  return row.tracker === 'gitlab' ? 'Merge request' : 'Pull request'
}

/**
 * How pressing one item is, the lowest first: an open change that needs something (failed CI, changes asked for),
 * then any open change, then open issues, then what merged, then what closed. Ties keep the host's order.
 */
function pressing(row: TrackerRow): number {
  if (row.state === 'open' && row.kind === 'change') return row.pipeline === 'failed' || row.review === 'changes-requested' ? 0 : 1
  if (row.state === 'open') return 2
  return row.state === 'merged' ? 3 : 4
}

/** What a node shows of its rows: each item once (two spellings of one item are one), the most pressing `HELD_SHOWN`. */
export function heldOf(rows: readonly TrackerRow[], shown = HELD_SHOWN): Held {
  const seen = new Set<string>()
  const once = rows.filter((row) => {
    const id = `${row.tracker} ${row.host} ${row.repo} ${row.kind} ${row.number}`
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  const ordered = once.map((row, at) => ({ row, at })).sort((a, b) => pressing(a.row) - pressing(b.row) || a.at - b.at)
  const rest = ordered.slice(shown).map((one) => one.row)
  return { shown: ordered.slice(0, shown).map((one) => one.row), more: rest.length, rest }
}

/** Where one item stands, in words: "Pull request #12, open, CI failed, changes requested". A review is said only while it is open. */
export function heldStatus(row: TrackerRow): string {
  const parts = [`${kindSaid(row)} ${numberOf(row)}`, STANDING_SAID[standingOf(row)]]
  if (row.kind === 'change' && row.pipeline) parts.push(PIPELINE_SAID[row.pipeline])
  if (row.kind === 'change' && row.review && row.state === 'open') parts.push(REVIEW_SAID[row.review])
  return parts.join(', ')
}

/** One item as a sentence, for its chip's label and tooltip: "Pull request #12, open, CI failed, changes requested: Ship it". */
export function heldSaid(row: TrackerRow): string {
  return `${heldStatus(row)}${row.title ? `: ${row.title}` : ''}`
}

/** What a node shows after its items when it holds more than it shows: "+3". Its tooltip and name list them (`restSaid`). */
export function moreSaid(more: number): string {
  return more ? `+${more}` : ''
}

/** The items a node does not show, said whole: the accessible name and tooltip of its "+N". */
export function restSaid(rest: readonly TrackerRow[]): string {
  return rest.length ? `And ${rest.length} more: ${rest.map(heldSaid).join('; ')}` : ''
}

/** Everything a compact node holds, said whole for its count's name and tooltip: "Holds 2: Pull request #41, open, CI failed: API; Issue #9, closed". */
export function countSaid(rows: readonly TrackerRow[]): string {
  const all = heldOf(rows, Infinity).shown
  return all.length ? `Holds ${all.length}: ${all.map(heldSaid).join('; ')}` : ''
}

/** Everything a node holds, in one line, for the node's own label: "Holds Pull request #12, open, CI failed; and 3 more." */
export function heldLine(held: Held): string {
  if (!held.shown.length) return ''
  const each = held.shown.map(heldStatus).join('; ')
  return `Holds ${each}${held.more ? `; and ${held.more} more` : ''}.`
}
