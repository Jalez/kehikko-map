import { manifestSchema, type Manifest } from 'kehikot-module-protocol'
import { establishBuild, mintTicket, type Reply } from 'kehikot-module-protocol/serve'

import { DECLARED, ID, VERSION } from './manifest.ts'
import { MAP_TOOLS, MAP_TOOL_NAMES, callMapTool } from './map-door.ts'
import { isSkillPath, skillAt, skillDeclarations, serveFrom } from './skills.ts'

export { ASK } from './map-door.ts'

/**
 * Every door but the page, as one function: `answer` takes a request and returns a status and a body, or `null` for
 * "not ours, let Vite have it". `doors()` in vite.config.ts (the dev server) and `run()` in serve.ts (the built
 * page) are the only things that touch a socket, which is what lets the tests call this directly.
 *
 * Map keeps nothing of its own: the page reads and edits the spaces through the host (`spaces.*`), and the MCP door
 * does the same from this server (`map-door.ts`). So there is no `/api` here.
 */

/** The ticket a page write would carry. Printed into `/app` by `doors()`; Map's page writes nothing to this server. */
export const TICKET = mintTicket()

/** What this process is built from, and when it started: in the manifest, `/healthz`, the page and every answer. */
export const BUILD = establishBuild({ version: VERSION, dir: import.meta.dirname })

/** The manifest as served: the one in manifest.ts with the skills this module offers, for the origin it is on. */
export const MANIFEST: Manifest = manifestSchema.parse({ ...DECLARED, declares: { ...DECLARED.declares, skills: skillDeclarations() } })

/** The paths `answer` owns, mounted the same way by the dev server and by serve.ts. */
export const ours = (path: string): boolean => path === '/healthz' || path === '/mcp' || path.startsWith('/api/') || isSkillPath(path)

/** Say the origin this process really serves on, once it is listening: the skills' text and version follow. */
export function servingAt(origin: string): void {
  serveFrom(origin)
  const skills = MANIFEST.declares?.skills
  if (skills) skills.splice(0, skills.length, ...skillDeclarations())
}

const ok = (body: unknown): Reply => ({ status: 200, body })
const bad = (why: string, status = 400): Reply => ({ status, body: { ok: false, error: why } })
const plain = (text: string): Reply => ({ status: 200, body: null, raw: { bytes: text, type: 'text/markdown; charset=utf-8' } })

/* ------------------------------------------------------------------ *
 * The MCP door, for agents: read_map and link_spaces.
 * ------------------------------------------------------------------ */

export function tools() {
  return MAP_TOOLS
}

interface Rpc {
  id?: number | string
  method?: string
  params?: { name?: string; arguments?: Record<string, unknown> }
}

async function mcp(rpc: Rpc, query: URLSearchParams): Promise<Reply> {
  const reply = (result: unknown) => ok({ jsonrpc: '2.0', id: rpc.id ?? null, result })
  const text = (said: string, isError = false) => reply({ content: [{ type: 'text', text: said }], ...(isError ? { isError } : {}) })

  if (rpc.method === 'initialize') {
    return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: ID, version: VERSION }, instructions: MANIFEST.mcp?.about ?? '' })
  }
  /* A notification carries no id and is answered with nothing. */
  if (typeof rpc.method === 'string' && rpc.method.startsWith('notifications/')) return { status: 202, body: null }
  if (rpc.method === 'tools/list') return reply({ tools: tools() })
  if (rpc.method === 'tools/call') {
    const name = String(rpc.params?.name ?? '')
    try {
      const answer = await callMapTool(name, rpc.params?.arguments ?? {}, query)
      if (!answer) return text(`There is no tool "${name.slice(0, 60)}" here. This door has ${MAP_TOOL_NAMES.join(' and ')}.`, true)
      return text(answer.text, answer.failed)
    } catch (error) {
      /* A refusal is an answer the agent reads, not a transport failure it retries. */
      return text(error instanceof Error ? error.message : String(error), true)
    }
  }
  return { status: 404, body: { jsonrpc: '2.0', id: rpc.id ?? null, error: { code: -32601, message: String(rpc.method) } } }
}

/* ------------------------------------------------------------------ *
 * The doors.
 * ------------------------------------------------------------------ */

export async function answer(
  method: string,
  path: string,
  query: URLSearchParams,
  body: Record<string, unknown> | null,
  _ticket: string | null,
): Promise<Reply | null> {
  if (path === '/healthz') return ok({ ok: true, id: ID, version: VERSION })

  /* Each skill's SKILL.md, with this module's real origin filled in (protocol 2.5.0). */
  const skill = method === 'GET' ? skillAt(path) : null
  if (skill) return plain(skill.text)

  if (path === '/mcp') {
    if (method !== 'POST') return bad('The MCP door takes POST.', 405)
    if (!body || typeof body.method !== 'string') {
      return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'not a request' } } }
    }
    return mcp(body as Rpc, query)
  }

  /* There is no /api: an unknown path under it is ours to refuse, not Vite's to serve as a file. */
  if (path.startsWith('/api/')) return bad('Not here.', 404)
  return null
}
