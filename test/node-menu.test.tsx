import { afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'

import { Screen } from '../src/app.tsx'
import { linkRowsOf, menuOf, picksOf, stepIn, summaryState, type Box, type MenuOf } from '../src/tiles.ts'
import { eachNode, flowOf, mapOf, type MapNode } from '../src/map.ts'
import { spacesOf } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { LINKS, STATES, TREE_SECTIONED } from './fixture.ts'
import { standIn } from './stand-in.ts'

afterEach(cleanup)

/*
 * The node's menu, every tile pressed against the stand-in host (test/stand-in.ts), which answers as Kehikot does and
 * keeps what it was told, with a news stamp that never moves: what the Map shows after a press comes from its own
 * answer. Each tile sends its method, says a refusal in the host's words, and the node shows the change.
 */

function host(request: Host['request'], over: Partial<Host> = {}): Host {
  return {
    where: 'hosted',
    project: 'Thesis',
    projectPath: '/work/thesis',
    theme: 'light',
    header: () => {},
    request,
    space: null,
    spacesStamp: 'fixed',
    agent: null,
    trackerAt: null,
    legend: false,
    showLegend: () => {},
    ...over,
  }
}

function mapped(view: 'canvas' | 'list' = 'canvas', before: (stand: ReturnType<typeof standIn>) => void = () => {}) {
  const stand = standIn()
  before(stand)
  const spaces = spacesOf(stand.request)
  const drawn = render(<Screen host={host(stand.request)} spaces={spaces} view={view} />)
  return { stand, spaces, drawn, again: (stamp: string) => drawn.rerender(<Screen host={host(stand.request, { spacesStamp: stamp })} spaces={spaces} view={view} />) }
}

const node = (key: string) => document.querySelector(`[data-map-node="${key}"]`) as HTMLElement
const tile = (key: string, id: string) => document.querySelector(`[data-map-node-menu="${key}"] [data-map-tile="${id}"]`) as HTMLElement
const said = () => document.querySelector('[data-map-said]') as HTMLElement | null
const edgeBy = (words: string) => [...document.querySelectorAll('[data-map-edge]')].find((one) => one.getAttribute('aria-label')?.startsWith(words)) as HTMLElement | undefined
const found = (selector: string) =>
  waitFor(() => {
    const one = document.querySelector(selector)
    expect(one === null).toBe(false)
    return one as HTMLElement
  })
const gone = (selector: string) => expect(document.querySelector(selector) === null).toBe(true)
/** Open a node's menu as the keyboard does, and wait for its tiles. */
async function opened(key: string) {
  fireEvent.keyDown(document.querySelector(`[data-map-open-menu="${key}"]`)!, { key: 'Enter' })
  return found(`[data-map-node-menu="${key}"] [data-map-tile]`)
}
async function press(key: string, id: string) {
  fireEvent.click(await found(`[data-map-node-menu="${key}"] [data-map-tile="${id}"]`))
}

describe('the node menu, against the stand-in host', () => {
  test('its tiles: Run, Space and Links, each a word or two; one that cannot be pressed is dimmed and says why', async () => {
    mapped()
    await waitFor(() => node('ship'))
    await opened('ship')
    const groups = [...document.querySelectorAll('[data-map-node-menu="ship"] [data-map-tile-group]')]
    expect(groups.map((one) => one.querySelector('h3')!.textContent)).toEqual(['Run', 'Space', 'Links'])
    expect(groups.map((one) => [...one.querySelectorAll('[data-map-tile]')].map((tile) => tile.textContent))).toEqual([
      ['Open', 'Start', 'Stop', 'Cancel', 'Go in'],
      ['Summary', 'Section'],
      ['Waits for', 'Shares', 'Links'],
    ])
    const off = [...document.querySelectorAll('[data-map-node-menu="ship"] [data-map-tile][aria-disabled="true"]')].map((one) => one.getAttribute('data-map-tile'))
    /* Nothing of Ship waits in a queue (the stand-in answers no `spaces.runs`): Cancel is dimmed, saying so. */
    expect(off).toEqual(['start', 'stop', 'cancel', 'into'])
    expect(tile('ship', 'cancel').getAttribute('aria-label')).toBe('Cancel. Cancel a start waiting to work in Ship. Nothing waits to start in Ship.')
    /* Ship may start on Build’s unmerged branch, so the Map holds nothing against it; the host says why it is blocked. */
    expect(tile('ship', 'start').getAttribute('aria-label')).toBe('Start. Start agent work in Ship. Waits for Build.')
    /* The reason is the tooltip too, on keyboard focus; a press on it does nothing. */
    act(() => tile('ship', 'start').focus())
    await waitFor(() => expect(document.querySelector('[data-map-tile-tip="start"]')?.textContent).toBe('Start agent work in Ship. Waits for Build.'))
    expect(tile('ship', 'start').className).toContain('opacity-50')
    fireEvent.click(tile('ship', 'start'))
    expect(document.querySelector('[data-map-node-menu="ship"]')).not.toBeNull()
  })

  test('Open goes to the space (view.goto), the menu closes and focus is back on the node; a refusal is said', async () => {
    const { stand } = mapped()
    await waitFor(() => node('ship'))
    await opened('ship')
    await press('ship', 'open')
    await waitFor(() => expect(stand.sent('view.goto')).toHaveLength(1))
    await waitFor(() => gone('[data-map-node-menu]'))
    await waitFor(() => expect(document.activeElement?.getAttribute('data-map-open-menu')).toBe('ship'))
    stand.refuse('view.goto', 'That kehikko is closed.')
    await opened('ship')
    await press('ship', 'open')
    await waitFor(() => expect(said()?.textContent).toBe('Could not open Ship. That kehikko is closed.'))
  })

  test('Start asks Kehikot (services.call); once work runs there, Stop does; Go in shows the sub-spaces', async () => {
    const { stand, again } = mapped('canvas', (stand) => stand.state(['design'], 'idle'))
    await waitFor(() => node('design'))
    await opened('design')
    expect(tile('design', 'start').getAttribute('aria-label')).toBe('Start. Start agent work in Design')
    await press('design', 'start')
    await waitFor(() => expect(stand.sent('services.call')).toHaveLength(1))
    await waitFor(() => expect(said()?.textContent).toBe('Choose the agent and confirm in Kehikot’s dialog.'))
    stand.state(['design'], 'working')
    again('moved')
    await waitFor(() => expect(node('design').getAttribute('data-state')).toBe('working'))
    await opened('design')
    expect(tile('design', 'start').getAttribute('aria-disabled')).toBe('true')
    await press('design', 'stop')
    await waitFor(() => expect(stand.sent('services.call')).toHaveLength(2))
    await opened('design')
    await press('design', 'into')
    await waitFor(() => node('design/wire'))
  })

  test('Summary of a space with none: no error on opening, only the limit as a hint; the refusal after an empty Save, or after emptying what was typed', async () => {
    const { stand } = mapped()
    await waitFor(() => node('ship'))
    const said = () => document.querySelector('[data-map-summary-said]') as HTMLElement
    const field = async () => (await found('[data-map-summary-field="ship"]')) as HTMLTextAreaElement
    const NEEDS = 'A space needs a summary: what the space provides, in at most 10 words.'
    /* Opened empty: a quiet hint, nothing marked wrong, Save pressable. */
    await opened('ship')
    await press('ship', 'summary')
    let at = await field()
    expect(at.value).toBe('')
    expect(said().textContent).toBe('Up to 10 words')
    expect(said().className).toContain('text-muted-foreground')
    expect(at.getAttribute('aria-invalid')).toBeNull()
    expect(tile('ship', 'save').getAttribute('aria-disabled')).toBeNull()
    /* Save pressed on it: now the refusal, and nothing sent. */
    fireEvent.click(tile('ship', 'save'))
    expect(said().textContent).toBe(NEEDS)
    expect(said().className).toContain('text-destructive')
    expect(at.getAttribute('aria-invalid')).toBe('true')
    expect(stand.sent('spaces.describe')).toHaveLength(0)
    /* Opened again: the hint again. Typed, then emptied: the refusal. */
    fireEvent.keyDown(at, { key: 'Escape' })
    await waitFor(() => gone('[data-map-node-menu]'))
    await opened('ship')
    await press('ship', 'summary')
    at = await field()
    expect(said().textContent).toBe('Up to 10 words')
    fireEvent.change(at, { target: { value: 'Puts' } })
    expect(said().textContent).toBe('1 of 10 words')
    fireEvent.change(at, { target: { value: '' } })
    expect(said().textContent).toBe(NEEDS)
    expect(tile('ship', 'save').getAttribute('aria-disabled')).toBe('true')
  })

  test('Summary: the field counts the words and says, in the protocol’s words, one that would not be taken; Enter sends it and the node shows it', async () => {
    const { stand } = mapped()
    await waitFor(() => node('build'))
    await opened('build')
    await press('build', 'summary')
    const field = (await found('[data-map-summary-field="build"]')) as HTMLTextAreaElement
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe('The API and its pages, ready to ship')
    expect(document.querySelector('[data-map-summary-said]')!.textContent).toBe('8 of 10 words')
    fireEvent.change(field, { target: { value: 'one two three four five six seven eight nine ten eleven' } })
    expect(document.querySelector('[data-map-summary-said]')!.textContent).toBe('A space’s summary is what the space provides, in at most 10 words; this one has 11.')
    expect(tile('build', 'save').getAttribute('aria-disabled')).toBe('true')
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(stand.sent('spaces.describe')).toHaveLength(0)
    fireEvent.change(field, { target: { value: '  Serves the API  ' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    await waitFor(() => expect(stand.sent('spaces.describe')).toEqual([{ space: ['build'], summary: 'Serves the API' }]))
    await waitFor(() => expect(document.querySelector('[data-map-summary="build"]')?.textContent).toBe('Serves the API'))
    stand.refuse('spaces.describe', 'Build is not yours to describe.')
    await opened('build')
    await press('build', 'summary')
    fireEvent.click(await found('[data-map-node-menu="build"] [data-map-tile="save"]'))
    await waitFor(() => expect(said()?.textContent).toBe('Not changed. Build is not yours to describe.'))
  })

  test('Section moves a sub-space (spaces.sections) and it shows in its new column at once', async () => {
    const { stand } = mapped('list')
    const columnOf = (key: string) => node(key)?.closest('[data-map-column]')?.getAttribute('data-map-column')
    await waitFor(() => expect(columnOf('ship')).toBe('section:release'))
    await opened('ship')
    await press('ship', 'section')
    await press('ship', 'section:make')
    await waitFor(() => expect(stand.sent('spaces.sections')).toEqual([{ act: 'place', space: [], child: 'ship', section: 'make' }]))
    await waitFor(() => expect(columnOf('ship')).toBe('section:make'))
  })

  test('Waits for and Shares add the line (spaces.link), drawn at once; the host’s refusal is said', async () => {
    const { stand } = mapped()
    await waitFor(() => node('ship'))
    await opened('ship')
    await press('ship', 'waits')
    await press('ship', 'waits:design')
    await waitFor(() => expect(stand.sent('spaces.link')).toEqual([{ act: 'add', from: ['design'], to: ['ship'], kind: 'blocks' }]))
    await waitFor(() => expect(edgeBy('Ship waits for Design')).toBeDefined())
    await opened('design')
    await press('design', 'shares')
    await press('design', 'shares:ship')
    await waitFor(() => expect(edgeBy('Design and Ship share work')).toBeDefined())
    stand.refuse('spaces.link', 'That would make a loop.')
    await opened('design')
    await press('design', 'waits')
    await press('design', 'waits:ship')
    await waitFor(() => expect(said()?.textContent).toBe('Not changed. That would make a loop.'))
  })

  test('Links: Early start is a switch that flips with one press and stays open; Keep link keeps an agent’s; Unlink takes it back', async () => {
    const { stand } = mapped()
    await waitFor(() => node('ship'))
    await opened('ship')
    await press('ship', 'links')
    const early = () => document.querySelector('[data-map-node-menu="ship"] [data-map-tile^="early:"]') as HTMLElement
    await waitFor(() => expect(early().getAttribute('role')).toBe('switch'))
    expect([...document.querySelectorAll('[data-map-node-menu="ship"] [data-map-tile]')].map((one) => one.textContent)).toEqual(['', 'Early start', 'Keep link', 'Unlink'])
    expect(early().getAttribute('aria-checked')).toBe('true')
    expect(early().className).toContain('bg-primary')
    fireEvent.click(early())
    await waitFor(() => expect(stand.sent('spaces.link').at(-1)).toMatchObject({ act: 'unstack' }))
    await waitFor(() => expect(early().getAttribute('aria-checked')).toBe('false'))
    expect(early().className).toContain('ring-primary')
    fireEvent.click(early())
    await waitFor(() => expect(early().getAttribute('aria-checked')).toBe('true'))
    await press('ship', `keep:${early().getAttribute('data-map-tile')!.slice('early:'.length)}`)
    await waitFor(() => expect(stand.sent('spaces.link').at(-1)).toMatchObject({ act: 'keep' }))
    await waitFor(() => gone('[data-map-node-menu]'))
    await opened('ship')
    await press('ship', 'links')
    await waitFor(() => expect(document.querySelector('[data-map-node-menu="ship"] [data-map-tile^="keep:"]') === null).toBe(true))
    fireEvent.click(await found('[data-map-node-menu="ship"] [data-map-tile^="unlink:"]'))
    await waitFor(() => expect(stand.sent('spaces.link').at(-1)).toMatchObject({ act: 'remove', from: ['build'], to: ['ship'] }))
    await waitFor(() => expect(edgeBy('Ship waits for Build')).toBeUndefined())
    await opened('ship')
    expect(tile('ship', 'links').getAttribute('aria-disabled')).toBe('true')
  })

  test('the keyboard: focus starts on the first tile, arrows move between tiles, a page’s Back returns, Escape closes with focus on the node', async () => {
    mapped()
    await waitFor(() => node('ship'))
    await opened('ship')
    await waitFor(() => expect(document.activeElement?.getAttribute('data-map-tile')).toBe('open'))
    const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name })
    key('ArrowRight')
    /* Dimmed tiles are still reached, so their tooltip can say why. */
    expect(document.activeElement?.getAttribute('data-map-tile')).toBe('start')
    key('End')
    expect(document.activeElement?.getAttribute('data-map-tile')).toBe('links')
    key('Home')
    expect(document.activeElement?.getAttribute('data-map-tile')).toBe('open')
    key('ArrowLeft')
    expect(document.activeElement?.getAttribute('data-map-tile')).toBe('open')
    await press('ship', 'waits')
    await waitFor(() => expect(document.activeElement?.getAttribute('data-map-tile')).toBe('waits:design'))
    await press('ship', 'back')
    await waitFor(() => expect(document.activeElement?.getAttribute('data-map-tile')).toBe('open'))
    key('Escape')
    await waitFor(() => gone('[data-map-node-menu]'))
    await waitFor(() => expect(document.activeElement?.getAttribute('data-map-open-menu')).toBe('ship'))
  })
})

describe('the node menu’s rules', () => {
  const read = mapOf(TREE_SECTIONED, LINKS, STATES)
  const flow = flowOf(read, [])
  const names = new Map(eachNode(read.nodes).map((one) => [one.key, one.name]))
  const byKey = (key: string) => flow.nodes.find((one) => one.key === key) as MapNode
  const of = (over: Partial<MenuOf> = {}): MenuOf => ({ started: false, waiting: [], siblings: flow.nodes, sections: flow.sections, edges: flow.edges, queued: [], ...over })

  test('why each tile is off', () => {
    const off = (node: MapNode, over: Partial<MenuOf> = {}) => Object.fromEntries(menuOf(node, of(over)).flatMap((group) => group.tiles.map((one) => [one.id, one.off])))
    expect(off(byKey('ship'), { waiting: [byKey('build')] })).toMatchObject({ start: 'Blocked: waits for Build.', stop: 'Map stops only work it started there, and none of it is running.', into: 'Ship has no sub-spaces.', links: null })
    expect(off(byKey('build'))).toMatchObject({ start: 'Work is already going on there.', stop: expect.any(String), into: null })
    expect(off(byKey('build'), { started: true })).toMatchObject({ stop: null })
    expect(off(byKey('design'))).toMatchObject({ start: 'Design is done.' })
    expect(off(byKey('ship'), { siblings: [byKey('ship')], sections: [], edges: [] })).toMatchObject({
      waits: 'Ship has no other sub-space beside it to link to.',
      shares: 'Ship has no other sub-space beside it to link to.',
      section: 'There are no sections here. Add one with “Add a section”.',
      links: 'Ship has no links you can change here.',
    })
    const you = { ...byKey('ship'), state: 'you' as const }
    expect(off(you)).toMatchObject({ start: 'Ship needs your answer first: Open goes there.' })
  })

  test('the picks: each other sub-space once, the one already linked dimmed; each section, where it is dimmed, and none', () => {
    expect(picksOf('waits', byKey('ship'), of()).map((one) => [one.title, one.off])).toEqual([
      ['Design', null],
      ['Build', 'Ship waits for Build already.'],
    ])
    expect(picksOf('shares', byKey('ship'), of()).map((one) => one.call)).toEqual([
      { link: { act: 'add', from: ['ship'], to: ['design'], kind: 'shares' } },
      { link: { act: 'add', from: ['ship'], to: ['build'], kind: 'shares' } },
    ])
    expect(picksOf('section', byKey('ship'), of()).map((one) => [one.title, one.off !== null])).toEqual([
      ['Release', true],
      ['Make', false],
      ['Later', false],
      ['No section', false],
    ])
  })

  test('the links page: an agent’s early waits-for line has Early start (on), Keep link and Unlink (take back); a carried line none', () => {
    const rows = linkRowsOf(byKey('ship'), flow.edges, names)
    expect(rows.map((row) => row.said)).toEqual(['Ship waits for Build'])
    expect(rows[0]!.tiles.map((one) => [one.title, one.on, one.call.act])).toEqual([
      ['Early start', true, 'unstack'],
      ['Keep link', undefined, 'keep'],
      ['Unlink', undefined, 'take-back'],
    ])
    expect(linkRowsOf(byKey('design'), flow.edges, names).map((row) => [row.said, row.tiles.map((one) => one.title)])).toEqual([['Build waits for Design', ['Early start', 'Unlink']]])
  })

  test('the summary’s count and refusal are the protocol’s', () => {
    expect(summaryState('Serves the API')).toEqual({ words: 3, refused: null, said: '3 of 10 words', wrong: false })
    expect(summaryState('  ').refused).toBe('A space needs a summary: what the space provides, in at most 10 words.')
    /* Empty and untouched: the limit as a hint, not an error; tried (typed or Save pressed): the protocol's refusal. */
    expect(summaryState('', false)).toMatchObject({ said: 'Up to 10 words', wrong: false })
    expect(summaryState('', true)).toMatchObject({ said: 'A space needs a summary: what the space provides, in at most 10 words.', wrong: true })
    expect(summaryState('Serves the API', false)).toMatchObject({ said: '3 of 10 words', wrong: false })
  })

  test('arrow keys in a grid that wraps: along a row, then the nearest tile in the row below or above; Home and End', () => {
    /* Three tiles in a row, then two (a heading between rows changes nothing: rows are worked out from the boxes). */
    const box = (x: number, y: number): Box => ({ x, y, width: 70, height: 70 })
    const boxes = [box(0, 0), box(74, 0), box(148, 0), box(0, 110), box(74, 110)]
    expect(stepIn(boxes, 0, 'ArrowRight')).toBe(1)
    expect(stepIn(boxes, 2, 'ArrowRight')).toBe(3)
    expect(stepIn(boxes, 4, 'ArrowRight')).toBe(4)
    expect(stepIn(boxes, 0, 'ArrowLeft')).toBe(0)
    expect(stepIn(boxes, 1, 'ArrowDown')).toBe(4)
    expect(stepIn(boxes, 2, 'ArrowDown')).toBe(4)
    expect(stepIn(boxes, 3, 'ArrowUp')).toBe(0)
    expect(stepIn(boxes, 3, 'ArrowDown')).toBe(3)
    expect(stepIn(boxes, 2, 'Home')).toBe(0)
    expect(stepIn(boxes, 0, 'End')).toBe(4)
    expect(stepIn(boxes, 0, 'a')).toBeNull()
  })
})
