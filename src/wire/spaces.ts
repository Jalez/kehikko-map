import {
  AGENT_TASKS,
  navigationResult,
  serviceCalled,
  spacesLinkResult,
  spacesLinksResult,
  spacesStatesResult,
  spacesTreeResult,
  trackerReadingResult,
  type ServicesCallResult,
  type SpacesLinkResult,
  type TrackerRow,
} from 'kehikot-module-protocol'

import { gotoParams, mapOf, nodeKey, startBody, stopBody, type LinkCall, type MapNode, type MapRead } from '@/map'

import type { Host } from './use-kehikot'

/**
 * How long the Map waits for each read, in ms. `spaces.tree` costs the host a walk of the whole project and
 * `spaces.states` the turns of the space asked about (protocol 2.138.0), so a busy host may take longer than the
 * connection's 12 seconds: the Map waits, keeps the Map it has, rather than calling it a failure and asking again.
 */
export const READ_WITHIN_MS = 30_000

/**
 * The spaces' map as the page asks the host for it (protocol 2.132.0): the three reads, the person's edit of a link,
 * opening a space on the canvas (`view.goto`), and starting or stopping agent work in a space through Kehikot
 * (`services.call` → `agent.tasks`, 2.116.0; in a space, 2.138.0), which shows the person its own dialog every time.
 * Every edit and start is asked right after the person's press in this page, which is what makes it theirs; the host
 * keeps the rules. An interface, so a screen is drawn in a test with a fake.
 */
export interface Spaces {
  /**
   * The whole Map; `space` is the space being looked at ([] for Root), whose sub-spaces' turns the host works out.
   * `stamp` is the host's news of the spaces (`CONTENT_SPACES`): the tree and the links are asked again only when it
   * moved, so going into a card or back up asks for the states alone.
   */
  read(space: readonly string[], stamp: string): Promise<MapRead>
  link(call: LinkCall): Promise<SpacesLinkResult>
  /** Go to a space on the canvas: null when moved, else the sentence why not. */
  open(path: readonly string[]): Promise<string | null>
  /** Start agent work in a space: Kehikot asks the person which agent, and whether, in its own dialog. */
  start(node: Pick<MapNode, 'name' | 'path'>): Promise<ServicesCallResult>
  /** Stop the latest work this module started in a space. */
  stop(node: Pick<MapNode, 'path'>): Promise<ServicesCallResult>
  /**
   * What each space holds of the trackers, at any depth below it, by node key: the host's shared reading
   * (`tracker.get` with `space`, 2.137.0), answered at once from what it last read. A space whose read fails is left
   * out: the node draws without it, and the Map is never an error for it.
   */
  held(paths: readonly (readonly string[])[]): Promise<Map<string, TrackerRow[]>>
}

export function spacesOf(request: Host['request']): Spaces {
  /* The tree and the links as last read, and the news stamp they were read at. Held in memory only, for this page's life. */
  let kept: { stamp: string; tree: ReturnType<typeof spacesTreeResult.parse>; links: ReturnType<typeof spacesLinksResult.parse> } | null = null
  const within = { within: READ_WITHIN_MS }
  return {
    async read(space, stamp) {
      const same = kept !== null && kept.stamp === stamp
      const [tree, links, states] = await Promise.all([
        same ? kept!.tree : request('spaces.tree', {}, within).then((one) => spacesTreeResult.parse(one)),
        same ? kept!.links : request('spaces.links', {}, within).then((one) => spacesLinksResult.parse(one)),
        request('spaces.states', space.length ? { space: [...space] } : {}, within).then((one) => spacesStatesResult.parse(one)),
      ])
      kept = { stamp, tree, links }
      return mapOf(tree, links, states)
    },
    async link(call) {
      return spacesLinkResult.parse(await request('spaces.link', { ...call }))
    },
    async open(path) {
      const params = gotoParams(path)
      if (!params) return 'Root is the project itself, with no one space to go to.'
      const done = navigationResult.parse(await request('view.goto', params))
      return done.outcome === 'moved' ? null : done.why || 'Kehikot did not go there.'
    },
    async start(node) {
      return serviceCalled(AGENT_TASKS, 'start', await request('services.call', { service: AGENT_TASKS, op: 'start', body: startBody(node) }))
    },
    async stop(node) {
      return serviceCalled(AGENT_TASKS, 'stop', await request('services.call', { service: AGENT_TASKS, op: 'stop', body: stopBody(node) }))
    },
    async held(paths) {
      const read = await Promise.all(
        paths.map(async (path) => {
          try {
            const reading = trackerReadingResult.safeParse(await request('tracker.get', { space: [...path] }, within))
            return reading.success ? ([nodeKey(path), reading.data.rows] as const) : null
          } catch {
            return null
          }
        }),
      )
      return new Map(read.filter((one) => one !== null))
    },
  }
}
