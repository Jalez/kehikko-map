import { afterEach, describe, expect, test } from 'bun:test'
import { createElement } from 'react'
import { act, cleanup, render, waitFor } from '@testing-library/react'

import { Screen } from '../src/app.tsx'
import { trackerAtOf, type Host } from '../src/wire/use-kehikot.ts'
import { LINKS, STATES, TREE, trackerRow } from './fixture.ts'

afterEach(cleanup)

/*
 * PERFORMANCE measured it live (2026-12-16): the Map asked tracker.get 107 times in 8 minutes at rest, 11 at a time
 * (one per node) once a minute, because the host moved `context.tracker.at` on every scheduled read of its trackers
 * though nothing had changed. The Map now follows `changedAt` (protocol 2.182.0), which such a read leaves where it was.
 */
describe('what each node holds is asked again only when the reading changed', () => {
  test('trackerAtOf: changedAt where the host says it, else at from an older host', () => {
    expect(trackerAtOf({ at: '2026-12-16T03:01:00.000Z', refreshing: false, changedAt: '2026-12-16T02:00:00.000Z' })).toBe('2026-12-16T02:00:00.000Z')
    expect(trackerAtOf({ at: '2026-12-16T03:01:00.000Z', refreshing: false })).toBe('2026-12-16T03:01:00.000Z')
    expect(trackerAtOf(undefined)).toBeNull()
  })

  test('an idle Map asks tracker.get 0 times over 10 reads that changed nothing; a real change still reaches the page', async () => {
    let title = 'First title'
    let gets = 0
    const answers: Record<string, unknown> = { 'spaces.tree': TREE, 'spaces.links': LINKS, 'spaces.states': STATES }
    const request = ((method: string, params: { space?: string[] }) => {
      if (method !== 'tracker.get') return Promise.resolve(answers[method] ?? {})
      gets += 1
      return Promise.resolve({ rows: params.space?.[0] === 'build' ? [trackerRow({ number: 12, title })] : [], missing: [] })
    }) as unknown as Host['request']
    const changedAt = '2026-12-16T02:00:00.000Z'
    const hostAt = (at: string, changed: string): Host => ({
      where: 'hosted',
      project: 'Thesis',
      projectPath: '/work/thesis',
      theme: 'light',
      header: () => {},
      request,
      space: null,
      spacesStamp: 's0',
      agent: null,
      trackerAt: trackerAtOf({ at, refreshing: false, changedAt: changed }),
      legend: false,
      showLegend: () => {},
    })

    const { rerender } = render(createElement(Screen, { host: hostAt('2026-12-16T02:00:00.000Z', changedAt) }))
    await waitFor(() => expect(document.querySelector('[data-map-node="build"]')).not.toBeNull())
    await waitFor(() => expect(gets).toBeGreaterThan(0))
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    const nodes = gets

    /* Ten scheduled reads, a minute apart, that found everything as it was: `at` moves, `changedAt` does not. */
    for (let minute = 1; minute <= 10; minute += 1) {
      rerender(createElement(Screen, { host: hostAt(`2026-12-16T02:${String(minute).padStart(2, '0')}:00.000Z`, changedAt) }))
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
    }
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    const atRest = gets - nodes
    expect(atRest).toBe(0)

    /* A real change: one ask per node shown, once, and the page shows it. */
    title = 'Renamed on the tracker'
    rerender(createElement(Screen, { host: hostAt('2026-12-16T02:11:00.000Z', '2026-12-16T02:11:00.000Z') }))
    await waitFor(() => expect(gets - nodes).toBe(nodes))
    await waitFor(() => expect(document.body.innerHTML).toContain('Renamed on the tracker'))
    console.log(`tracker.get over 10 reads that changed nothing: ${atRest} (before: ${nodes * 10}, ${nodes} a read); on a real change: ${gets - nodes}`)
  })
})
