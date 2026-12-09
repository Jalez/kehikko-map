import { afterEach, describe, expect, test } from 'bun:test'
import { createRef } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import type { SpacesLinkResult } from 'kehikot-module-protocol'

import { Screen } from '../src/app.tsx'
import { headerItems, placePressed, type Place } from '../src/header.ts'
import { mapOf, type LinkCall } from '../src/map.ts'
import type { Spaces } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { LINKS, STATES, STEPS, TREE, TREE_KEHIKOT } from './fixture.ts'

afterEach(cleanup)

function host(over: Partial<Host> = {}): Host {
  return {
    where: 'hosted',
    project: 'Thesis',
    projectPath: '/work/thesis',
    theme: 'light',
    header: () => {},
    request: () => Promise.reject(new Error('no host in a test')),
    space: null,
    spacesStamp: '',
    agent: null,
    ...over,
  }
}

interface Calls {
  reads: (string | null)[]
  links: LinkCall[]
  parents: { space: string[]; runs: boolean }[]
  opened: string[][]
}

function fake(reply: SpacesLinkResult = { outcome: 'changed', why: '', key: null }): Spaces & { calls: Calls } {
  const calls: Calls = { reads: [], links: [], parents: [], opened: [] }
  return {
    calls,
    read: (top) => (calls.reads.push(top), Promise.resolve(mapOf(TREE, LINKS, STATES))),
    link: (call) => (calls.links.push(call), Promise.resolve(reply)),
    parent: (space, runs) => (calls.parents.push({ space, runs }), Promise.resolve({ outcome: 'changed', why: '', mark: runs ? 'on' : 'off' })),
    open: (path) => (calls.opened.push([...path]), Promise.resolve(null)),
  }
}

const node = (key: string) => document.querySelector(`[data-map-node="${key}"]`) as HTMLElement

