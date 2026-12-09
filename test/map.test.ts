import { describe, expect, test } from 'bun:test'

import {
  NARROW,
  actsOn,
  addCall,
  childrenSaid,
  edgeSaid,
  eachNode,
  flowOf,
  flowOrder,
  gotoParams,
  kehikkoSaid,
  layoutSpace,
  linkCall,
  mapOf,
  nodeSaid,
  parentCall,
  subSpacesSaid,
  unconnectedSaid,
  whoseOf,
} from '../src/map.ts'
import type { SpacesTreeResult } from 'kehikot-module-protocol'
import { LINKS, STATES, STEPS, TREE, TREE_KEHIKOT } from './fixture.ts'

const map = mapOf(TREE, LINKS, STATES)
const names = new Map(eachNode(map.nodes).map((node) => [node.key, node.name]))

describe('the Map of a space is its direct children as a flow', () => {
  test('the three reads come to one tree with each space’s state, and the edges by node key', () => {
    expect(map.nodes.map((node) => node.key)).toEqual(['design', 'build', 'ship', 'old'])
    const build = map.nodes[1]!
    expect([build.state, build.watched, build.parent, build.children.map((one) => one.key)]).toEqual(['working', 1, 'off', ['build/api', 'build/ui']])
    expect(map.nodes[3]!.finished).toBe(true)
    expect(map.root).toBe('on')
    expect(map.edges.map((one) => `${one.from}>${one.to}`)).toContain('design/copy>build/ui')
  })

  test('a space the host said nothing of is idle, and a nameless one is called by its id', () => {
    const bare = mapOf({ tree: [{ id: 'x', name: '', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } })
    expect([bare.nodes[0]!.name, bare.nodes[0]!.state, bare.nodes[0]!.why]).toEqual(['x', 'idle', ''])
  })

  test('at Root: the top-level spaces, finished ones folded away, and only the lines between them', () => {
    const flow = flowOf(map, [])
    expect(flow.crumbs).toEqual([{ path: [], name: 'Root' }])
    expect(flow.here).toBeNull()
    expect(flow.nodes.map((node) => node.key)).toEqual(['design', 'build', 'ship'])
    expect(flow.finished.map((node) => node.key)).toEqual(['old'])
    /* build/api > build/ui is inside Build: not on Root's Map. */
    expect(flow.edges.map((one) => one.from)).not.toContain('build/api')
  })

  test('a link across branches is carried up to the two children it runs between, once, marked from below', () => {
    const carried = flowOf(map, []).edges.filter((one) => one.carried)
    expect(carried).toHaveLength(1)
    expect([carried[0]!.from, carried[0]!.to, carried[0]!.kind]).toEqual(['build', 'design', 'shares'])
    expect(carried[0]!.carried!.map((one) => `${one.from}~${one.to}`)).toEqual(['design/copy~build/ui'])
    /* Inside Design the other end is not a child: the link is on no other Map. */
    expect(flowOf(map, ['design']).edges).toEqual([])
  })

  test('the same rule one level down, with a breadcrumb from Root', () => {
    const flow = flowOf(map, ['build'])
    expect(flow.crumbs.map((one) => one.name)).toEqual(['Root', 'Build'])
    expect(flow.here?.key).toBe('build')
    expect(flow.nodes.map((node) => node.key)).toEqual(['build/api', 'build/ui'])
    expect(flow.edges.map((one) => `${one.from}>${one.to}`)).toEqual(['build/api>build/ui'])
  })

  test('a path no longer there stops at its deepest space that is', () => {
    expect(flowOf(map, ['build', 'gone', 'deeper']).at).toEqual(['build'])
    expect(flowOf(map, ['gone']).at).toEqual([])
  })
})

describe('the layout runs left to right by what blocks what', () => {
  test('a child stands one column right of what it waits for; shares move nothing', () => {
    const flow = flowOf(map, [])
    const layout = layoutSpace(flow.nodes, flow.edges)
    expect([...layout.columns.entries()]).toEqual([
      ['design', 0],
      ['build', 1],
      ['ship', 2],
    ])
    for (const line of layout.lines.filter((one) => one.edge.kind === 'blocks' && !one.edge.carried)) {
      expect(layout.boxes.get(line.edge.to)!.x).toBeGreaterThan(layout.boxes.get(line.edge.from)!.x)
    }
  })

  test('a loop, which the host refuses, cannot run away', () => {
    const loop = mapOf(
      { tree: [{ id: 'a', name: 'A', children: [] }, { id: 'b', name: 'B', children: [] }], finished: [] },
      {
        edges: [
          { key: 'a>b', from: ['a'], to: ['b'], kind: 'blocks', source: 'link', at: null, by: null, session: null, why: null, stacked: false, plan: null },
          { key: 'b>a', from: ['b'], to: ['a'], kind: 'blocks', source: 'link', at: null, by: null, session: null, why: null, stacked: false, plan: null },
        ],
        off: null,
      },
      { states: [], root: { parent: null } },
    )
    const layout = layoutSpace(loop.nodes, loop.edges)
    for (const column of layout.columns.values()) expect(column).toBeLessThan(2)
  })

  test('the narrow list is the same children in flow order', () => {
    const flow = flowOf(map, [])
    expect(flowOrder([...flow.nodes].reverse(), flow.edges).map((one) => `${one.node.key}:${one.column}`)).toEqual(['design:0', 'build:1', 'ship:2'])
    expect(NARROW).toBeGreaterThan(300)
  })
})

describe('a node and a line in words', () => {
  test('a node says its name, state, why, sub-spaces and parent switch', () => {
    const build = map.nodes[1]!
    expect(nodeSaid(build)).toBe('Build, working, A conversation is working., 2 sub-spaces · 1 needs you · 1 blocked · 0 done, Sub-spaces: with you')
    expect(subSpacesSaid(map.nodes[2]!)).toBe('no sub-spaces')
    expect(childrenSaid(map.nodes[0]!)).toBe('2 sub-spaces · 2 done')
  })

  test('a line says who waits for whom and whose it is', () => {
    const [mine, agents] = flowOf(map, []).edges
    expect(edgeSaid(mine!, names)).toBe('Build waits for Design')
    expect(whoseOf(mine!)).toBe('yours')
    expect(whoseOf(agents!)).toBe('an agent’s: Claude — “Ship needs the build”')
    const carried = flowOf(map, []).edges.find((one) => one.carried)!
    expect(whoseOf(carried)).toContain('carried from below: 1 link')
    expect(edgeSaid(carried, names)).toBe('Build shares with Design')
  })
})

describe('the person’s edits are spaces.link and spaces.parent calls', () => {
  test('a person’s link can be stacked or removed; an agent’s kept or taken back; a carried one is changed below', () => {
    const [mine, agents] = flowOf(map, []).edges
    expect(actsOn(mine!)).toEqual(['stack', 'remove'])
    expect(actsOn(agents!)).toEqual(['unstack', 'keep', 'take-back'])
    expect(actsOn(flowOf(map, []).edges.find((one) => one.carried)!)).toEqual([])
  })

  test('each act names the link by its ends and kind, with no token: the page’s call is the person’s', () => {
    const [, agents] = flowOf(map, []).edges
    expect(linkCall(agents!, 'take-back')).toEqual({ act: 'take-back', from: ['build'], to: ['ship'], kind: 'blocks' })
    const [design, build] = map.nodes
    expect(addCall(design!, build!, 'shares')).toEqual({ act: 'add', from: ['design'], to: ['build'], kind: 'shares' })
    expect(addCall(design!, build!, 'blocks', true)).toEqual({ act: 'add', from: ['design'], to: ['build'], kind: 'blocks', stacked: true })
    expect(addCall(design!, design!, 'blocks')).toBeNull()
  })

  test('the parent switch turns running off when on, and on otherwise; the root is []', () => {
    expect(parentCall(['build'], 'on')).toEqual({ space: ['build'], runs: false })
    expect(parentCall(['build'], 'off')).toEqual({ space: ['build'], runs: true })
    expect(parentCall([], 'stopped')).toEqual({ space: [], runs: true })
  })

  test('opening a space goes to it with its epic; Root is no one space', () => {
    expect(gotoParams(['build', 'api'])).toEqual({ epic: 'build', space: ['build', 'api'] })
    expect(gotoParams([])).toBeNull()
  })
})

describe('2.134.0 each space’s kehikko; only spaces are children', () => {
  const full = mapOf(TREE_KEHIKOT, LINKS, { ...STATES, steps: STEPS })
  const build = full.nodes.find((one) => one.key === 'build')!

  test('a node carries its kehikko, its own or the one above it, and Root has its own', () => {
    expect(build.kehikko).toEqual({ key: 'wide', name: 'Wide', id: 3, own: true })
    expect(build.children[0]!.kehikko?.own).toBe(false)
    expect(full.rootKehikko?.name).toBe('Main')
    expect(kehikkoSaid(build.children[0]!.kehikko!)).toBe('Its kehikko: Wide, the one of the space above it.')
    expect(nodeSaid(build)).toContain('Its kehikko: Wide.')
  })

  test('a plan step with no space is not a child, no edge and no "Not linked": a Map holds its real sub-spaces only', () => {
    expect(build.children.map((one) => one.key)).toEqual(['build/api', 'build/ui'])
    expect(full.edges.some((one) => one.key.includes('~') || one.from.includes('~') || one.to.includes('~'))).toBe(false)
    const flow = flowOf(full, ['build'])
    expect(flow.nodes.map((one) => one.key)).toEqual(['build/api', 'build/ui'])
    expect(JSON.stringify(flow.chain)).not.toContain('~')
    expect(flowOf(full, ['build', '~kehikot.plans~docs']).at).toEqual(['build'])
  })

  /** The same rule at Root, depth 1 and depth 3: no children is no nodes, children with steps beside them is the children. */
  const DEPTHS: { name: string; at: string[] }[] = [
    { name: 'Root', at: [] },
    { name: 'depth 1', at: ['app'] },
    { name: 'depth 3', at: ['app', 'auth', 'login'] },
  ]
  for (const { name, at } of DEPTHS) {
    const wrap = (children: unknown[]) => {
      let tree = children
      for (const id of [...at].reverse()) tree = [{ id, name: id, children: tree }]
      return tree as SpacesTreeResult['tree']
    }
    const step = (id: string, after: string[]) => ({ top: at[0] ?? 'app', module: 'kehikot.plans', id, title: `Step ${id}`, after, space: null, plan: 'Journeys', state: 'blocked' as const, why: 'What delivers it is merged or closed: gh#66.' })
    test(`${name}: no child spaces is no nodes, even with plan steps; with children, only the children`, () => {
      const steps = [step('one', []), step('two', ['one'])]
      const top = at[0] ?? 'app'
      const none = mapOf({ tree: wrap([]), finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null }, steps: steps.map((one) => ({ ...one, top })) })
      expect(flowOf(none, at).nodes).toEqual([])
      expect(eachNode(none.nodes).some((one) => one.key.includes('~'))).toBe(false)
      const some = mapOf({ tree: wrap([{ id: 'a', name: 'A', children: [] }, { id: 'b', name: 'B', children: [] }]), finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null }, steps: steps.map((one) => ({ ...one, top })) })
      const flow = flowOf(some, at)
      expect(flow.nodes.map((one) => one.id)).toEqual(['a', 'b'])
      expect(flow.edges).toEqual([])
      expect(flow.chain?.unconnected.every((one) => ['a', 'b'].includes(one.space[one.space.length - 1]!))).toBe(true)
    })
  }
})

