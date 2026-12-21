import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ContextAgent, TrackerRow } from 'kehikot-module-protocol'
import { fakeKehikot, type FakeKehikot } from 'kehikot-module-protocol/testing'
import type { GherkinWorld } from 'kehikot-module-protocol/testing/gherkin'

import { ASK, MANIFEST, answer } from '../doors.ts'
import { headerItems, pressed, type Showing, type View } from '../src/header.ts'
import {
  badgeOf,
  callSaid,
  declinedSaid,
  drawnEdges,
  edgeSaid,
  eachNode,
  edgeFlow,
  failureSaid,
  flowOf,
  flowOrder,
  neighboursOf,
  readFailSaid,
  type CardAction,
  type Flow,
  type FlowEdge,
  type LinkCall,
  type MapNode,
  type MapRead,
  waitingFor,
} from '../src/map.ts'
import { runsByKey, type NodeRuns } from '../src/runs.ts'
import type { SectionCall } from '../src/sections.ts'
import { spacesOf, type Spaces } from '../src/wire/spaces.ts'

/**
 * The world of one scenario: the real Map in-process against the protocol's stand-in Kehikot (`fakeKehikot`, held to
 * the Map's manifest as Kehikot holds it) and a temporary project.
 *
 * The page is what `SpacesMap` in `src/app.tsx` does, without React: it asks through the page's own wire
 * (`spacesOf`, `src/wire/spaces.ts`) with the host's `request`, and says what it shows with the Map's own rules
 * (`src/map.ts`, `src/runs.ts`, `src/held.ts`, `src/header.ts`). The door is the module's `answer` (`doors.ts`) called
 * as the host relays an agent's call, with the conversation's place token; it asks the stand-in over HTTP.
 */

/** A conversation of an agent module on the kehikko: its place token, as the host hands it to the door. */
export const AGENT_TOKEN = 'agent-conversation-token-0001'
export const AGENT = { module: 'kehikot.claude', name: 'Claude' }

export class MapWorld implements GherkinWorld {
  readonly dir: string
  readonly host: FakeKehikot
  readonly spaces: Spaces
  /** The space the canvas stands in; the Map follows it. */
  followed: string[] = []
  /** The space the Map shows: the followed one, or one the person went into. */
  at: string[] = []
  showing: Showing = 'all'
  view: View = 'canvas'
  map: MapRead | null = null
  readFail = ''
  /** The one line under the bar: what came of a press. */
  note: string | null = null
  readonly started = new Set<string>()
  held: ReadonlyMap<string, TrackerRow[]> = new Map()
  runs: ReadonlyMap<string, NodeRuns> = new Map()
  /** What the agent was told by the door last. */
  readonly skills = new Map<string, string>()
  told: { text: string; failed: boolean } | null = null
  /** The agent the person talks to on this kehikko, as the host's context says it; null when it does not. */
  agent: ContextAgent | null = null
  /** How many asks the host had had when a step marked it: what came after is what a press asked. */
  mark = 0
  /** The news stamp the runs were read at: they are read again on news of the spaces only. */
  private runsAt: string | null = null
  private readonly kept = ASK.options

  constructor() {
    this.dir = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-map-behaviour-')))
    this.host = fakeKehikot({ project: this.dir, projectName: 'Shop', projectId: 'shop-0001', modules: [MANIFEST] })
    this.spaces = spacesOf(this.host.request as never)
  }

  /* ---------------------------------------------------------------- the page */

  /** The page reads, as on start, in another space and on the host's news: the Map, then what its nodes hold and the runs. */
  async read(): Promise<void> {
    try {
      this.map = await this.spaces.read(this.at, String(this.host.stamp))
      this.readFail = ''
    } catch (error) {
      this.readFail = readFailSaid(error)
      return
    }
    const shown = this.shown()
    this.held = shown.length ? await this.spaces.held(shown.map((node) => node.path)) : new Map()
    const stamp = String(this.host.stamp)
    if (stamp !== this.runsAt) {
      this.runsAt = stamp
      this.runs = runsByKey(await this.spaces.runs())
    }
  }

  /** The person's Cancel of a start waiting in a space, as `unqueue` in app.tsx does it; the runs are read again. */
  async unqueue(name: string): Promise<void> {
    const wait = this.runs.get(this.node(name).key)?.waiting[0]
    if (!wait) throw new Error(`no start waits in ${name}`)
    const done = await this.spaces.unqueue(wait.id)
    this.note = done.outcome === 'declined' ? declinedSaid(done.why) : null
    if (done.outcome !== 'declined') this.runs = runsByKey(await this.spaces.runs())
  }

  /** The list view, in its words: each sub-space in order, with the lines that end at it (`neighboursOf`, `edgeSaid`). */
  list(): string {
    const names = this.names()
    return this.order()
      .map((node) => {
        const { lines } = neighboursOf(node, this.shown(), this.lines())
        return lines.length ? `${node.name} (${lines.map((edge) => edgeSaid(edge, names)).join(', ')})` : node.name
      })
      .join('; ')
  }

  /** The methods the host was asked since the last mark. */
  askedSince(): string[] {
    return this.host.asked.slice(this.mark).map((one) => one.method)
  }