describe('the Map', () => {
  test('at Root: the top-level spaces as nodes with name, state and sub-spaces; finished ones folded', async () => {
    render(<Screen host={host()} spaces={fake()} width={900} />)
    await waitFor(() => node('design'))
    /* The host's bar says where the canvas is: the page starts with the map itself. */
    expect(document.querySelector('[data-map-title], [data-map-crumbs]')).toBeNull()
    expect(document.querySelector('h2')).toBeNull()
    expect(document.querySelector('section')?.firstElementChild?.matches('[data-map-list], [data-map-drawn], .overflow-x-auto')).toBe(true)
    expect([...document.querySelectorAll('[data-map-node]')].map((one) => one.getAttribute('data-map-node'))).toEqual(['design', 'build', 'ship'])
    expect(node('build').getAttribute('aria-label')).toContain('Build, working')
    expect(within(node('build')).getByText('2 sub-spaces · 1 needs you · 1 blocked · 0 done')).toBeDefined()
    expect(within(node('build')).getByRole('img', { name: 'working' })).toBeDefined()
    expect(screen.getByText('Finished (1)')).toBeDefined()
    expect(document.querySelector('[data-map-drawn]')).not.toBeNull()
  })

  test('blocks and shares are drawn as their own lines; a link from deeper down is dotted and said from below', async () => {
    render(<Screen host={host()} spaces={fake()} width={900} />)
    await waitFor(() => node('design'))
    const kinds = [...document.querySelectorAll('[data-map-line]')].map((one) => `${one.getAttribute('data-map-line-kind')}${one.getAttribute('data-map-line-carried') ? ':carried' : ''}`)
    expect(kinds.sort()).toEqual(['blocks', 'blocks', 'shares:carried'])
    const edges = screen.getByRole('region', { name: 'Links on this Map' })
    expect(within(edges).getByText('Build waits for Design')).toBeDefined()
    expect(within(edges).getByText(/carried from below: Copy shares with UI/)).toBeDefined()
  })

  /** The header's place items, as the page declares them and as a press reaches the Map. */
  function placed() {
    const acts = createRef<{ up(depth: number): void; open(): void } | null>() as { current: { up(depth: number): void; open(): void } | null }
    acts.current = null
    const seen: Place[] = []
    return { acts, seen, last: () => seen.at(-1) ?? null }
  }

  test('follows the canvas’s space and draws no breadcrumb or heading of its own; the header goes back up', async () => {
    const spaces = fake()
    const one = placed()
    const { rerender } = render(<Screen host={host({ space: ['build'] })} spaces={spaces} width={900} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build/api'))
    expect(spaces.calls.reads.at(-1)).toBe('build')
    expect(document.querySelector('[data-map-title], [data-map-crumbs], [data-map-open="build"]')).toBeNull()
    expect(one.last()).toBeNull()
    rerender(<Screen host={host({ space: ['design'] })} spaces={spaces} width={900} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('design/wire'))
  })

  test('gone into a node: the header says the spaces above and goes up or opens; the canvas is not moved', async () => {
    const spaces = fake()
    const one = placed()
    render(<Screen host={host()} spaces={spaces} width={900} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build'))
    fireEvent.click(screen.getByRole('button', { name: 'Into Build: the Map of its sub-spaces' }))
    await waitFor(() => node('build/api'))
    expect(one.last()).toEqual(['Root'])
    expect(document.querySelector('[data-map-crumbs]')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Build' })).toBeDefined()
    const items = headerItems('all', one.last())
    expect(items.map((item) => item.id)).toEqual(['show', 'up', 'open'])
    expect(items.find((item) => item.id === 'open')?.agents).toBe(false)
    act(() => one.acts.current?.open())
    await waitFor(() => expect(spaces.calls.opened).toEqual([['build']]))
    const asked = placePressed('up', 'up-0', one.last())
    expect(asked).toEqual({ up: 0 })
    act(() => one.acts.current?.up(0))
    await waitFor(() => node('design'))
    expect(one.last()).toBeNull()
    expect(document.querySelector('h2')).toBeNull()
  })

  test('the arrow, a double-click or Enter goes into a node; the canvas is not moved', async () => {
    const spaces = fake()
    const one = placed()
    render(<Screen host={host()} spaces={spaces} width={900} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build'))
    fireEvent.click(screen.getByRole('button', { name: 'Into Build: the Map of its sub-spaces' }))
    await waitFor(() => node('build/api'))
    act(() => one.acts.current?.up(0))
    await waitFor(() => node('design'))
    fireEvent.doubleClick(node('design'))
    await waitFor(() => node('design/copy'))
    act(() => one.acts.current?.up(0))
    await waitFor(() => node('ship'))
    fireEvent.keyDown(node('ship'), { key: 'Enter' })
    await waitFor(() => screen.getByText('Ship has no sub-spaces yet.'))
    expect(spaces.calls.opened).toEqual([])
  })

  test('at 380, 280 and 200 pixels the page starts with the map: no heading, crumbs or open line, at Root and inside a space', async () => {
    for (const width of [380, 280, 200]) {
      for (const space of [null, ['build']]) {
        const { unmount } = render(<Screen host={host({ space })} spaces={fake()} width={width} />)
        await waitFor(() => expect(document.querySelector('[data-map-list]')).not.toBeNull())
        expect(document.querySelector('[data-map-title], [data-map-crumbs], h2')).toBeNull()
        expect(document.querySelector(`[data-map-open="${space ? space.join('/') : ''}"]`)).toBeNull()
        const section = document.querySelector('section') as HTMLElement
        expect(section.firstElementChild?.matches('[data-map-list]')).toBe(true)
        unmount()
      }
    }
  })

  test('Open on the kehikko is the person’s own press, with the space', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('ship'))
    fireEvent.click(screen.getByRole('button', { name: 'Open Ship on the kehikko' }))
    await waitFor(() => expect(spaces.calls.opened).toEqual([['ship']]))
  })

  test('re-reads when the host says the spaces changed, and not otherwise', async () => {
    const spaces = fake()
    const { rerender } = render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('design'))
    const before = spaces.calls.reads.length
    rerender(<Screen host={host()} spaces={spaces} width={900} />)
    rerender(<Screen host={host({ spacesStamp: 'spaces * 2026-12-08T10:00:00Z' })} spaces={spaces} width={900} />)
    await waitFor(() => expect(spaces.calls.reads.length).toBe(before + 1))
  })

  test('the person’s link edits are spaces.link calls on their press; a no is said', async () => {
    const spaces = fake({ outcome: 'declined', why: 'That would make a loop.', key: null })
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('design'))
    fireEvent.click(screen.getByRole('button', { name: 'Take back: Ship waits for Build' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start on its unmerged branch: Build waits for Design' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove: Build waits for Design' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'ship' } })
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'shares' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'design' } })
    fireEvent.click(screen.getByRole('button', { name: 'Link' }))
    await waitFor(() => expect(spaces.calls.links.length).toBe(4))
    expect(spaces.calls.links).toEqual([
      { act: 'take-back', from: ['build'], to: ['ship'], kind: 'blocks' },
      { act: 'stack', from: ['design'], to: ['build'], kind: 'blocks' },
      { act: 'remove', from: ['design'], to: ['build'], kind: 'blocks' },
      { act: 'add', from: ['ship'], to: ['design'], kind: 'shares' },
    ])
    await waitFor(() => screen.getByText('That would make a loop.'))
  })

  test('the parent switch on a node and on the space shown is spaces.parent', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('build'))
    fireEvent.click(within(node('build')).getByRole('button', { name: /Sub-spaces: with you/ }))
    /* The space the canvas is in has its switch in the host's menu; one gone into keeps its own beside its name. */
    fireEvent.click(screen.getByRole('button', { name: 'Into Build: the Map of its sub-spaces' }))
    await waitFor(() => expect(document.querySelector('[data-map-title]')).not.toBeNull())
    fireEvent.click(document.querySelector('[data-map-title]')!.parentElement!.querySelector('[data-map-parent]') as HTMLElement)
    await waitFor(() => expect(spaces.calls.parents.length).toBe(2))
    expect(spaces.calls.parents.map((one) => one.space)).toEqual([['build'], ['build']])
  })

  test('in a narrow container the sub-spaces are a list in flow order', async () => {
    render(<Screen host={host()} spaces={fake()} width={240} />)
    await waitFor(() => node('design'))
    expect(document.querySelector('[data-map-drawn]')).toBeNull()
    expect([...document.querySelectorAll('[data-map-list] [data-map-node]')].map((one) => `${one.getAttribute('data-map-node')}:${one.getAttribute('data-map-column')}`)).toEqual(['design:0', 'build:1', 'ship:2'])
  })

  test('Not done hides the done sub-spaces', async () => {
    render(<Screen host={host()} spaces={fake()} showing="not-done" width={900} />)
    await waitFor(() => node('build'))
    expect(node('design')).toBeNull()
  })

  test('each sub-space says its kehikko, its own or the one above it (2.134.0); the page draws none for the space it is in', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => expect(node('build')).not.toBeNull())
    expect(within(node('build')).getByRole('img', { name: 'Its kehikko: Wide.' }).getAttribute('data-map-kehikko')).toBe('own')
    expect(screen.queryByRole('img', { name: 'Its kehikko: Main.' })).toBeNull()
  })

  test('a plan step with no space is no sub-space: only real children are drawn, listed and offered to link', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))
    render(<Screen host={host({ space: ['build'] })} spaces={spaces} width={900} />)
    await waitFor(() => expect(node('build/api')).not.toBeNull())
    expect([...document.querySelectorAll('[data-map-node]')].map((one) => one.getAttribute('data-map-node'))).toEqual(['build/api', 'build/ui'])
    expect(within(node('build/api')).getByRole('img', { name: 'Its kehikko: Wide, the one of the space above it.' })).toBeDefined()
    expect(document.body.textContent).not.toContain('Not started')
    expect(document.body.textContent).not.toContain('Write the docs')
    expect(document.querySelector('[data-map-line^="plan:"]')).toBeNull()
    const from = screen.getByRole('combobox', { name: 'From' })
    expect([...from.querySelectorAll('option')].map((one) => one.textContent)).toEqual(['API', 'UI'])
  })

  test('a space with no sub-spaces shows the empty state and no node, at 380, 280 and 200 pixels too, plan steps or not', async () => {
    for (const width of [900, 380, 280, 200]) {
      const spaces = fake()
      spaces.read = () => Promise.resolve(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))
      const { unmount } = render(<Screen host={host({ space: ['ship'] })} spaces={spaces} width={width} />)
      await waitFor(() => screen.getByText('Ship has no sub-spaces yet.'))
      expect(document.querySelector('[data-map-node], [data-map-get-started], [data-map-ghost]')).toBeNull()
      unmount()
    }
  })

  /** Eight sub-spaces, none linked, every one idle: what the person met on a space with eight sub-spaces. */
  function eightUnlinked(): Spaces & { calls: Calls } {
    const spaces = fake()
    const tree = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id, name: `Step ${id.toUpperCase()}`, children: [] }))
    const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: 'Nobody is on it, and it waits for nothing.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
    spaces.read = () => Promise.resolve(mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } }))
    return spaces
  }

  test('sub-spaces with no links: the get-started panel above the cards names the ordering skill; no legend, no “Not linked”, no idle line', async () => {
    for (const width of [900, 380, 280, 200]) {
      const { unmount } = render(<Screen host={host()} spaces={eightUnlinked()} width={width} />)
      await waitFor(() => node('h'))
      const panel = document.querySelector('[data-map-get-started]') as HTMLElement
      expect(panel).not.toBeNull()
      /* Above the cards: the panel comes before the drawing or the list. */
      const cards = document.querySelector('[data-map-list], [data-map-drawn]') as HTMLElement
      expect(panel.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(within(panel).getByText('/order-sub-spaces')).toBeDefined()
      expect(panel.textContent).toContain('None of these sub-spaces is linked yet.')
      expect(within(panel).getByRole('button', { name: 'Copy /order-sub-spaces' })).toBeDefined()
      /* No "Ask the agent": Map does not ask the host to start conversations (no services:call). */
      expect(within(panel).queryByRole('button', { name: /Ask the agent/ })).toBeNull()
      expect(document.querySelector('[data-map-legend]')).toBeNull()
      expect(document.body.textContent).not.toContain('Not linked')
      expect(document.body.textContent).not.toContain('Nobody is on it')
      expect(document.querySelector('[data-map-activity]')).toBeNull()
      /* The why is still said: in the badge's tooltip and the node's spoken name. */
      expect(node('a').getAttribute('aria-label')).toContain('Nobody is on it, and it waits for nothing.')
      unmount()
    }
  })

  test('the panel spells the command the way the kehikko’s agent runs skills', async () => {
    render(<Screen host={host({ agent: { name: 'Codex', skillPrefix: '$' } })} spaces={eightUnlinked()} width={900} />)
    await waitFor(() => node('h'))
    const panel = document.querySelector('[data-map-get-started]') as HTMLElement
    expect(within(panel).getByText('$order-sub-spaces')).toBeDefined()
    expect(panel.textContent).toContain('Type $order-sub-spaces in Codex.')
  })

  test('once links exist: no panel, the legend, and a card says what is going on only when something is', async () => {
    render(<Screen host={host()} spaces={fake()} width={900} />)
    await waitFor(() => node('design'))
    expect(document.querySelector('[data-map-get-started]')).toBeNull()
    expect(document.querySelector('[data-map-legend]')).not.toBeNull()
    expect(within(node('build')).getByText('A conversation is working.')).toBeDefined()
    expect(within(node('ship')).getByText('Waits for Build.')).toBeDefined()
    /* Design is done: its badge says so, and its card adds no line. */
    expect(node('design').querySelector('[data-map-activity]')).toBeNull()
    expect(within(node('design')).getByRole('img', { name: 'done' }).getAttribute('title')).toBe('done: Every conversation finished.')
  })

  test('one sub-space alone has nothing to link: no panel', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf({ tree: [{ id: 'x', name: 'X', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }))
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('x'))
    expect(document.querySelector('[data-map-get-started]')).toBeNull()
  })

  test('a name is drawn as text, never as markup', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf({ tree: [{ id: 'x', name: '<b>bold</b>', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }))
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => screen.getByText('<b>bold</b>'))
  })

  test('each not-ready moment is the shared cover', () => {
    for (const [where, state] of [['listening', 'waiting'], ['unhosted', 'unhosted'], ['hosted', 'no-project']] as const) {
      const { container } = render(<Screen host={host({ projectPath: null, project: null, where })} spaces={fake()} />)
      expect(container.querySelector('[data-cover]')?.getAttribute('data-cover')).toBe(state)
      cleanup()
    }
  })

  test('alone, the page draws its own header; hosted, the host does', async () => {
    render(<Screen host={host({ where: 'unhosted' })} spaces={fake()} />)
    expect(screen.getByRole('button', { name: /View/ })).toBeDefined()
    cleanup()
    render(<Screen host={host()} spaces={fake()} />)
    expect(screen.queryByRole('button', { name: /View/ })).toBeNull()
    await act(async () => {})
  })
})
