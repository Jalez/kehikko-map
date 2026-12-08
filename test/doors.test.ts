import { beforeEach, describe, expect, test } from 'bun:test'

import { skillPath, skillTextIssue, type SpacesLinkResult } from 'kehikot-module-protocol'

import { ASK, MANIFEST, answer, servingAt } from '../doors.ts'
import { ID } from '../manifest.ts'
import { MAP_UNFOLD_MOST, mapText, mergedStates } from '../map-door.ts'
import { mapOf } from '../src/map.ts'
import { LINKS, STATES, STEPS, TREE, TREE_KEHIKOT } from './fixture.ts'

/*
 * A host that holds one project, knows one conversation's place token, and answers the spaces' map (protocol
 * 2.132.0) through `/host/server-ask`, recording every question. The door asks it, never a real one.
 */
const PROJECT = '/work/thesis'
const TOKEN = 'conversation-token-0123456789'
const asked: { method: string; params: Record<string, unknown>; project?: string; module: string }[] = []
let linkReply: SpacesLinkResult = { outcome: 'changed', why: '', key: 'x' }

const place = {
  token: TOKEN,
  conversation: 'c1',
  projectId: 'project-0001',
  project: PROJECT,
  projectName: 'Thesis',
  epic: 'build',
  parts: [],
  kehikko: null,
  space: [{ id: 'build', name: 'Build' }],
}

ASK.options = {
  env: { KEHIKOT_ORIGINS: 'http://127.0.0.1:1' },
  fetch: (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.pathname === '/host/is-project') {
      const path = url.searchParams.get('path')
      return Response.json(path === PROJECT ? { ok: true, project: true, path } : { ok: true, project: false })
    }
    if (url.pathname === '/host/project-named') {
      const named = url.searchParams.get('named')
      return Response.json(named === 'Thesis' || named === 'proj-thesis1' ? { ok: true, project: true, path: PROJECT, id: 'proj-thesis1', name: 'Thesis' } : { ok: true, project: false, why: `${named} is not a project open in Kehikot.` })
    }
    if (url.pathname === '/host/place') return Response.json({ ok: true, place: url.searchParams.get('kehikot-place') === TOKEN ? place : null })
    if (url.pathname === '/host/server-ask') {
      const body = JSON.parse(String(init?.body)) as (typeof asked)[number]
      asked.push(body)
      if (body.project !== undefined && body.project !== PROJECT) return Response.json({ ok: false, reason: 'failed', error: 'not a project', refused: 'project' })
      if (body.method === 'spaces.tree') return Response.json({ ok: true, data: TREE })
      if (body.method === 'spaces.links') return Response.json({ ok: true, data: LINKS })
      if (body.method === 'spaces.states') {
        const top = (body.params.space as string[] | undefined)?.[0]
        return Response.json({ ok: true, data: { ...STATES, states: STATES.states.map((row) => (top && row.space[0] === top ? { ...row, why: `${row.why} (worked out)` } : row)) } })
      }
      if (body.method === 'spaces.link') return Response.json({ ok: true, data: linkReply })
    }
    return Response.json({ ok: false, error: 'not here' }, { status: 404 })
  }) as typeof fetch,
}

const none = new URLSearchParams()
const placed = new URLSearchParams({ 'kehikot-place': TOKEN })

type Rpc = { result: { tools?: { name: string; annotations?: { readOnlyHint?: boolean }; inputSchema: { properties: object; required: string[] } }[]; content?: { text: string }[]; isError?: boolean } }

async function rpc(method: string, params: Record<string, unknown> = {}, query = none) {
  const reply = await answer('POST', '/mcp', query, { jsonrpc: '2.0', id: 1, method, params }, null)
  return reply?.body as Rpc
}
const call = async (name: string, args: Record<string, unknown>, query = placed) => {
  const said = (await rpc('tools/call', { name, arguments: args }, query)).result
  return { text: said.content?.[0]?.text ?? '', failed: said.isError === true }
}

beforeEach(() => {
  asked.length = 0
  linkReply = { outcome: 'changed', why: '', key: 'x' }
})

