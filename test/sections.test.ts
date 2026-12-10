import { describe, expect, test } from 'bun:test'

import { LIMITS } from 'kehikot-module-protocol'

import { COLUMN, FIT_ROOM, MARK, NODE, READABLE_ZOOM, columnAt, columnsFit, columnsLayoutOf } from '../src/layout.ts'
import { flowOf, mapOf } from '../src/map.ts'
import { columnsOf, moveChoices, placeChoices, sectionCall, sectionName } from '../src/sections.ts'
import { LINKS, STATES, TREE, TREE_SECTIONED } from './fixture.ts'

/** The fixture with Build's own sections (Back, Front): API in Back, UI in Front — the same rule one level down. */
const DEEP = {
  ...TREE_SECTIONED,
  tree: TREE_SECTIONED.tree.map((node) =>
    node.id === 'build'
      ? { ...node, sections: [{ id: 'back', name: 'Back' }, { id: 'front', name: 'Front' }], children: node.children.map((child) => ({ ...child, section: child.id === 'api' ? 'back' : 'front' })) }
      : node,
  ),
}

describe('a space’s sections are the Map’s columns, at every depth', () => {
  test('at Root: one column per section in order, the sub-spaces in none first, an empty section kept', () => {
    const flow = flowOf(mapOf(TREE_SECTIONED, LINKS, STATES), [])
    expect(flow.sections.map((one) => one.id)).toEqual(['make', 'release', 'later'])
    const columns = columnsOf(flow.nodes, flow.sections)!
    expect(columns.map((one) => [one.key, one.nodes.map((node) => node.id)])).toEqual([
      ['none', ['design']],
      ['section:make', ['build']],
      ['section:release', ['ship']],
      ['section:later', []],
    ])
  })

  test('a space with no sections is one flow, with no columns', () => {
    const flow = flowOf(mapOf(TREE, LINKS, STATES), [])
    expect(flow.sections).toEqual([])
    expect(columnsOf(flow.nodes, flow.sections)).toBeNull()
  })

  test('at depth 1: the space’s own sections; with every sub-space in one, no column for none', () => {
    const flow = flowOf(mapOf(DEEP, LINKS, STATES), ['build'])
    expect(columnsOf(flow.nodes, flow.sections)!.map((one) => [one.key, one.nodes.map((node) => node.id)])).toEqual([
      ['section:back', ['api']],
      ['section:front', ['ui']],
    ])
  })

  test('a sub-space naming a section its parent does not have is in none', () => {
    const tree = { ...TREE_SECTIONED, tree: TREE_SECTIONED.tree.map((node) => (node.id === 'ship' ? { ...node, section: 'gone' } : node)) }
    const flow = flowOf(mapOf(tree, LINKS, STATES), [])
    expect(flow.nodes.find((node) => node.id === 'ship')!.section).toBeNull()
  })
})

describe('the person’s edits as calls', () => {
  test('place at Root and at depth 3 names the parent and the child', () => {
    expect(sectionCall.place({ path: ['ship'] }, 'make')).toEqual({ act: 'place', space: [], child: 'ship', section: 'make' })
    expect(sectionCall.place({ path: ['a', 'b', 'c'] }, null)).toEqual({ act: 'place', space: ['a', 'b'], child: 'c', section: null })
  })

  test('add goes last unless given where', () => {
    expect(sectionCall.add([], 'Ship')).toEqual({ act: 'add', space: [], name: 'Ship' })
    expect(sectionCall.add(['build'], 'Ship', null)).toEqual({ act: 'add', space: ['build'], name: 'Ship', after: null })
  })

  test('a section moves one step either way, and no further than an end', () => {
    const sections = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
    expect(moveChoices(sections, 'a')).toEqual({ right: 'b' })
    expect(moveChoices(sections, 'b')).toEqual({ left: null, right: 'c' })
    expect(moveChoices(sections, 'c')).toEqual({ left: 'a' })
  })

  test('a sub-space’s menu offers every other section, and none when it is in one', () => {
    const sections = [{ id: 'make', name: 'Make' }, { id: 'release', name: 'Release' }]
    expect(placeChoices({ section: null }, sections).map((one) => one.said)).toEqual(['Move to Make', 'Move to Release'])
    expect(placeChoices({ section: 'make' }, sections)).toEqual([
      { section: 'release', said: 'Move to Release' },
      { section: null, said: 'Take out of its section' },
    ])
    expect(placeChoices({ section: null }, [])).toEqual([])
  })

  test('a typed name is trimmed; empty and too long are refused', () => {
    expect(sectionName('  Ship   it ')).toBe('Ship it')
    expect(sectionName('   ')).toBeNull()
    expect(sectionName('x'.repeat(LIMITS.TITLE + 1))).toBeNull()
  })
})

