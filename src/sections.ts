import { LIMITS, bySection, type SpaceSection, type SpacesSectionsParams } from 'kehikot-module-protocol'

import type { MapNode } from '@/map'

/**
 * A space's sections on the Map (protocol 2.158.0), as rules: the columns one space's Map is drawn in (`columnsOf`,
 * the protocol's `bySection`), the `spaces.sections` call each of the person's edits makes (`sectionCall`), where a
 * section can move to (`moveChoices`) and where a sub-space can go (`placeChoices`), and every word said of them. The
 * sections are the host's, kept with the tree; the Map keeps none and reads them again on spaces news. Pure.
 */

/** One edit of the sections of the space shown, as the `spaces.sections` call the page makes. */
export type SectionCall = SpacesSectionsParams

/** One column of a space's Map: a section (null: the sub-spaces in none) and its sub-spaces, in the order given. */
export interface Column {
  /** `section:<id>`, or `none` for the sub-spaces in no section. */
  key: string
  section: SpaceSection | null
  nodes: MapNode[]
}

/** The key of the column of the sub-spaces in no section. */
export const NONE_COLUMN = 'none'

export const columnKey = (section: SpaceSection | null): string => (section ? `section:${section.id}` : NONE_COLUMN)

/**
 * The columns of one space's Map, `nodes` in the order given (the chain's): null while the space has no sections, so
 * the Map is drawn as one flow. Otherwise one column per section in its order, and before them, the sub-spaces in none
 * — a column of their own only while it holds any. An empty section is a column still, so a sub-space can be dropped
 * into it.
 */
export function columnsOf(nodes: readonly MapNode[], sections: readonly SpaceSection[]): Column[] | null {
  if (!sections.length) return null
  return bySection(nodes, sections)
    .filter((group) => group.section !== null || group.children.length > 0)
    .map((group) => ({ key: columnKey(group.section), section: group.section, nodes: group.children }))
}

/** What a column is called: its section's name, or what its sub-spaces have in common when it is none. */
export const columnSaid = (section: SpaceSection | null): string => section?.name ?? 'Not in a section'

/** A name for a section as typed: trimmed, its runs of spaces one; null when nothing is left or it is too long. */
export function sectionName(typed: string): string | null {
  const name = typed.replace(/\s+/g, ' ').trim()
  return name && name.length <= LIMITS.TITLE ? name : null
}

/** Why a typed name was not taken, in the person's words. */
export const nameRefusedSaid = (typed: string): string =>
  typed.trim() ? `A section's name is at most ${LIMITS.TITLE} characters.` : 'A section needs a name.'

/** The call for one edit of the sections of the space at `space` ([] is Root). */
export const sectionCall = {
  /** `after`: the section it goes right after, null for first; left out, last. */
  add: (space: readonly string[], name: string, after?: string | null): SectionCall => ({ act: 'add', space: [...space], name, ...(after === undefined ? {} : { after }) }),
  rename: (space: readonly string[], section: string, name: string): SectionCall => ({ act: 'rename', space: [...space], section, name }),
  move: (space: readonly string[], section: string, after: string | null): SectionCall => ({ act: 'move', space: [...space], section, after }),
  remove: (space: readonly string[], section: string): SectionCall => ({ act: 'remove', space: [...space], section }),
  place: (node: Pick<MapNode, 'path'>, section: string | null): SectionCall => ({ act: 'place', space: node.path.slice(0, -1), child: node.path[node.path.length - 1]!, section }),
}

/** Where a section can move one step: `after` for a move one to the left and one to the right; absent at either end. */
export function moveChoices(sections: readonly SpaceSection[], id: string): { left?: string | null; right?: string } {
  const at = sections.findIndex((one) => one.id === id)
  if (at < 0) return {}
  return { ...(at > 0 ? { left: at > 1 ? sections[at - 2]!.id : null } : {}), ...(at < sections.length - 1 ? { right: sections[at + 1]!.id } : {}) }
}

/** The sections a sub-space can be put in from its menu: every one it is not in, then none when it is in one. */
export function placeChoices(node: Pick<MapNode, 'section'>, sections: readonly SpaceSection[]): { section: string | null; said: string }[] {
  const to = sections.filter((one) => one.id !== node.section).map((one) => ({ section: one.id as string | null, said: `Move to ${one.name}` }))
  return node.section ? [...to, { section: null, said: 'Take out of its section' }] : to
}

/** What a column's sub-spaces are, said for a screen reader: its name and how many it holds. */
export function columnTold(column: Pick<Column, 'section' | 'nodes'>): string {
  const count = column.nodes.length
  return `${columnSaid(column.section)}: ${count ? `${count} sub-space${count === 1 ? '' : 's'}` : 'no sub-spaces yet'}`
}