  async lookAt(path: string[]): Promise<void> {
    this.followed = [...path]
    this.at = [...path]
    this.note = null
    await this.read()
    this.mark = this.host.asked.length
  }

  flow(): Flow {
    return flowOf(this.map ?? { nodes: [], edges: [] }, this.at)
  }

  shown(): MapNode[] {
    const flow = this.flow()
    return this.showing === 'not-done' ? flow.nodes.filter((node) => node.state !== 'done') : flow.nodes
  }

  lines(): FlowEdge[] {
    return drawnEdges(this.shown(), this.flow().edges)
  }

  /** The sub-spaces shown, in the order the list reads and the canvas tabs through them. */
  order(): MapNode[] {
    return flowOrder(this.shown(), this.lines()).map((one) => one.node)
  }

  names(): Map<string, string> {
    return new Map(eachNode(this.map?.nodes ?? []).map((node) => [node.key, node.name]))
  }

  byKey(): Map<string, MapNode> {
    return new Map(this.shown().map((node) => [node.key, node]))
  }

  /** A sub-space on the Map shown, by name: one of its nodes, or one folded under Finished. */
  node(name: string): MapNode {
    const flow = this.flow()
    const found = [...flow.nodes, ...flow.finished].find((one) => one.name === name)
    if (!found) throw new Error(`the Map of ${flow.here?.name ?? 'Root'} shows no ${JSON.stringify(name)}; it shows ${flow.nodes.map((one) => one.name).join(', ') || 'nothing'}`)
    return found
  }

  waiting(node: MapNode): MapNode[] {
    return waitingFor(node, this.shown(), this.lines())
  }

  badge(name: string) {
    const node = this.node(name)
    return badgeOf(node, this.waiting(node))
  }

  line(from: string, to: string): FlowEdge {
    const a = this.node(from).key
    const b = this.node(to).key
    const found = this.lines().find((edge) => (edge.from === a && edge.to === b) || (edge.from === b && edge.to === a))
    if (!found) throw new Error(`no line is drawn between ${from} and ${to}`)
    return found
  }

  flowOf(edge: FlowEdge) {
    return edgeFlow(edge, this.byKey())
  }

  /** A node's button, as `onAction` in app.tsx presses it. */
  async press(name: string, action: CardAction): Promise<void> {
    const node = this.node(name)
    this.note = null
    const doing = action === 'start' ? `start work in ${node.name}` : action === 'stop' ? `stop the work in ${node.name}` : `open ${node.name}`
    try {
      if (action === 'open') {
        const why = await this.spaces.open(node.path)
        if (why) this.note = `Could not open ${node.name}. ${why}`
        return
      }
      const result = action === 'start' ? await this.spaces.start(node) : await this.spaces.stop(node)
      if (action === 'start' && (result.outcome === 'asked' || result.outcome === 'answered')) this.started.add(node.key)
      this.note = callSaid(action, result)?.text ?? null
    } catch (error) {
      this.note = failureSaid(doing, error)
    }
  }

  /** A link edit from the page, as `edit` in app.tsx makes it. */
  async link(call: LinkCall): Promise<void> {
    try {
      const done = await this.spaces.link(call)
      this.note = done.outcome === 'declined' ? declinedSaid(done.why) : null
      if (done.outcome === 'changed') await this.read()
    } catch (error) {
      this.note = failureSaid('change the link', error)
    }
  }

  async sections(call: SectionCall): Promise<void> {
    const done = await this.spaces.sections(call)
    this.note = done.outcome === 'declined' ? declinedSaid(done.why) : null
    if (done.outcome === 'changed') await this.read()
  }

  async describe(name: string, summary: string): Promise<void> {
    const node = this.node(name)
    const done = await this.spaces.describe(node.path, summary)
    this.note = done.outcome === 'declined' ? declinedSaid(done.why) : null
    if (done.outcome === 'changed') await this.read()
  }

  /** A press of one of the header's switches, as the host relays it. */
  async switch(item: string, value: string): Promise<void> {
    const asked = pressed(item, value)
    if (typeof asked === 'string') throw new Error(asked)
    if ('show' in asked) this.showing = asked.show
    else this.view = asked.view
  }

  header() {
    const above = this.at.join('/') !== this.followed.join('/') ? this.flow().crumbs.slice(0, -1).map((crumb) => crumb.name) : null
    return headerItems(this.showing, above, this.view)
  }

  /* ---------------------------------------------------------------- the door */

  /** The stand-in host listens, and the door asks it alone. */
  async door(): Promise<void> {
    if (ASK.options !== this.kept) return
    ASK.options = { env: await this.host.env() }
  }

  async call(tool: string, args: Record<string, unknown>, token: string | null = AGENT_TOKEN): Promise<void> {
    await this.door()
    const query = new URLSearchParams(token ? { 'kehikot-place': token } : {})
    const said = await answer('POST', '/mcp', query, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }, null)
    const result = (said?.body as { result?: { content?: { text: string }[]; isError?: boolean } } | null)?.result
    this.told = { text: result?.content?.map((one) => one.text).join('\n') ?? '', failed: result?.isError === true }
  }

  async end(): Promise<void> {
    ASK.options = this.kept
    await this.host.close()
    rmSync(this.dir, { recursive: true, force: true })
  }
}