describe('where the columns stand', () => {
  const columns = [
    { key: 'none', nodes: [{ key: 'design' }] },
    { key: 'section:make', nodes: [{ key: 'build' }, { key: 'tests' }] },
    { key: 'section:later', nodes: [] },
  ]
  const lines = [
    { key: 'd>b', from: 'design', to: 'build', kind: 'blocks' as const },
    { key: 'd>t', from: 'design', to: 'tests', kind: 'blocks' as const },
    { key: 'b>t', from: 'build', to: 'tests', kind: 'blocks' as const },
  ]
  const layout = columnsLayoutOf(columns, lines)

  test('left to right, each node inside its column under the header, a narrow gap between: room for a mark, none for a label', () => {
    expect(COLUMN.gap).toBeLessThan(80)
    expect(layout.columns.map((one) => one.key)).toEqual(['none', 'section:make', 'section:later'])
    for (const [index, column] of layout.columns.entries()) {
      for (const node of columns[index]!.nodes) {
        const at = layout.nodes.get(node.key)!
        expect(at.x).toBeGreaterThanOrEqual(column.x)
        expect(at.x + NODE.width).toBeLessThanOrEqual(column.x + column.width + 0.5)
        expect(at.y).toBeGreaterThanOrEqual(COLUMN.head)
      }
    }
    expect(layout.columns[1]!.x - (layout.columns[0]!.x + layout.columns[0]!.width)).toBe(COLUMN.gap)
    /* An empty column is still as wide as a node, to drop one into. */
    expect(layout.columns[2]!.width).toBeGreaterThanOrEqual(NODE.width)
  })

  test('within a column a waits-for line ranks top down; across, every line is drawn, its middle in the gap and no mark on another', () => {
    expect(layout.nodes.get('tests')!.y).toBeGreaterThan(layout.nodes.get('build')!.y)
    expect([...layout.lines.keys()].sort()).toEqual(['b>t', 'd>b', 'd>t'])
    const gap = { from: layout.columns[0]!.x + layout.columns[0]!.width, to: layout.columns[1]!.x }
    const across = ['d>b', 'd>t'].map((key) => layout.lines.get(key)!.mid)
    for (const one of across) {
      expect(one.x - MARK.size / 2).toBeGreaterThanOrEqual(gap.from)
      expect(one.x + MARK.size / 2).toBeLessThanOrEqual(gap.to)
    }
    expect(Math.abs(across[0]!.y - across[1]!.y)).toBeGreaterThanOrEqual(MARK.size)
  })

  test('columns fit a container only as wide as they are at a readable zoom', () => {
    expect(columnsFit(columns, lines, 380)).toBe(false)
    expect(columnsFit(columns, lines, layout.width * READABLE_ZOOM + FIT_ROOM)).toBe(true)
    expect(columnsFit(columns, lines, layout.width * READABLE_ZOOM + FIT_ROOM - 1)).toBe(false)
  })

  test('a node let go over a column, or in a gap, is put in the nearest column', () => {
    const [none, make] = layout.columns
    expect(columnAt(layout.columns, make!.x + 10)).toBe('section:make')
    expect(columnAt(layout.columns, none!.x + none!.width + 5)).toBe('none')
    expect(columnAt(layout.columns, make!.x - 5)).toBe('section:make')
  })
})
