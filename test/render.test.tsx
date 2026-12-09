import { afterEach, describe, expect, test } from 'bun:test'
import { createRef } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import type { ServicesCallResult, SpacesLinkResult } from 'kehikot-module-protocol'
import { HostRefused } from 'kehikot-module-protocol/client'

import { Screen } from '../src/app.tsx'
import { headerItems, placePressed, type Place } from '../src/header.ts'
import { mapOf, type LinkCall, type MapRead } from '../src/map.ts'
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
  reads: string[][]
  links: LinkCall[]
  opened: string[][]
  started: string[][]
  stopped: string[][]
}

const ASKED: ServicesCallResult = { outcome: 'asked', why: '', answer: null }

function fake(reply: SpacesLinkResult = { outcome: 'changed', why: '', key: null }, call: ServicesCallResult = ASKED): Spaces & { calls: Calls } {
  const calls: Calls = { reads: [], links: [], opened: [], started: [], stopped: [] }
  return {
    calls,
    read: (space) => (calls.reads.push([...space]), Promise.resolve(mapOf(TREE, LINKS, STATES))),
    link: (one) => (calls.links.push(one), Promise.resolve(reply)),
    open: (path) => (calls.opened.push([...path]), Promise.resolve(null)),
    start: (node) => (calls.started.push([...node.path]), Promise.resolve(call)),
    stop: (node) => (calls.stopped.push([...node.path]), Promise.resolve(call)),
  }
}

const node = (key: string) => document.querySelector(`[data-map-node="${key}"]`) as HTMLElement
const button = (key: string, name: string | RegExp) => within(node(key)).getByRole('button', { name })

/** Eight sub-spaces, none linked, every one idle: what the person met on a space with eight sub-spaces. */
function unlinkedRead(): MapRead {
  const tree = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id, name: `Step ${id.toUpperCase()}`, children: [] }))
  const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: 'Nobody is on it, and it waits for nothing.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

/** The header's place items, as the page declares them and as a press reaches the Map. */
function placed() {
  const acts = createRef<{ up(depth: number): void; open(): void } | null>() as { current: { up(depth: number): void; open(): void } | null }
  acts.current = null
  const seen: Place[] = []
  return { acts, seen, last: () => seen.at(-1) ?? null }
}

