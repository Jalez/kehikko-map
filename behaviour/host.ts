import {
  AGENT_LINK_ACTS,
  LIMITS,
  SERVER_ASK_PATH,
  SERVICE_CALL_SAYS,
  SPACE_EDIT_SAYS,
  editSections,
  linkKey,
  linkRefusal,
  spacesLinkParams,
  spacesSectionsParams,
  spacesTreeResult,
  summaryRefusal,
  summaryText,
  type DoorPlace,
  type SpaceLinkBy,
  type SpaceMapNode,
  type SpaceRun,
  type SpaceSection,
  type SpaceWaiting,
  type TrackerRow,
} from 'kehikot-module-protocol'
import { HostRefused } from 'kehikot-module-protocol/client'
import { PLACE_PATH, PROJECT_NAMED_PATH } from 'kehikot-module-protocol/serve'

/**
 * A stand-in Kehikot for one scenario: the host's side of the spaces' map (protocol 2.132.0) and what the Map asks of
 * it besides (`tracker.get`, `spaces.runs`, `view.goto`, `services.call`). The page asks it in-process (`request`, as
 * the page's `Host['request']` does); the MCP door asks it over HTTP on 127.0.0.1, as a module's server asks a host
 * (`SERVER_ASK_PATH`, `PLACE_PATH`). The protocol's stand-in hosts (`kehikot-module-protocol/testing`) answer agents'
 * messages and service calls, not the spaces, so this one is written here; where the host has a rule in the protocol
 * it is that rule (`linkRefusal`, `editSections`, `summaryRefusal`), never one of the Map's own.
 */

export interface Link {
  from: string[]
  to: string[]
  kind: 'blocks' | 'shares'
  by: SpaceLinkBy | null
  why: string | null
  stacked: boolean
}

interface Row {
  state: string
  why: string
  left: 'paused' | 'stalled' | null
}

/** A conversation an agent module placed: its token, its module and the place the host knows it by. */
interface Placed {
  by: SpaceLinkBy
  place: DoorPlace
}

const PROJECT_ID = 'shop-0001'

