import { afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import type { SpacesLinkResult } from 'kehikot-module-protocol'

import { Screen } from '../src/app.tsx'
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
    expect(screen.getByText('Root', { selector: 'h2' })).toBeDefined()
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

  test('follows the canvas’s space, and the breadcrumb goes back up from Root', async () => {
    const spaces = fake()
    const { rerender } = render(<Screen host={host({ space: ['build'] })} spaces={spaces} width={900} />)
    await waitFor(() => node('build/api'))
    expect(spaces.calls.reads.at(-1)).toBe('build')
    fireEvent.click(screen.getByRole('button', { name: 'Back up to the Map of Root' }))
    await waitFor(() => node('design'))
    rerender(<Screen host={host({ space: ['design'] })} spaces={spaces} width={900} />)
    await waitFor(() => node('design/wire'))
  })

  test('the arrow, a double-click or Enter goes into a node; the canvas is not moved', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('build'))
    fireEvent.click(screen.getByRole('button', { name: 'Into Build: the Map of its sub-spaces' }))
    await waitFor(() => node('build/api'))
    fireEvent.click(screen.getByRole('button', { name: 'Back up to the Map of Root' }))
    await waitFor(() => node('design'))
    fireEvent.doubleClick(node('design'))
    await waitFor(() => node('design/copy'))
    fireEvent.click(screen.getByRole('button', { name: 'Back up to the Map of Root' }))
    await waitFor(() => node('ship'))
    fireEvent.keyDown(node('ship'), { key: 'Enter' })
    await waitFor(() => screen.getByText('Ship has no sub-spaces yet.'))
    expect(spaces.calls.opened).toEqual([])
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
    fireEvent.click(screen.getByRole('button', { name: /Sub-spaces: run by it. Root’s conversation/ }))
    await waitFor(() => expect(spaces.calls.parents).toEqual([{ space: ['build'], runs: true }, { space: [], runs: false }]))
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

  test('each space says its kehikko, its own or the one above it, and Root says its own (2.134.0)', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => expect(node('build')).not.toBeNull())
    expect(within(node('build')).getByRole('img', { name: 'Its kehikko: Wide.' }).getAttribute('data-map-kehikko')).toBe('own')
    expect(screen.getByRole('img', { name: 'Its kehikko: Main.' })).toBeDefined()
  })

  test('a step not started is a dashed ghost with nothing to go into or open; going into its space shows it (2.134.0)', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))
    render(<Screen host={host({ space: ['build'] })} spaces={spaces} width={900} />)
    await waitFor(() => expect(node('build/~kehikot.plans~docs')).not.toBeNull())
    const ghost = node('build/~kehikot.plans~docs')
    expect(ghost.className).toContain('border-dashed')
    expect(within(ghost).getByText('Not started: a step of the plan in Plans, with no space yet.')).toBeDefined()
    expect(ghost.querySelector('[data-map-open]')).toBeNull()
    expect(ghost.querySelector('[data-map-into]')).toBeNull()
    expect(within(node('build/api')).getByRole('img', { name: 'Its kehikko: Wide, the one of the space above it.' })).toBeDefined()
    fireEvent.doubleClick(ghost)
    expect(document.querySelector('[data-map-at]')?.getAttribute('data-map-at')).toBe('build')
    /* The plan's order to the ghosts is drawn; linking offers spaces only. */
    expect(document.querySelector('[data-map-line="plan:build/api>build/~kehikot.plans~docs"]')).not.toBeNull()
    const from = screen.getByRole('combobox', { name: 'From' })
    expect([...from.querySelectorAll('option')].map((one) => one.textContent)).toEqual(['API', 'UI'])
  })

  test('a sub-space linked to no sibling carries “Not linked”, its tooltip saying where it would fit; a linked one carries none', async () => {
    render(<Screen host={host()} spaces={fake()} width={900} />)
    await waitFor(() => node('design'))
    expect(document.querySelector('[data-map-unconnected]')).toBeNull()
    cleanup()
    const spaces = fake()
    const two = ['x', 'y', 'z'].map((id) => ({ id, name: id.toUpperCase(), children: [] }))
    const link = { key: 'x>y', from: ['x'], to: ['y'], kind: 'blocks' as const, source: 'link' as const, at: null, by: null, session: null, why: null, stacked: false, plan: null }
    spaces.read = () => Promise.resolve(mapOf({ tree: two, finished: [] }, { edges: [link], off: null }, { states: [], root: { parent: null } }))
    render(<Screen host={host()} spaces={spaces} width={900} />)
    await waitFor(() => node('z'))
    expect([...document.querySelectorAll('[data-map-unconnected]')].map((one) => one.getAttribute('data-map-unconnected'))).toEqual(['z'])
    const badge = within(node('z')).getByText('Not linked')
    expect(badge.getAttribute('title')).toStartWith('Not linked to any sibling. It would fit after Y.')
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