describe('the Map is a numbered path', () => {
  test('at Root: the top-level spaces in their order, numbered, with an arrow where one waits for the one above; finished ones folded', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    /* The host's bar says where the canvas is: the page starts with the path itself. */
    expect(document.querySelector('h2')).toBeNull()
    const path = screen.getByRole('list', { name: 'The order, first to last' })
    expect([...path.querySelectorAll('[data-map-node]')].map((one) => one.getAttribute('data-map-node'))).toEqual(['design', 'build', 'ship'])
    expect([...path.querySelectorAll('[data-map-number]')].map((one) => one.textContent)).toEqual(['1', '2', '3'])
    expect(node('build').getAttribute('aria-label')).toStartWith('Step 2, Build, Working')
    expect([...path.querySelectorAll('[data-map-joint]')].map((one) => one.getAttribute('data-map-joint'))).toEqual(['follows', 'follows'])
    /* No "X waits for Y" rows outside the editor, and no "After" line where the arrow says it. */
    expect(document.querySelector('[data-map-edges]')).toBeNull()
    expect(document.querySelector('[data-map-after]')).toBeNull()
    expect(screen.getByText('Finished (1)')).toBeDefined()
  })

  test('each status is a labelled badge; a blocked one says what it waits for', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    const badge = (key: string) => node(key).querySelector('[data-state-badge]')!
    expect(badge('design').textContent).toBe('Done')
    expect(badge('build').textContent).toBe('Working')
    expect(badge('ship').textContent).toBe('Waiting for Build')
    expect(badge('design').getAttribute('title')).toBe('Done: Every conversation finished.')
    /* Every icon on a card is beside its word: no button is an icon alone, and no image stands for a state. */
    for (const one of document.querySelectorAll('[data-map-node] button')) expect(one.textContent?.trim()).not.toBe('')
    expect(document.querySelector('[data-map-node] [role="img"]')).toBeNull()
    expect(within(node('build')).getByText('A conversation is working.')).toBeDefined()
    expect(within(node('build')).getByText('Sub-spaces: 1 needs you · 1 waiting · 0 of 2 done')).toBeDefined()
    expect(within(node('build')).getByText('Shares with Design')).toBeDefined()
  })

  test('no developer words, no eye, no switch and no lock on the Map', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    const text = document.body.textContent ?? ''
    for (const word of ['carried from below', 'Stacked', '· yours', 'an agent’s', 'unmerged branch', 'Sub-spaces: with you', 'from below', 'Blocks:']) expect(text).not.toContain(word)
    expect(document.querySelector('[data-map-watched], [data-map-parent], [data-map-kehikko], svg[data-map-lines]')).toBeNull()
  })

  test('follows the canvas’s space and draws no heading of its own; reads the space shown', async () => {
    const spaces = fake()
    const one = placed()
    const { rerender } = render(<Screen host={host({ space: ['build'] })} spaces={spaces} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build/api'))
    expect(spaces.calls.reads.at(-1)).toEqual(['build'])
    expect(document.querySelector('[data-map-title]')).toBeNull()
    expect(one.last()).toBeNull()
    rerender(<Screen host={host({ space: ['design'] })} spaces={spaces} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('design/wire'))
  })

  test('“2 sub-spaces” goes into a card; the header goes back up or opens; the canvas is not moved', async () => {
    const spaces = fake()
    const one = placed()
    render(<Screen host={host()} spaces={spaces} onPlace={(p) => one.seen.push(p)} acts={one.acts} />)
    await waitFor(() => node('build'))
    fireEvent.click(button('build', '2 sub-spaces of Build: show them here'))
    await waitFor(() => node('build/api'))
    expect(one.last()).toEqual(['Root'])
    expect(screen.getByRole('heading', { name: 'Build' })).toBeDefined()
    const items = headerItems('all', one.last())
    expect(items.map((item) => item.id)).toEqual(['show', 'up', 'open'])
    expect(items.find((item) => item.id === 'open')?.agents).toBe(false)
    act(() => one.acts.current?.open())
    await waitFor(() => expect(spaces.calls.opened).toEqual([['build']]))
    expect(placePressed('up', 'up-0', one.last())).toEqual({ up: 0 })
    act(() => one.acts.current?.up(0))
    await waitFor(() => node('design'))
    expect(one.last()).toBeNull()
    expect(document.querySelector('h2')).toBeNull()
  })

  test('a space with no sub-spaces has no button to go into it', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('ship'))
    expect(node('ship').querySelector('[data-map-into]')).toBeNull()
  })
})

