import type { SpaceRun, SpaceRunWaits, SpaceWaiting, SpacesRunsResult } from 'kehikot-module-protocol'

import { eachNode, nodeKey, ROOT_NAME, type MapNode } from '@/map'

/*
 * The runs spaces started, at work and waiting (`spaces.runs`, protocol 2.161.0), as the Map marks them on its nodes:
 * which conversation works in a space and since when (in its tooltip), "Queued · 2nd" on a space whose start waits,
 * with the title and why it waits, and how many run and wait under each section. The host keeps the runs, the queues
 * and the limits; the Map reads them once per news of the spaces and never polls. Pure, so every word is a test.
 */

/** A space's own runs: those at work in it, oldest first, and its starts waiting, next first. */
export interface NodeRuns {
  runs: SpaceRun[]
  waiting: SpaceWaiting[]
}

/** Every space's own runs, by node key; a space with none is not in it. Null (an older host, or a read that failed) is none anywhere. */
export function runsByKey(read: SpacesRunsResult | null): ReadonlyMap<string, NodeRuns> {
  const by = new Map<string, NodeRuns>()
  const of = (space: readonly string[]) => {
    const key = nodeKey(space)
    let one = by.get(key)
    if (!one) by.set(key, (one = { runs: [], waiting: [] }))
    return one
  }
  for (const run of read?.runs ?? []) of(run.space).runs.push(run)
  for (const wait of read?.waiting ?? []) of(wait.space).waiting.push(wait)
  for (const one of by.values()) {
    one.runs.sort((a, b) => a.since.localeCompare(b.since))
    one.waiting.sort((a, b) => a.place - b.place)
  }
  return by
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

/** The mark on a space whose start waits: its next one's place, "Queued · 2nd". Null when nothing of it waits. */
export function queuedMark(runs: NodeRuns | undefined): string | null {
  const next = runs?.waiting[0]
  return next ? `Queued · ${ordinal(next.place)}` : null
}

/** How long ago, in words: "under a minute", "12 min", "2 h 5 min", "3 days". */
export function agoSaid(since: string, now: number): string {
  const minutes = Math.floor(Math.max(0, now - Date.parse(since)) / 60_000)
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? '1 day' : `${days} days`
}

/** An agent module by its id as a person reads it: `kehikot.claude` is "Claude". */
export function moduleSaid(id: string): string {
  const name = id.slice(id.indexOf('.') + 1).replace(/[-_]+/g, ' ')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

const titled = (title: string): string => `“${title || 'Untitled'}”`

/** Which conversation works in a space, and for how long: "Working: “Fix login” in Claude, session 4f2a91c0, for 12 min". */
export function runSaid(run: SpaceRun, now: number): string {
  const session = run.session ? `, session ${run.session.slice(0, 8)}` : ', still starting'
  return `Working: ${titled(run.title)} in ${moduleSaid(run.module)}${session}, for ${agoSaid(run.since, now)}`
}

/** Why a start waits, in words: which of the person's limits is full, and how full. */
export function waitsSaid(waits: SpaceRunWaits): string {
  if (waits.limit === 'at-work') return `waits for room: ${waits.count} of ${waits.of} runs at work`
  if (waits.limit === 'starts-an-hour') return `waits for the hour: ${waits.count} of ${waits.of} starts in the last hour`
  return `waits: ${waits.count} of ${waits.of} levels deep`
}

/**
 * One waiting start in words: its title, its place in whose queue, and why it waits. "Queued 2nd in Host's queue:
 * “Fix login”, waits for room: 3 of 3 runs at work".
 */
export function waitingSaid(wait: SpaceWaiting, names: ReadonlyMap<string, string>): string {
  const queue = wait.queue.length ? (names.get(nodeKey(wait.queue)) ?? wait.queue[wait.queue.length - 1]) : ROOT_NAME
  return `Queued ${ordinal(wait.place)} in ${queue}’s queue: ${titled(wait.title)}, ${waitsSaid(wait.waits)}`
}

/** Everything a node's tooltip says of its runs: each at work, then each waiting. [] when none. */
export function runsSaid(runs: NodeRuns | undefined, names: ReadonlyMap<string, string>, now: number): string[] {
  if (!runs) return []
  return [...runs.runs.map((run) => runSaid(run, now)), ...runs.waiting.map((wait) => waitingSaid(wait, names))]
}

/** How many run and wait in some spaces and everything under them: a section's count. */
export function runsUnder(nodes: readonly MapNode[], by: ReadonlyMap<string, NodeRuns>): { running: number; waiting: number } {
  let running = 0
  let waiting = 0
  for (const node of eachNode(nodes)) {
    const one = by.get(node.key)
    running += one?.runs.length ?? 0
    waiting += one?.waiting.length ?? 0
  }
  return { running, waiting }
}

/** A section's count in words, "2 running · 1 waiting"; null when nothing runs or waits there. */
export function sectionRunsSaid(count: { running: number; waiting: number }): string | null {
  const parts = [count.running ? `${count.running} running` : '', count.waiting ? `${count.waiting} waiting` : ''].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}