describe('the chain of a space (protocol 2.145.0 chainOf), the same at Root and at every depth', () => {
  const DEPTHS: { name: string; at: string[] }[] = [
    { name: 'Root', at: [] },
    { name: 'depth 1', at: ['app'] },
    { name: 'depth 3', at: ['app', 'auth', 'login'] },
  ]
  /** The space `at` with sub-spaces A, B, C, D: a blocks b (a link), c blocks b's inside (carried up), d linked to none. */
  function chained(at: readonly string[]) {
    const leaves = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), children: id === 'b' ? [{ id: 'inner', name: 'Inner', children: [] }] : [] }))
    let tree: { id: string; name: string; children: unknown[] }[] = leaves
    for (const id of [...at].reverse()) tree = [{ id, name: id, children: tree }]
    const link = (from: string[], to: string[]) => ({ key: `${from.join('/')}>${to.join('/')}`, from: [...at, ...from], to: [...at, ...to], kind: 'blocks' as const, source: 'link' as const, at: null, by: null, session: null, why: null, stacked: false, plan: null })
    return mapOf(
      { tree: tree as SpacesTreeResult['tree'], finished: [] },
      { edges: [link(['a'], ['b']), link(['c'], ['b', 'inner'])], off: null },
      { states: [{ space: [...at, 'a'], state: 'done', why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }], root: { parent: null } },
    )
  }
  for (const { name, at } of DEPTHS) {
    test(`${name}: the boxes stand and list in the chain's order, and the one linked to no sibling is flagged with where it fits`, () => {
      const read = chained(at)
      const flow = flowOf(read, at)
      expect(flow.chain!.order.map((one) => one.at(-1))).toEqual(['a', 'c', 'b', 'd'])
      expect(flowOrder(flow.nodes, flow.edges).map((one) => `${one.node.id}:${one.column}`)).toEqual(['a:0', 'c:0', 'b:1', 'd:0'])
      const layout = layoutSpace(flow.nodes, flow.edges)
      expect(layout.columns.get([...at, 'b'].join('/'))).toBe(1)
      expect(flow.chain!.unconnected).toEqual([{ space: [...at, 'd'], after: [...at, 'b'] }])
      const said = new Map(eachNode(read.nodes).map((node) => [node.key, node.name]))
      expect(unconnectedSaid(flow.chain!.unconnected[0]!, said)).toBe(
        'Not linked to any sibling. It would fit after B. Sub-spaces work best one after another; leave it unlinked only when it depends on none of the others.',
      )
      expect(flow.chain!.next).toEqual([...at, 'c'])
    })
  }

  test('with nothing linked, the first would start the chain; one sub-space alone is never flagged', () => {
    const bare = mapOf({ tree: [{ id: 'x', name: 'X', children: [] }, { id: 'y', name: 'Y', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } })
    const chain = flowOf(bare, []).chain!
    expect(unconnectedSaid(chain.unconnected[0]!, new Map())).toStartWith('Not linked to any sibling. It would start the chain.')
    const one = mapOf({ tree: [{ id: 'x', name: 'X', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } })
    expect(flowOf(one, []).chain!.unconnected).toEqual([])
  })
})