describe('run from the Map', () => {
  /** Build idle, so it can be started; the rest as in the fixture. */
  function startable(call: ServicesCallResult = ASKED) {
    const spaces = fake(undefined, call)
    let state: 'idle' | 'working' = 'idle'
    spaces.read = (space) => {
      spaces.calls.reads.push([...space])
      return Promise.resolve(mapOf(TREE, LINKS, { ...STATES, states: STATES.states.map((row) => (row.space.join('/') === 'build' ? { ...row, state, why: state === 'working' ? 'A conversation is working.' : '' } : row)) }))
    }
    return { spaces, work: () => (state = 'working') }
  }

  test('Start on a card asks Kehikot to start work in that space, on the person’s press; the dialog is said', async () => {
    const { spaces } = startable()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    expect(spaces.calls.started).toEqual([])
    fireEvent.click(button('build', 'Start agent work in Build'))
    await waitFor(() => expect(spaces.calls.started).toEqual([['build']]))
    await waitFor(() => within(node('build')).getByText('Choose the agent and confirm in Kehikot’s dialog.'))
  })

  test('once the work Map started runs, the card offers Stop; its note goes with the old state', async () => {
    const { spaces, work } = startable()
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    fireEvent.click(button('build', 'Start agent work in Build'))
    await waitFor(() => within(node('build')).getByText('Choose the agent and confirm in Kehikot’s dialog.'))
    work()
    rerender(<Screen host={host({ spacesStamp: 'spaces 2' })} spaces={spaces} />)
    await waitFor(() => button('build', 'Stop the work Map started in Build'))
    expect(within(node('build')).queryByText('Choose the agent and confirm in Kehikot’s dialog.')).toBeNull()
    fireEvent.click(button('build', 'Stop the work Map started in Build'))
    await waitFor(() => expect(spaces.calls.stopped).toEqual([['build']]))
  })

  test('work Map did not start shows Open, not Stop: no error to meet', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('build'))
    expect(within(node('build')).queryByRole('button', { name: /^Stop/ })).toBeNull()
    expect(within(node('build')).queryByRole('button', { name: /^Start/ })).toBeNull()
    fireEvent.click(button('build', 'Open Build on its kehikko'))
    await waitFor(() => expect(node('build')).not.toBeNull())
  })

  test('a blocked or done space only opens', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('ship'))
    for (const key of ['ship', 'design']) expect([...node(key).querySelectorAll('[data-map-action]')].map((one) => one.getAttribute('data-map-action'))).toEqual(['open'])
  })

  test('a start nothing can do says what to do, in one line on the card', async () => {
    const { spaces } = startable({ outcome: 'unavailable', why: 'Nothing on this computer that is in use provides that.', answer: null })
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('build'))
    fireEvent.click(button('build', 'Start agent work in Build'))
    await waitFor(() => within(node('build')).getByRole('alert'))
    expect(within(node('build')).getByRole('alert').textContent).toBe('No agent is in use here to start it. Put an agent module on this kehikko, then press Start again.')
  })

  test('Open is the person’s own press, with the space', async () => {
    const spaces = fake()
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('ship'))
    fireEvent.click(button('ship', 'Open Ship on its kehikko'))
    await waitFor(() => expect(spaces.calls.opened).toEqual([['ship']]))
  })
})