describe('the doors', () => {
  test('the health check says which module this is', async () => {
    const reply = await answer('GET', '/healthz', none, null, null)
    expect((reply?.body as { id: string }).id).toBe(ID)
  })

  test('a path that is not ours is left to Vite, and an unknown /api path is refused', async () => {
    expect(await answer('GET', '/src/main.tsx', none, null, null)).toBeNull()
    expect((await answer('GET', '/api/nothing', none, null, null))?.status).toBe(404)
  })

  test('the MCP door lists read_map and link_spaces with the host door’s arguments', async () => {
    expect((await answer('GET', '/mcp', none, null, null))?.status).toBe(405)
    const tools = (await rpc('tools/list')).result.tools!
    expect(tools.map((one) => one.name)).toEqual(['read_map', 'link_spaces'])
    expect(Object.keys(tools[0]!.inputSchema.properties)).toEqual(['project', 'kehikko', 'spaces', 'unfold', 'only'])
    expect(Object.keys(tools[1]!.inputSchema.properties)).toEqual(['project', 'kehikko', 'from', 'to', 'kind', 'remove', 'stacked', 'why'])
    expect(tools[1]!.inputSchema.required).toEqual(['from', 'to', 'kind'])
    expect(tools.map((one) => one.annotations?.readOnlyHint)).toEqual([true, false])
  })

  test('an unknown tool is refused by name', async () => {
    const said = await call('list_notes', {})
    expect(said.failed).toBe(true)
    expect(said.text).toContain('read_map and link_spaces')
  })

  test('each skill is served at its path, with the origin filled in and a text a host accepts', async () => {
    servingAt('http://127.0.0.1:8170')
    for (const skill of MANIFEST.declares.skills ?? []) {
      const reply = await answer('GET', skillPath(skill.name), none, null, null)
      const text = reply?.raw?.bytes as string
      expect(skillTextIssue(text, skill.name)).toBeNull()
      expect(text).not.toContain('{{origin}}')
      expect(text).toContain('http://127.0.0.1:8170')
      expect(text).toContain(`[skill ${skill.version}]`)
    }
  })
})

describe('read_map', () => {
  test('reads the place’s project through spaces.*, working out the place’s top-level space', async () => {
    const said = await call('read_map', {})
    expect(said.failed).toBe(false)
    expect(said.text).toStartWith('The Spaces Map of Thesis (worked out in full: build):')
    expect(said.text).toContain('- Build (build): working — A conversation is working. (worked out) Its sub-spaces work with the person directly')
    expect(said.text).toContain('  - API (build/api): needs you')
    expect(said.text).toContain('- Ship waits for Build — an agent’s (Claude): Ship needs the build — stacked: may start on its unmerged branch')
    expect(said.text).toContain('- Build waits for Design — the person’s')
    expect(asked.every((one) => one.module === ID && one.project === PROJECT)).toBe(true)
    expect(asked.map((one) => one.method).sort()).toEqual(['spaces.links', 'spaces.states', 'spaces.states', 'spaces.tree'])
  })

  test('only narrows what is listed; unfold works out every top-level space', async () => {
    const said = await call('read_map', { only: 'needs-me', unfold: true })
    expect(said.text).toContain('worked out in full: design, build, ship, old')
    expect(said.text).toContain('- API (build/api)')
    expect(said.text).not.toContain('- Ship (ship)')
  })

  test('a project named by its name or id is resolved by the host (2.134.0), and said by its name', async () => {
    expect((await call('read_map', { project: 'Thesis' }, none)).text).toStartWith('The Spaces Map of Thesis:')
    expect((await call('read_map', { project: 'proj-thesis1' }, none)).text).toStartWith('The Spaces Map of Thesis:')
    expect(await call('read_map', { project: 'Nope' }, none)).toEqual({ text: 'Nope is not a project open in Kehikot.', failed: true })
  })

  test('each space’s kehikko and the plans’ steps not started are in the lines', () => {
    const text = mapText(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }), null, 'Thesis', ['build'])
    expect(text).toContain('- Build (build, kehikko "Wide")')
    expect(text).toContain('- API (build/api, kehikko "Wide" (the one of the space above it))')
    expect(text).toContain('- Write the docs (a step of a plan, docs)')
    expect(text).toContain('- Write the docs waits for API — from the plan (Plans)')
  })

  test('a named folder is asked about; a project the host does not hold, or no place at all, is refused in words', async () => {
    expect((await call('read_map', { project: PROJECT }, none)).text).toStartWith('The Spaces Map of thesis:')
    const elsewhere = await call('read_map', { project: '/not/a/project' }, none)
    expect(elsewhere.failed).toBe(true)
    const unplaced = await call('read_map', {}, none)
    expect(unplaced.failed).toBe(true)
    expect(unplaced.text).toContain('isn’t recorded under any place')
  })

  test('the lines are the host’s own: the root explained, edges named, siblings sharing', () => {
    const map = mapOf(TREE, LINKS, STATES)
    const text = mapText(map, null, 'Thesis', [])
    expect(text).toContain('Root, the project’s own space, is the root space')
    expect(text).toContain('- Copy shares with UI — the person’s')
    expect(text).toContain('Sibling sub-spaces share without a link.')
    expect(mapText({ ...map, edges: [] }, null, 'Thesis', [])).toContain('No edges:')
  })

  test('each unfolded space’s rows come from the read that worked it out', () => {
    const worked = new Map([['ship', { ...STATES, states: [{ ...STATES.states[6]!, state: 'ready' as const }] }]])
    expect(mergedStates(STATES, worked).states.find((row) => row.space[0] === 'ship')?.state).toBe('ready')
    expect(MAP_UNFOLD_MOST).toBe(8)
  })
})

