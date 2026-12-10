import { describe, expect, test } from 'bun:test'

import { heldLine, heldOf, heldSaid, kindSaid, moreSaid, numberOf, restSaid, standingOf } from '../src/held.ts'
import { HELD, trackerRow } from './fixture.ts'

describe('what a node says it holds', () => {
  test('the number as its tracker writes it, and what it is called there', () => {
    expect(numberOf(trackerRow({ number: 12 }))).toBe('#12')
    expect(numberOf(trackerRow({ number: 41, kind: 'change' }))).toBe('#41')
    expect(numberOf(trackerRow({ number: 56, tracker: 'gitlab', kind: 'change' }))).toBe('!56')
    expect(numberOf(trackerRow({ number: 7, tracker: 'gitlab' }))).toBe('#7')
    expect(kindSaid(trackerRow({ number: 41, kind: 'change' }))).toBe('Pull request')
    expect(kindSaid(trackerRow({ number: 56, tracker: 'gitlab', kind: 'change' }))).toBe('Merge request')
    expect(kindSaid(trackerRow({ number: 12 }))).toBe('Issue')
  })

  test('an open change marked draft stands as a draft', () => {
    expect(standingOf(trackerRow({ number: 1, kind: 'change', draft: true }))).toBe('draft')
    expect(standingOf(trackerRow({ number: 1, kind: 'change', draft: true, state: 'merged' }))).toBe('merged')
  })

  test('one sentence with its state, CI and review; a review only while the change is open', () => {
    const build = HELD.get('build')!
    expect(heldSaid(build[2]!)).toBe('Pull request #41, open, CI failed, changes requested: API: first endpoints')
    expect(heldSaid(trackerRow({ number: 41, kind: 'change', state: 'merged', pipeline: 'success', review: 'approved', title: '' }))).toBe('Pull request #41, merged, CI passed')
    expect(heldSaid(HELD.get('ship')![0]!)).toBe('Merge request !56, draft, CI running: Release script')
  })

  test('the most pressing first: a change that needs something, then open work, then what merged, then what closed', () => {
    const held = heldOf(HELD.get('build')!)
    expect(held.shown.map(numberOf)).toEqual(['#41', '#12'])
    expect(held.more).toBe(1)
    /* "+1" on the node; its tooltip and accessible name list what it leaves out. */
    expect(moreSaid(held.more)).toBe('+1')
    expect(held.rest.map(numberOf)).toEqual(['#9'])
    expect(restSaid(held.rest)).toBe('And 1 more: Issue #9, closed: Pick the stack')
    expect(restSaid([])).toBe('')
    expect(heldLine(held)).toBe('Holds Pull request #41, open, CI failed, changes requested; Issue #12, open; and 1 more.')
  })

  test('two spellings of one item are one; nothing held says nothing', () => {
    const one = trackerRow({ number: 12 })
    expect(heldOf([one, { ...one, ref: 'gh:jalez/thesis#12' }])).toEqual({ shown: [one], more: 0, rest: [] })
    expect(heldOf([])).toEqual({ shown: [], more: 0, rest: [] })
    expect(heldLine(heldOf([]))).toBe('')
    expect(moreSaid(0)).toBe('')
  })
})