describe('reading: news-driven, one at a time, and a failure says what to do', () => {
  test('re-reads when the host says the spaces changed, and not otherwise', async () => {
    const spaces = fake()
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    const before = spaces.calls.reads.length
    rerender(<Screen host={host()} spaces={spaces} />)
    rerender(<Screen host={host({ spacesStamp: 'spaces * 2026-12-08T10:00:00Z' })} spaces={spaces} />)
    await waitFor(() => expect(spaces.calls.reads.length).toBe(before + 1))
  })

  test('news while a read is out asks for ONE more read after it, never a pile', async () => {
    const spaces = fake()
    const answers: (() => void)[] = []
    let out = 0
    let most = 0
    spaces.read = (space) => {
      spaces.calls.reads.push([...space])
      out += 1
      most = Math.max(most, out)
      return new Promise((resolve) => answers.push(() => (out -= 1, resolve(mapOf(TREE, LINKS, STATES)))))
    }
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => expect(answers.length).toBe(1))
    for (let n = 1; n <= 5; n += 1) rerender(<Screen host={host({ spacesStamp: `spaces ${n}` })} spaces={spaces} />)
    await act(async () => answers.shift()!())
    await waitFor(() => expect(answers.length).toBe(1))
    await act(async () => answers.shift()!())
    await waitFor(() => node('design'))
    expect(spaces.calls.reads.length).toBe(2)
    expect(most).toBe(1)
  })

  test('a read that timed out says Kehikot is busy, quietly, with Retry, and keeps the Map it had', async () => {
    const spaces = fake()
    let fail = false
    spaces.read = (space) => (spaces.calls.reads.push([...space]), fail ? Promise.reject(new HostRefused({ reason: 'silent', error: 'The host was asked spaces.states and had not answered 12 seconds later.' })) : Promise.resolve(mapOf(TREE, LINKS, STATES)))
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    fail = true
    rerender(<Screen host={host({ spacesStamp: 'spaces 2' })} spaces={spaces} />)
    await waitFor(() => document.querySelector('[data-map-read-failed]'))
    const failed = document.querySelector('[data-map-read-failed]') as HTMLElement
    expect(failed.textContent).toContain('Kehikot is busy and didn’t answer; the map will update when it does.')
    expect(failed.textContent).not.toMatch(/spaces\.(states|tree)|seconds/)
    /* The Map it had is still there, so the line is a note, not an alarm. */
    expect(failed.getAttribute('role')).toBe('status')
    expect(node('design')).not.toBeNull()
    fail = false
    fireEvent.click(within(failed).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(document.querySelector('[data-map-read-failed]')).toBeNull())
  })

  test('a slow re-read keeps the Map with a quiet “Updating…”, never an error', async () => {
    const spaces = fake()
    let slow = false
    spaces.read = (space) => (spaces.calls.reads.push([...space]), new Promise((resolve) => setTimeout(() => resolve(mapOf(TREE, LINKS, STATES)), slow ? 1800 : 0)))
    const { rerender } = render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('design'))
    slow = true
    rerender(<Screen host={host({ spacesStamp: 'spaces 2' })} spaces={spaces} />)
    await waitFor(() => document.querySelector('[data-map-updating]'), { timeout: 1700 })
    expect(document.querySelector('[role="alert"]')).toBeNull()
    expect(node('design')).not.toBeNull()
    await waitFor(() => expect(document.querySelector('[data-map-updating]')).toBeNull(), { timeout: 1000 })
  })

  test('links that do not read say what that means', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE, { edges: [], off: 'space-links.json is not valid JSON; fix or remove it' }, STATES))
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => document.querySelector('[data-map-links-off]'))
    expect(document.querySelector('[data-map-links-off]')!.textContent).toBe('The links of this project cannot be read, so no order is shown. space-links.json is not valid JSON; fix or remove it.')
  })
})

describe('editing the links', () => {
  const openEditor = async () => {
    await waitFor(() => node('design'))
    fireEvent.click(screen.getByRole('button', { name: /^Edit links/ }))
    await waitFor(() => document.querySelector('[data-map-editor-body]'))
  }

  test('folded under “Edit links”, which says how many an agent added to review; the meanings are said only inside', async () => {
    render(<Screen host={host()} spaces={fake()} />)
    await waitFor(() => node('design'))
    expect(screen.getByRole('button', { name: 'Edit links · 1 to review' })).toBeDefined()
    expect(document.body.textContent).not.toContain('Waits for: a step starts')
    await openEditor()
    expect(document.body.textContent).toContain('Waits for: a step starts once the one it waits for is done.')
    expect(document.body.textContent).toContain('Shares with: the two see each other’s work; neither waits.')
    const edges = screen.getByRole('list', { name: 'Links' })
    expect(within(edges).getByText('Build waits for Design')).toBeDefined()
    expect(within(edges).getByText('Added by Claude: “Ship needs the build” Can start before Build is merged.')).toBeDefined()
    expect(within(edges).getByText('Set between spaces inside these two. Change it there.')).toBeDefined()
    /* No native select: the pickers are shadcn's. */
    expect(document.querySelector('select:not([aria-hidden="true"])')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Step' })).toBeDefined()
  })

  test('the person’s link edits are spaces.link calls on their press; a no is said in one line', async () => {
    const spaces = fake({ outcome: 'declined', why: 'That would make a loop.', key: null })
    render(<Screen host={host()} spaces={spaces} />)
    await openEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Take back: Ship waits for Build' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start before merge: Build waits for Design' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove: Build waits for Design' }))
    /* "Build waits for Design" is the picker's starting link; Add asks for it. */
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(spaces.calls.links.length).toBe(4))
    expect(spaces.calls.links).toEqual([
      { act: 'take-back', from: ['build'], to: ['ship'], kind: 'blocks' },
      { act: 'stack', from: ['design'], to: ['build'], kind: 'blocks' },
      { act: 'remove', from: ['design'], to: ['build'], kind: 'blocks' },
      { act: 'add', from: ['design'], to: ['build'], kind: 'blocks' },
    ])
    await waitFor(() => screen.getByText('Not changed. That would make a loop.'))
  })

  test('only real sub-spaces are offered to link', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS }))
    render(<Screen host={host({ space: ['build'] })} spaces={spaces} />)
    await waitFor(() => node('build/api'))
    fireEvent.click(screen.getByRole('button', { name: /^Edit links/ }))
    await waitFor(() => document.querySelector('[data-map-editor-body]'))
    expect([...document.querySelectorAll('[data-map-node]')].map((one) => one.getAttribute('data-map-node'))).toEqual(['build/api', 'build/ui'])
    expect(document.body.textContent).not.toContain('Write the docs')
    expect(screen.getByRole('combobox', { name: 'Step' }).textContent).toBe('UI')
    expect(screen.getByRole('combobox', { name: 'Other step' }).textContent).toBe('API')
  })
})

