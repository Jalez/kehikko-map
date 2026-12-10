import { describe, expect, test } from 'bun:test'

import { spacesRunsResult, type SpacesRunsResult } from 'kehikot-module-protocol'

import { flowOf, mapOf, type MapNode } from '../src/map.ts'
import { agoSaid, moduleSaid, ordinal, queuedMark, runSaid, runsByKey, runsSaid, runsUnder, sectionRunsSaid, waitingSaid, waitsSaid } from '../src/runs.ts'
import { menuOf, type MenuOf } from '../src/tiles.ts'
import { LINKS, STATES, TREE } from './fixture.ts'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const BY = { module: null, session: null, space: null, name: '' }
const LIMITS = { atWork: 3, startsAnHour: 10, depth: 3, queued: 2 }

/** A `spaces.runs` answer as the host would send it, parsed by the protocol's own schema. */
const RUNS: SpacesRunsResult = spacesRunsResult.parse({
  runs: [
    { id: 'r2', space: ['build'], title: 'Build the UI', module: 'kehikot.codex', session: null, since: '2026-12-10T11:55:00Z', by: BY },
    { id: 'r1', space: ['build'], title: 'Build the API', module: 'kehikot.claude', session: '4f2a91c0d3e5', since: '2026-12-10T11:48:00Z', by: BY },
  ],
  waiting: [
    { id: 'w2', space: ['ship'], title: 'Ship the beta', queue: ['build'], place: 2, since: '2026-12-10T11:59:00Z', waits: { limit: 'at-work', count: 3, of: 3 }, by: BY },
    { id: 'w1', space: ['ship'], title: '', queue: [], place: 1, since: '2026-12-10T11:58:00Z', waits: { limit: 'starts-an-hour', count: 10, of: 10 }, by: BY },
  ],
  limits: LIMITS,
})
const NAMES = new Map([
  ['design', 'Design'],
  ['build', 'Build'],
  ['ship', 'Ship'],
])

describe('the runs spaces started, as the Map marks them (spaces.runs, 2.161.0)', () => {
  test('by space: at work oldest first, waiting next first; none from an older host', () => {
    const by = runsByKey(RUNS)
    expect(by.get('build')!.runs.map((one) => one.id)).toEqual(['r1', 'r2'])
    expect(by.get('ship')!.waiting.map((one) => one.id)).toEqual(['w1', 'w2'])
    expect(by.has('design')).toBe(false)
    expect(runsByKey(null).size).toBe(0)
  })

  test('the queued mark names the next place: “Queued · 1st”, “Queued · 2nd”; nothing where nothing waits', () => {
    expect(queuedMark(runsByKey(RUNS).get('ship'))).toBe('Queued · 1st')
    expect(queuedMark({ runs: [], waiting: [RUNS.waiting[0]!] })).toBe('Queued · 2nd')
    expect(queuedMark(runsByKey(RUNS).get('build'))).toBeNull()
    expect(queuedMark(undefined)).toBeNull()
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th'])
  })

  test('which conversation works, and for how long', () => {
    expect(runSaid(runsByKey(RUNS).get('build')!.runs[0]!, NOW)).toBe('Working: “Build the API” in Claude, session 4f2a91c0, for 12 min')
    /* No session yet: it is still starting. */
    expect(runSaid(runsByKey(RUNS).get('build')!.runs[1]!, NOW)).toBe('Working: “Build the UI” in Codex, still starting, for 5 min')
    expect(moduleSaid('kehikot.claude-code')).toBe('Claude code')
    expect(['2026-12-10T11:59:40Z', '2026-12-10T11:00:00Z', '2026-12-10T09:55:00Z', '2026-12-09T11:00:00Z', '2026-12-07T12:00:00Z'].map((since) => agoSaid(since, NOW))).toEqual(['under a minute', '1 h', '2 h 5 min', '1 day', '3 days'])
  })

  test('why a start waits, and where: its place in whose queue, by name; Root’s by its name', () => {
    expect(waitsSaid({ limit: 'at-work', count: 3, of: 3 })).toBe('waits for room: 3 of 3 runs at work')
    expect(waitsSaid({ limit: 'starts-an-hour', count: 10, of: 10 })).toBe('waits for the hour: 10 of 10 starts in the last hour')
    expect(waitsSaid({ limit: 'depth', count: 3, of: 3 })).toBe('waits: 3 of 3 levels deep')
    const [next, second] = runsByKey(RUNS).get('ship')!.waiting
    expect(waitingSaid(next!, NAMES)).toBe('Queued 1st in Root’s queue: “Untitled”, waits for the hour: 10 of 10 starts in the last hour')
    expect(waitingSaid(second!, NAMES)).toBe('Queued 2nd in Build’s queue: “Ship the beta”, waits for room: 3 of 3 runs at work')
    expect(runsSaid(runsByKey(RUNS).get('build'), NAMES, NOW)).toHaveLength(2)
    expect(runsSaid(undefined, NAMES, NOW)).toEqual([])
  })

  test('a section counts what runs and waits in its sub-spaces, at any depth; nothing said for none', () => {
    const nodes = mapOf(TREE, LINKS, STATES).nodes
    const by = runsByKey(RUNS)
    expect(runsUnder(nodes, by)).toEqual({ running: 2, waiting: 2 })
    expect(runsUnder(nodes.filter((one) => one.id === 'design'), by)).toEqual({ running: 0, waiting: 0 })
    /* Deeper down counts too: a run in a sub-space of Build is Build's section's. */
    const deep = runsByKey(spacesRunsResult.parse({ runs: [{ ...RUNS.runs[1], space: ['build', 'api'] }], waiting: [], limits: LIMITS }))
    expect(runsUnder(nodes.filter((one) => one.id === 'build'), deep)).toEqual({ running: 1, waiting: 0 })
    expect(sectionRunsSaid({ running: 2, waiting: 1 })).toBe('2 running · 1 waiting')
    expect(sectionRunsSaid({ running: 0, waiting: 1 })).toBe('1 waiting')
    expect(sectionRunsSaid({ running: 0, waiting: 0 })).toBeNull()
  })

  test('Cancel in the node menu: on where a start waits, naming the next one; dimmed and saying so where none does', () => {
    const flow = flowOf(mapOf(TREE, LINKS, STATES), [])
    const ship = flow.nodes.find((one) => one.key === 'ship') as MapNode
    const of = (over: Partial<MenuOf>): MenuOf => ({ started: false, waiting: [], siblings: flow.nodes, sections: [], edges: flow.edges, queued: [], ...over })
    const cancel = (over: Partial<MenuOf>) => menuOf(ship, of(over))[0]!.tiles.find((one) => one.id === 'cancel')!
    expect(cancel({ queued: runsByKey(RUNS).get('ship')!.waiting })).toMatchObject({ title: 'Cancel', off: null, said: 'Cancel “Untitled”, 1st in line to start in Ship' })
    expect(cancel({})).toMatchObject({ off: 'Nothing waits to start in Ship.' })
  })
})
