import { afterEach, describe, expect, test } from 'bun:test'
import { createElement } from 'react'
import { act, cleanup, render, waitFor } from '@testing-library/react'

import { Screen } from '../src/app.tsx'
import { spacesOf } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { LINKS, STATES, TREE } from './fixture.ts'

afterEach(cleanup)

/** A host that answers the three reads after `delay` ms and counts what it was asked, by method. */
function counting(delay = 0) {
  const asked: Record<string, number> = {}
  const out = { now: 0, most: 0 }
  const answers: Record<string, unknown> = { 'spaces.tree': TREE, 'spaces.links': LINKS, 'spaces.states': STATES }
  const request = (method: string) => {
    asked[method] = (asked[method] ?? 0) + 1
    if (method === 'spaces.tree') out.most = Math.max(out.most, ++out.now)
    return new Promise<unknown>((resolve) =>
      setTimeout(() => {
        if (method === 'spaces.tree') out.now -= 1
        resolve(answers[method] ?? {})
      }, delay),
    )
  }
  return { asked, out, request: request as Host['request'] }
}

const host = (request: Host['request'], over: Partial<Host> = {}): Host => ({
  where: 'hosted',
  project: 'Thesis',
  projectPath: '/work/thesis',
  theme: 'light',
  header: () => {},
  request,
  space: null,
  spacesStamp: 's0',
  agent: null,
  ...over,
})

describe('spaces.tree is asked once, and again only on the host’s news of the spaces', () => {
  test('the same news stamp reuses the tree and links; going into a space asks only for its states', async () => {
    const { asked, request } = counting()
    const spaces = spacesOf(request)
    await spaces.read([], 's1')
    await spaces.read([], 's1')
    await spaces.read(['build'], 's1')
    expect(asked['spaces.tree']).toBe(1)
    expect(asked['spaces.links']).toBe(1)
    expect(asked['spaces.states']).toBe(3)
    await spaces.read(['build'], 's2')
    expect(asked['spaces.tree']).toBe(2)
  })

  test('30 news while the host is slow, and 6 moves in and out: one tree ask out at a time, none for a move', async () => {
    const { asked, out, request } = counting(20)
    const { rerender } = render(createElement(Screen, { host: host(request) }))
    await waitFor(() => expect(document.querySelector('[data-map-node="design"]')).not.toBeNull())
    for (let n = 1; n <= 30; n += 1) {
      rerender(createElement(Screen, { host: host(request, { spacesStamp: `s${n}` }) }))
      await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
    }
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    const afterNews = asked['spaces.tree']!
    for (let n = 0; n < 6; n += 1) {
      rerender(createElement(Screen, { host: host(request, { spacesStamp: 's30', space: n % 2 ? null : ['build'] }) }))
      await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    }
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    /* Before: one ask of each per news and per move, each started whatever was still out, so a frozen host
       piled them up (37 here). Now: one read at a time, one more after it for whatever news came meanwhile, and none for a move. */
    expect(out.most).toBe(1)
    expect(asked['spaces.tree']).toBe(afterNews)
    expect(afterNews).toBeLessThan(30)
    console.log(`spaces.tree asks for 30 news and 6 moves: ${asked['spaces.tree']}, at most ${out.most} out at once (before: 37, a new one per news whatever was still out)`)
  })
})