export const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export class StandInHost {
  readonly tree: SpaceMapNode[] = []
  rootSections: SpaceSection[] = []
  readonly links: Link[] = []
  readonly rows = new Map<string, Row>()
  readonly finished: string[][] = []
  readonly held = new Map<string, TrackerRow[]>()
  readonly runs: SpaceRun[] = []
  readonly waiting: SpaceWaiting[] = []
  /** Whether an agent module is on the kehikko to start work with (`agent.tasks`). */
  agent = true
  /** Every method asked, page and server alike, in order. */
  readonly asked: string[] = []
  /** What `services.call` was asked to do, in order. */
  readonly calls: { op: string; body: Record<string, unknown> }[] = []
  /** Where the canvas was sent (`view.goto`), in order. */
  readonly went: string[][] = []
  /** The host's news of the spaces (`CONTENT_SPACES`): moves on every change. */
  stamp = 1
  /** The next asks the host leaves unanswered, as a busy host does. */
  silent = 0
  private readonly placed = new Map<string, Placed>()
  private server: ReturnType<typeof Bun.serve> | null = null

  constructor(readonly project: string, readonly projectName: string) {}

  /* ---------------------------------------------------------------- the tree */

  node(path: readonly string[]): SpaceMapNode | null {
    let level = this.tree
    let found: SpaceMapNode | null = null
    for (const id of path) {
      found = level.find((one) => one.id === id) ?? null
      if (!found) return null
      level = found.children
    }
    return found
  }

  /** The path of the space called `name`, at any depth. */
  pathOf(name: string): string[] {
    const walk = (nodes: readonly SpaceMapNode[], above: string[]): string[] | null => {
      for (const one of nodes) {
        if (one.name === name) return [...above, one.id]
        const deeper = walk(one.children, [...above, one.id])
        if (deeper) return deeper
      }
      return null
    }
    const found = walk(this.tree, [])
    if (!found) throw new Error(`there is no space called ${JSON.stringify(name)}`)
    return found
  }

  add(parent: string[], name: string): void {
    const level = parent.length ? this.node(parent)!.children : this.tree
    level.push({ id: slug(name), name, kehikko: null, sections: [], section: null, summary: null, children: [] })
  }

  setRow(path: readonly string[], row: Partial<Row>): void {
    const key = path.join('/')
    this.rows.set(key, { state: 'idle', why: '', left: null, ...this.rows.get(key), ...row })
    this.stamp += 1
  }

  /** A conversation of an agent module, placed in a space: the token its door calls carry. */
  place(token: string, by: SpaceLinkBy, space: string[]): void {
    const path = space.map((id, n) => ({ id, name: this.node(space.slice(0, n + 1))?.name ?? id }))
    this.placed.set(token, {
      by,
      place: { token, projectId: PROJECT_ID, project: this.project, projectName: this.projectName, epic: space[0] ?? null, parts: [], kehikko: null, space: path.length ? path : null },
    })
  }

  /* ---------------------------------------------------------------- answering */

  /** What the page's `request` does: the answer, or a refusal thrown as the page's client throws one. */
  readonly request = async (method: string, params: Record<string, unknown> = {}): Promise<unknown> => {
    const said = this.answer(method, params, null)
    if (!said.ok) throw new HostRefused({ ok: false, reason: said.reason, error: said.error } as never)
    return said.data
  }

  answer(method: string, params: Record<string, unknown>, from: Placed | 'server' | null): { ok: true; data: unknown } | { ok: false; reason: string; error: string } {
    this.asked.push(method)
    if (this.silent > 0) {
      this.silent -= 1
      return { ok: false, reason: 'silent', error: 'Kehikot did not answer in time.' }
    }
    switch (method) {
      case 'spaces.tree':
        return { ok: true, data: this.treeRead() }
      case 'spaces.links':
        return { ok: true, data: { edges: this.links.map((one) => ({ key: linkKey(one), from: one.from, to: one.to, kind: one.kind, source: 'link', at: '2026-12-01T10:00:00Z', by: one.by, session: null, why: one.why, stacked: one.stacked, plan: null })), off: null } }
      case 'spaces.states':
        return { ok: true, data: { states: [...this.rows].map(([key, row]) => ({ space: key.split('/'), state: row.state, why: row.why, left: row.left, finished: false, watched: 0, parent: null })), root: { parent: null }, steps: [] } }
      case 'spaces.link':
        return { ok: true, data: this.link(params, from) }
      case 'spaces.sections':
        return { ok: true, data: this.sections(params) }
      case 'spaces.describe':
        return { ok: true, data: this.describe(params) }
      case 'spaces.runs':
        return { ok: true, data: { runs: this.runs, waiting: this.waiting, limits: { atWork: 3, startsAnHour: 8, depth: 2, queued: this.waiting.length } } }
      case 'spaces.unqueue': {
        const at = this.waiting.findIndex((one) => one.id === params.id)
        if (at < 0) return { ok: true, data: { outcome: 'unchanged', why: 'That start is no longer waiting.' } }
        this.waiting.splice(at, 1)
        this.stamp += 1
        return { ok: true, data: { outcome: 'changed', why: '' } }
      }
      case 'tracker.get':
        return { ok: true, data: { at: '2026-12-10T08:00:00.000Z', rows: this.held.get((params.space as string[]).join('/')) ?? [] } }
      case 'view.goto':
        this.went.push([...(params.space as string[])])
        return { ok: true, data: { outcome: 'moved', epic: params.epic ?? null, why: '' } }
      case 'services.call':
        return { ok: true, data: this.service(params) }
      default:
        return { ok: false, reason: 'unknown-method', error: `${method} is not answered by this stand-in host.` }
    }
  }

  private treeRead() {
    return spacesTreeResult.parse({ tree: structuredClone(this.tree), finished: this.finished, root: { kehikko: null, sections: this.rootSections }, holds: [] })
  }

  private link(raw: Record<string, unknown>, from: Placed | 'server' | null) {
    const read = spacesLinkParams.safeParse(raw)
    if (!read.success) return { outcome: 'declined', why: 'That is not a link edit.' }
    const { act, token, why, stacked, ...ask } = read.data
    const agent = from && from !== 'server' ? from : null
    if (from === 'server' || (from && !token)) return { outcome: 'declined', why: SPACE_EDIT_SAYS.noPlace }
    if (!from && token) return { outcome: 'declined', why: SPACE_EDIT_SAYS.pageToken }
    if (agent && !AGENT_LINK_ACTS.includes(act)) return { outcome: 'declined', why: SPACE_EDIT_SAYS.agentAct }
    const key = linkKey(ask)
    const at = this.links.findIndex((one) => linkKey(one) === key)
    const there = at >= 0 ? this.links[at]! : null
    const changed = () => {
      this.stamp += 1
      return { outcome: 'changed', why: '', key }
    }
    if (act === 'add') {
      if (there && stacked !== undefined) return this.stack(there, stacked, changed)
      if (there) return { outcome: 'unchanged', why: 'Already linked so; nothing changed.', key }
      const refused = linkRefusal(this.links, { steps: [], edges: [] }, this.tree, ask)
      if (refused) return { outcome: 'declined', why: refused, key: null }
      this.links.push({ ...ask, by: agent ? agent.by : null, why: why ?? null, stacked: stacked === true })
      return changed()
    }
    if (!there) return { outcome: 'unchanged', why: 'There is no such link; nothing changed.', key: null }
    if (act === 'stack' || act === 'unstack') return this.stack(there, act === 'stack', changed)
    if (act === 'keep') {
      if (!there.by) return { outcome: 'unchanged', why: SPACE_EDIT_SAYS.notAgents, key }
      there.by = null
      return changed()
    }
    if (agent && !there.by) return { outcome: 'declined', why: SPACE_EDIT_SAYS.personsLink, key }
    if (act === 'take-back' && !there.by) return { outcome: 'declined', why: SPACE_EDIT_SAYS.personsLink, key }
    this.links.splice(at, 1)
    return changed()
  }

  private stack(link: Link, on: boolean, changed: () => unknown) {
    if (link.kind !== 'blocks') return { outcome: 'declined', why: 'stacked goes with a blocks link: a shares link makes nothing wait', key: null }
    if (link.stacked === on) return { outcome: 'unchanged', why: '', key: linkKey(link) }
    link.stacked = on
    return changed()
  }

  private sections(raw: Record<string, unknown>) {
    const read = spacesSectionsParams.safeParse(raw)
    if (!read.success) return { outcome: 'declined', why: 'That is not a sections edit.' }
    const space = read.data.space
    const here = space.length ? this.node(space) : null
    const children = here ? here.children : this.tree
    const done = editSections(here ? (here.sections ?? []) : this.rootSections, children, read.data)
    if (done.outcome === 'declined') return { outcome: 'declined', why: done.why }
    if (here) here.sections = done.sections
    else this.rootSections = done.sections
    for (const [child, section] of done.placed) {
      const one = children.find((node) => node.id === child)
      if (one) one.section = section
    }
    if (done.outcome === 'changed') this.stamp += 1
    return { outcome: done.outcome, why: '', section: done.section, sections: done.sections }
  }

  private describe(raw: Record<string, unknown>) {
    const node = Array.isArray(raw.space) ? this.node(raw.space as string[]) : null
    if (!node) return { outcome: 'declined', why: 'There is no such space.', summary: null }
    const refused = summaryRefusal(raw.summary)
    if (refused) return { outcome: 'declined', why: refused, summary: null }
    node.summary = summaryText(String(raw.summary)).slice(0, LIMITS.SPACE_SUMMARY)
    this.stamp += 1
    return { outcome: 'changed', why: '', summary: node.summary }
  }

  private service(params: Record<string, unknown>) {
    const op = String(params.op)
    const body = (params.body ?? {}) as Record<string, unknown>
    this.calls.push({ op, body })
    if (op === 'start') return this.agent ? { outcome: 'asked', why: '', answer: null } : { outcome: 'unavailable', why: SERVICE_CALL_SAYS.none, answer: null }
    return { outcome: 'answered', why: '', answer: { outcome: 'stopped', why: '' } }
  }

  /* ---------------------------------------------------------------- over HTTP, for the door */

  /** Listen on 127.0.0.1 for the module's server: its questions, a token's place, a project by name. */
  listen(): string {
    this.server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request) => {
        const url = new URL(request.url)
        if (url.pathname === PLACE_PATH) {
          const placed = this.placed.get(url.searchParams.get('kehikot-place') ?? '')
          return Response.json({ ok: true, place: placed?.place ?? null })
        }
        if (url.pathname === PROJECT_NAMED_PATH) {
          const named = url.searchParams.get('named')
          return Response.json(named === this.projectName || named === PROJECT_ID ? { project: true, path: this.project, id: PROJECT_ID, name: this.projectName } : { project: false })
        }
        if (url.pathname === SERVER_ASK_PATH && request.method === 'POST') {
          const body = (await request.json()) as { method: string; params?: Record<string, unknown>; project?: string }
          /* `spaces.link` from a door names no project: the token says whose conversation, and so which project. */
          if (body.project !== undefined && body.project !== this.project) return Response.json({ ok: false, reason: 'failed', refused: 'project', error: 'This host holds no such project.' })
          const params = body.params ?? {}
          const placed = typeof params.token === 'string' ? (this.placed.get(params.token) ?? 'server') : 'server'
          const said = this.answer(body.method, params, placed)
          return Response.json(said.ok ? { ok: true, data: said.data } : { ok: false, reason: 'failed', error: said.error })
        }
        return Response.json({ ok: false, error: 'not here' }, { status: 404 })
      },
    })
    return `http://127.0.0.1:${this.server.port}`
  }

  async close(): Promise<void> {
    await this.server?.stop(true)
  }
}