describe('no blank Map, and the rest', () => {
  test('sub-spaces with no order: the get-started panel above the cards names the host’s roadmap skill; no numbers', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(unlinkedRead())
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('h'))
    const panel = document.querySelector('[data-map-get-started]') as HTMLElement
    const cards = document.querySelector('[data-map-loose]') as HTMLElement
    expect(panel.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(panel).getByText('/kehikko-spaces')).toBeDefined()
    expect(panel.textContent).toContain('These sub-spaces have no order yet.')
    expect(document.querySelector('[data-map-path], [data-map-number]')).toBeNull()
    expect(document.body.textContent).not.toContain('Not in the order yet')
    expect(document.body.textContent).not.toContain('Nobody is on it')
    expect(node('a').querySelector('[data-state-badge]')!.textContent).toBe('Not started')
    expect(within(node('a')).getByRole('button', { name: 'Start agent work in Step A' })).toBeDefined()
  })

  test('the panel spells the command the way the kehikko’s agent runs skills', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(unlinkedRead())
    render(<Screen host={host({ agent: { name: 'Codex', skillPrefix: '$' } })} spaces={spaces} />)
    await waitFor(() => node('h'))
    const panel = document.querySelector('[data-map-get-started]') as HTMLElement
    expect(within(panel).getByText('$kehikko-spaces')).toBeDefined()
    expect(panel.textContent).toContain('Type $kehikko-spaces in Codex.')
  })

  test('a space with no sub-spaces offers the same skill to plan them, at any depth', async () => {
    for (const space of [['ship'], ['build', 'api']]) {
      const { unmount } = render(<Screen host={host({ space })} spaces={fake()} />)
      await waitFor(() => document.querySelector('[data-map-get-started]'))
      expect(document.querySelector('[data-map-get-started]')!.textContent).toContain('has no sub-spaces yet. An agent can plan them for you')
      expect(document.querySelector('[data-map-node]')).toBeNull()
      unmount()
    }
  })

  test('one sub-space alone has nothing to link: no panel, no editor', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf({ tree: [{ id: 'x', name: 'X', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }))
    render(<Screen host={host()} spaces={spaces} />)
    await waitFor(() => node('x'))
    expect(document.querySelector('[data-map-get-started], [data-map-editor]')).toBeNull()
  })

  test('Not done hides the done sub-spaces', async () => {
    render(<Screen host={host()} spaces={fake()} showing="not-done" />)
    await waitFor(() => node('build'))
    expect(node('design')).toBeNull()
  })

  test('a name is drawn as text, never as markup', async () => {
    const spaces = fake()
    spaces.read = () => Promise.resolve(mapOf({ tree: [{ id: 'x', name: '<b>bold</b>', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }))
    render(<Screen host={host()} spaces={spaces} />)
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