describe('link_spaces', () => {
  const links = () => asked.filter((one) => one.method === 'spaces.link')

  test('links as the conversation: a server call with its place token, its why, and no project of its own', async () => {
    const said = await call('link_spaces', { from: 'design', to: 'ship', kind: 'blocks', why: 'Ship needs the copy' })
    expect(said).toEqual({ text: 'Linked: Ship now waits for Design. It is marked on the person’s Map as an agent’s, with Take back.', failed: false })
    expect(links()).toEqual([{ module: ID, pass: expect.any(String), method: 'spaces.link', params: { act: 'add', from: ['design'], to: ['ship'], kind: 'blocks', token: TOKEN, why: 'Ship needs the copy' } } as never])
  })

  test('a host’s no is said in its words, and the same link again is no failure', async () => {
    linkReply = { outcome: 'declined', why: 'That would make a loop: Design, Build, Design.', key: null }
    expect(await call('link_spaces', { from: 'build', to: 'design', kind: 'blocks' })).toEqual({ text: 'That would make a loop: Design, Build, Design.', failed: true })
    linkReply = { outcome: 'unchanged', why: 'Already linked so; nothing changed.', key: 'x' }
    expect(await call('link_spaces', { from: 'design', to: 'build', kind: 'shares' })).toEqual({ text: 'Already linked so; nothing changed.', failed: false })
  })

  test('remove takes back an agent’s link; the person’s is refused before the host is asked', async () => {
    expect((await call('link_spaces', { from: 'build', to: 'ship', kind: 'blocks', remove: true })).text).toBe('Took back: Build blocks Ship.')
    expect(links().at(-1)?.params.act).toBe('remove')
    asked.length = 0
    expect(await call('link_spaces', { from: 'design', to: 'build', kind: 'blocks', remove: true })).toEqual({ text: 'That link is the person’s; only they remove it.', failed: true })
    expect(links()).toEqual([])
    expect((await call('link_spaces', { from: 'design', to: 'ship', kind: 'blocks', remove: true })).text).toBe('There is no such link; nothing changed.')
  })

  test('stacked on a link already there sets only the mark', async () => {
    const said = await call('link_spaces', { from: 'build', to: 'ship', kind: 'blocks', stacked: false })
    expect(said.text).toBe('Not stacked: Ship waits for Build’s change to be merged.')
    expect(links().at(-1)?.params.act).toBe('unstack')
    expect((await call('link_spaces', { from: 'design', to: 'ship', kind: 'shares', stacked: true })).failed).toBe(true)
  })

  test('refused in words before the host is asked: no conversation, another project, a bad kind, a space not there', async () => {
    expect((await call('link_spaces', { from: 'design', to: 'ship', kind: 'blocks' }, none)).failed).toBe(true)
    expect((await call('link_spaces', { project: '/elsewhere', from: 'design', to: 'ship', kind: 'blocks' })).text).toContain('this conversation’s own project')
    expect((await call('link_spaces', { from: 'design', to: 'ship', kind: 'waits' })).text).toBe('kind is blocks or shares. Nothing was linked.')
    expect((await call('link_spaces', { from: 'nowhere', to: 'ship', kind: 'blocks' })).text).toEndWith('Nothing was linked.')
    expect(links()).toEqual([])
  })
})
