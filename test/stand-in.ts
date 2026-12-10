import { linkKey, summaryRefusal, summaryText, type SpacesLinksResult, type SpacesTreeResult } from 'kehikot-module-protocol'

import { LINKS, STATES, TREE_SECTIONED } from './fixture.ts'

type Tree = SpacesTreeResult['tree']
type Edge = SpacesLinksResult['edges'][number]

/**
 * A stand-in host for the Map's page, in memory: it answers what the page asks the way Kehikot does (the shapes the
 * protocol parses), keeps what it was told (a link added, a summary set, a sub-space moved to a section), and says
 * every call it got. `refuse(method, why)` makes it decline that method, saying why. Its news stamp never moves on its
 * own: the Map has to show what changed from its own answer, not from news that may come late.
 */
export function standIn() {
  const tree: Tree = structuredClone(TREE_SECTIONED.tree)
  const root = structuredClone(TREE_SECTIONED.root!)
  const edges: Edge[] = structuredClone(LINKS.edges)
  const states = structuredClone(STATES)
  const calls: [string, Record<string, unknown>][] = []
  const refused = new Map<string, string>()
  const find = (path: readonly string[]) => {
    let nodes = tree
    let found: Tree[number] | undefined
    for (const id of path) {
      found = nodes.find((one) => one.id === id)
      if (!found) return undefined
      nodes = found.children
    }
    return found
  }
  const answer = (method: string, params: Record<string, unknown>): unknown => {
    const no = refused.get(method)
    switch (method) {
      case 'spaces.tree':
        return { tree: structuredClone(tree), finished: [['old']], root: structuredClone(root) }
      case 'spaces.links':
        return { edges: structuredClone(edges), off: null }
      case 'spaces.states':
        return { ...structuredClone(states), steps: [] }
      case 'spaces.link': {
        if (no) return { outcome: 'declined', why: no, key: null }
        const call = params as { act: string; from: string[]; to: string[]; kind: 'blocks' | 'shares'; stacked?: boolean }
        const key = linkKey(call)
        const at = edges.findIndex((one) => one.key === key)
        if (call.act === 'add') {
          if (at >= 0) return { outcome: 'unchanged', why: '', key }
          edges.push({ key, from: call.from, to: call.to, kind: call.kind, source: 'link', at: null, by: null, session: null, why: null, stacked: !!call.stacked, plan: null })
        } else if (at < 0) return { outcome: 'unchanged', why: '', key: null }
        else if (call.act === 'remove' || call.act === 'take-back') edges.splice(at, 1)
        else if (call.act === 'keep') edges[at]!.by = null
        else edges[at]!.stacked = call.act === 'stack'
        return { outcome: 'changed', why: '', key }
      }
      case 'spaces.sections': {
        if (no) return { outcome: 'declined', why: no, section: null, sections: [] }
        const call = params as { act: string; space: string[]; child: string; section: string | null }
        const child = find([...call.space, call.child])
        if (call.act !== 'place' || !child) return { outcome: 'declined', why: 'The stand-in host only places sub-spaces.', section: null, sections: [] }
        child.section = call.section
        return { outcome: 'changed', why: '', section: call.section, sections: root.sections }
      }
      case 'spaces.describe': {
        const call = params as { space: string[]; summary: string }
        const space = find(call.space)
        const why = no ?? (space ? summaryRefusal(call.summary) : 'There is no such space.')
        if (why) return { outcome: 'declined', why, summary: space?.summary ?? null }
        space!.summary = summaryText(call.summary)
        return { outcome: 'changed', why: '', summary: space!.summary }
      }
      case 'view.goto':
        return no ? { outcome: 'declined', epic: null, why: no } : { outcome: 'moved', epic: params.epic, why: '' }
      case 'services.call':
        return no ? { outcome: 'declined', why: no, answer: null } : { outcome: 'asked', why: '', answer: null }
      case 'tracker.get':
        return { rows: [], at: null, off: null }
      default:
        throw new Error(`the stand-in host does not answer ${method}`)
    }
  }
  return {
    calls,
    /** The calls of one method, their params as sent. */
    sent: (method: string) => calls.filter(([one]) => one === method).map(([, params]) => params),
    refuse: (method: string, why: string) => void refused.set(method, why),
    /** Says a space is in this state from now on (its why emptied). */
    state: (path: readonly string[], state: (typeof STATES.states)[number]['state']) => {
      const row = states.states.find((one) => one.space.join('/') === path.join('/'))
      if (row) Object.assign(row, { state, why: '' })
    },
    request: ((method: string, params?: unknown) => {
      calls.push([method, (params ?? {}) as Record<string, unknown>])
      try {
        return Promise.resolve(answer(method, (params ?? {}) as Record<string, unknown>))
      } catch (error) {
        return Promise.reject(error)
      }
    }) as (method: string, params?: unknown) => Promise<unknown>,
  }
}
