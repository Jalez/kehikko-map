import { describe, expect, test } from 'bun:test'

import {
  TAG_SAID,
  actSaid,
  actionsOf,
  actsOn,
  addCall,
  badgeOf,
  blockedSaid,
  callSaid,
  edgeFlow,
  edgeFlowSaid,
  edgeMark,
  lockedOf,
  nodeTone,
  waitingFor,
  childrenSaid,
  connectChoices,
  declinedSaid,
  drawnEdges,
  edgeAbout,
  edgeTold,
  edgeSaid,
  edgeTags,
  eachNode,
  failureSaid,
  flowOf,
  flowOrder,
  gotoParams,
  kehikkoSaid,
  legendOf,
  linkCall,
  mapOf,
  neighboursOf,
  nextStepSaid,
  nodeSaid,
  offSaid,
  readFailSaid,
  startBody,
  stopBody,
  subSpacesSaid,
  subStatesSaid,
  needsSaid,
  tonesSaid,
  TONES,
  unlinked,
} from '../src/map.ts'
import { SERVICE_CALL_SAYS, type SpacesTreeResult } from 'kehikot-module-protocol'
import { HostRefused } from 'kehikot-module-protocol/client'
import { LINKS, STATES, STEPS, TREE, TREE_KEHIKOT, catalog } from './fixture.ts'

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

  test('Jalez/kehikko#672: a parent at work does not make its sub-spaces working — each space is the state the host says of it', () => {
    const tree = { tree: [{ id: 'p', name: 'P', children: ['a', 'b'].map((id) => ({ id, name: id.toUpperCase(), children: [] })) }], finished: [] }
    const row = (space: string[], state: 'working' | 'idle') => ({ space, state, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null })
    const read = mapOf(tree, { edges: [], off: null }, { states: [row(['p'], 'working'), row(['p', 'a'], 'idle')], root: { parent: null } })
    const flow = flowOf(read, ['p'])
    expect(flow.here?.state).toBe('working')
    expect(flow.nodes.map((one) => [one.name, one.state])).toEqual([['A', 'idle'], ['B', 'idle']])
    expect(flow.nodes.map((one) => nodeTone(one, []))).toEqual(['ready', 'ready'])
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

describe('every line between two shown sub-spaces is drawn (#10)', () => {
  test('the catalog: three blocks links made with edit_space, with a branch, are three lines', () => {
    const read = catalog()
    const flow = flowOf(read, ['catalog'])
    const lines = drawnEdges(flow.nodes, flow.edges)
    expect(lines.map((one) => `${one.from}>${one.to}`).sort()).toEqual(['catalog/catalog>catalog/skills', 'catalog/catalog>catalog/tools', 'catalog/tools>catalog/migration'])
    /* Who waits for whom, by name, on each line: never "blocks · agent". */
    const named = new Map(eachNode(read.nodes).map((node) => [node.key, node.name]))
    expect(lines.map((one) => edgeSaid(one, named)).sort()).toEqual(['Migration waits for Tools', 'Skills waits for Catalog', 'Tools waits for Catalog'])
    expect(lines.every((one) => edgeTags(one).includes('agent'))).toBe(true)
  })

  test('a done sub-space hidden by the Show switch takes only its own lines with it', () => {
    const flow = flowOf(map, [])
    const shown = flow.nodes.filter((one) => one.state !== 'done')
    expect(drawnEdges(shown, flow.edges).map((one) => `${one.from}>${one.to}`)).toEqual(['build>ship'])
    expect(drawnEdges(flow.nodes, flow.edges)).toHaveLength(flow.edges.length)
  })

  test('what one sub-space waits for and shares work with, as the list view says it', () => {
    const flow = flowOf(map, [])
    const build = flow.nodes.find((one) => one.key === 'build')!
    const { after, shares, lines } = neighboursOf(build, flow.nodes, flow.edges)
    expect(after.map((one) => one.name)).toEqual(['Design'])
    expect(shares.map((one) => one.name)).toEqual(['Design'])
    expect(lines).toHaveLength(2)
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
    for (const { column } of flowOrder(loop.nodes, loop.edges)) expect(column).toBeLessThan(2)
  })

  test('the list and the tab order are the children in flow order, whatever order the tree has them in', () => {
    const flow = flowOf(map, [])
    expect(flowOrder([...flow.nodes].reverse(), flow.edges).map((one) => `${one.node.key}:${one.column}`)).toEqual(['design:0', 'build:1', 'ship:2'])
  })
})

describe('a node in words: a labelled badge, never an icon alone', () => {
  test('each state is a word; a blocked space says only "Blocked", and what it waits for is its tooltip', () => {
    const named = (state: Parameters<typeof badgeOf>[0]['state']) => badgeOf({ state, why: '' }).label
    expect(['you', 'working', 'ready', 'idle', 'done'].map((one) => named(one as never))).toEqual(['Needs you', 'Working', 'Ready to start', 'Not started', 'Done'])
    /* No "Waiting for Build" on the card any more: the badge is one word, the names are in its title. */
    expect(badgeOf({ state: 'blocked', why: '' }, [{ name: 'Login' }, { name: 'Signup' }])).toEqual({ label: 'Blocked', tone: 'quiet', title: 'Blocked: waits for Login, Signup', kind: 'blocked' })
    /* A space the host holds for something not on this Map: Blocked, the host's why in the tooltip. */
    expect(badgeOf({ state: 'blocked', why: 'Waits for a review.' })).toEqual({ label: 'Blocked', tone: 'quiet', title: 'Blocked: Waits for a review.', kind: 'blocked' })
    /* Idle with a space it waits for not done: blocked too. Work going on still says so. */
    expect(badgeOf({ state: 'idle', why: '' }, [{ name: 'Build' }]).label).toBe('Blocked')
    expect(badgeOf({ state: 'working', why: '' }, [{ name: 'Build' }]).label).toBe('Working')
    expect(badgeOf({ state: 'you', why: '' }).tone).toBe('strong')
  })

  test('a node is held by exactly its blocking lines: not by one set inside, nor one let start early', () => {
    const flow = flowOf(map, [])
    const at = (key: string, of = flow) => of.nodes.find((one) => one.key === key)!
    /* Build waits for Design, which is done; Ship waits for Build (working) but may start early. */
    expect(waitingFor(at('build'), flow.nodes, flow.edges)).toEqual([])
    expect(waitingFor(at('ship'), flow.nodes, flow.edges)).toEqual([])
    const inside = flowOf(map, ['build'])
    expect(waitingFor(at('build/ui', inside), inside.nodes, inside.edges).map((one) => one.name)).toEqual(['API'])
    expect(blockedSaid([{ name: 'Login' }, { name: 'Signup' }])).toBe('Blocked: waits for Login, Signup')
    expect([lockedOf({ state: 'idle' }, []), lockedOf({ state: 'idle' }, [1]), lockedOf({ state: 'blocked' }, [])]).toEqual([false, true, true])
  })

  test('a node’s border says where it stands: needs you, stalled, blocked, working, paused, ready, done', () => {
    expect(nodeTone({ state: 'idle' }, [])).toBe('ready')
    expect(nodeTone({ state: 'ready' }, [])).toBe('ready')
    expect(nodeTone({ state: 'working' }, [])).toBe('working')
    expect(nodeTone({ state: 'idle' }, [{}])).toBe('blocked')
    expect(nodeTone({ state: 'blocked' }, [])).toBe('blocked')
    expect(nodeTone({ state: 'done' }, [])).toBe('done')
    expect(nodeTone({ state: 'ready', finished: true }, [])).toBe('done')
    /* Needs you wins: even over a space it waits for that is not done (which would make it blocked). */
    expect(nodeTone({ state: 'you' }, [])).toBe('you')
    expect(nodeTone({ state: 'you' }, [{}])).toBe('you')
    expect(TONES).toEqual(['you', 'stalled', 'blocked', 'working', 'paused', 'ready', 'done'])
    expect(needsSaid({ why: 'Which database?' })).toBe('Needs your answer: Which database?')
    expect(needsSaid({ why: '' })).toBe('Needs your answer')
    const none = { you: 0, stalled: 0, blocked: 0, working: 0, paused: 0, ready: 0, done: 0 }
    expect(tonesSaid({ ...none, you: 1, blocked: 2, ready: 3, paused: 1 })).toBe('1 needs you, 0 stalled, 2 blocked, 0 working, 1 paused, 3 ready, 0 done')
    expect(tonesSaid({ ...none, you: 2 })).toStartWith('2 need you')
  })

  test('a turn that ended is not done: paused, never green; stalled apart from needs you', () => {
    /* The agent ended its turn with its work open: the host says ready (or idle) and left paused. */
    for (const state of ['ready', 'idle'] as const) {
      expect(nodeTone({ state, left: 'paused' }, [])).toBe('paused')
      expect(badgeOf({ state, why: '', left: 'paused' })).toMatchObject({ label: 'Paused', kind: 'paused' })
    }
    expect(nodeTone({ state: 'ready', left: 'paused' }, [])).not.toBe('done')
    /* Waiting on one not done still pauses it, and its tooltip says what it waits for. */
    expect(badgeOf({ state: 'idle', why: '', left: 'paused' }, [{ name: 'Build' }]).title).toContain('Blocked: waits for Build')
    /* Stopped without finishing: the host says you, and left stalled. */
    expect(nodeTone({ state: 'you', left: 'stalled' }, [])).toBe('stalled')
    expect(badgeOf({ state: 'you', why: '', left: 'stalled' })).toMatchObject({ label: 'Stalled', tone: 'strong', kind: 'stalled' })
    /* Working, done and a real question win over how a turn ended. */
    expect(nodeTone({ state: 'working', left: 'paused' }, [])).toBe('working')
    expect(nodeTone({ state: 'done', left: 'paused' }, [])).toBe('done')
    expect(nodeTone({ state: 'you', left: 'paused' }, [])).toBe('you')
    /* Finished by the person: done, said so. */
    expect(badgeOf({ state: 'idle', why: '', finished: true })).toMatchObject({ label: 'Done', title: 'Done: you finished it.', kind: 'done' })
    /* An older host says no left: as before. */
    expect(badgeOf({ state: 'ready', why: '' }).label).toBe('Ready to start')
  })

  test('a node says its name, its summary, its badge’s word, what it waits for, why and sub-spaces', () => {
    const build = map.nodes[1]!
    expect(nodeSaid(build)).toBe('Build, The API and its pages, ready to ship, Working, A conversation is working., 2 sub-spaces · 1 needs you · 1 blocked · 0 done')
    /* The summary as the host sends it (protocol 2.159.0); a space with none, or a host before it, says none. */
    expect(build.summary).toBe('The API and its pages, ready to ship')
    expect(map.nodes[0]!.summary).toBeNull()
    expect(mapOf({ tree: [{ id: 'x', name: 'X', summary: '  two   words ', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } }).nodes[0]!.summary).toBe('two words')
    const ui = build.children[1]!
    expect(nodeSaid(ui, [build.children[0]!])).toStartWith('UI, Blocked, Blocked: waits for API')
    expect(subSpacesSaid(map.nodes[2]!)).toBe('no sub-spaces')
    expect(childrenSaid(map.nodes[0]!)).toBe('2 sub-spaces · 2 done')
    expect(subStatesSaid(map.nodes[0]!)).toBe('all done')
    expect(subStatesSaid(build)).toBe('1 needs you · 1 waiting · 0 of 2 done')
    expect(subStatesSaid(map.nodes[2]!)).toBeNull()
  })

  test('the buttons: Start where nobody is on it; Stop only for work Map started; Open everywhere', () => {
    expect(actionsOf('idle', false)).toEqual(['start', 'open'])
    expect(actionsOf('ready', false)).toEqual(['start', 'open'])
    expect(actionsOf('working', false)).toEqual(['open'])
    expect(actionsOf('working', true)).toEqual(['stop', 'open'])
    expect(actionsOf('you', true)).toEqual(['open', 'stop'])
    expect(actionsOf('blocked', false)).toEqual(['open'])
    expect(actionsOf('done', true)).toEqual(['open'])
    /* Held by a space not done: the lock shows, not Start. Work Map started there can still be stopped. */
    expect(actionsOf('idle', false, true)).toEqual(['open'])
    expect(actionsOf('working', true, true)).toEqual(['stop', 'open'])
  })

  test('Start asks for a conversation in that space, the same words at every depth; Stop names the space', () => {
    const api = map.nodes[1]!.children[0]!
    const body = startBody(api)
    expect(body.title).toBe('Work on API')
    expect(body.space).toEqual(['build', 'api'])
    expect(body.brief).toContain('“API”')
    expect(body.brief).not.toMatch(/claude|codex|\/kehikko/i)
    expect(startBody(map.nodes[0]!).brief.replace('Design', 'API')).toBe(body.brief)
    expect(stopBody(api)).toEqual({ forSpace: ['build', 'api'] })
  })
})

describe('a line in words: who waits for whom, why, and a word for what else it is', () => {
  test('the label names both spaces; the menu adds the why, whose it is and where it is changed', () => {
    const [mine, agents] = flowOf(map, []).edges
    expect(edgeSaid(mine!, names)).toBe('Build waits for Design')
    expect(edgeTags(mine!)).toEqual([])
    expect(edgeAbout(mine!, names)).toEqual([])
    expect(edgeSaid(agents!, names)).toBe('Ship waits for Build')
    expect(edgeTags(agents!)).toEqual(['agent', 'early'])
    expect(edgeAbout(agents!, names)).toEqual(['Why: Ship needs the build.', 'Added by Claude, not kept yet.', 'Ship may start on Build’s unmerged branch.'])
    const carried = flowOf(map, []).edges.find((one) => one.carried)!
    expect(edgeSaid(carried, names)).toBe('Build and Design share work')
    expect(edgeTags(carried)).toEqual(['inside'])
    expect(edgeAbout(carried, names)).toEqual(['Set between spaces inside these two: Copy and UI share work. Change it there.'])
    /* Said whole for a screen reader and the tooltip: sentences, each ended once. */
    expect(edgeTold(mine!, names)).toBe('Build waits for Design.')
    expect(edgeTold(agents!, names)).toBe('Ship waits for Build. Why: Ship needs the build. Added by Claude, not kept yet. Ship may start on Build’s unmerged branch.')
  })

  test('a waits-for line is blocking while the space waited for is not done, cleared once it is; every other line neutral', () => {
    const root = flowOf(map, [])
    const byKey = new Map(root.nodes.map((one) => [one.key, one]))
    const [mine, agents] = root.edges
    const carried = root.edges.find((one) => one.carried)!
    /* Design is done: Build's line is cleared. */
    expect(edgeFlow(mine!, byKey)).toBe('cleared')
    expect(edgeFlowSaid(mine!, 'cleared', names)).toBe('Cleared: Design is done.')
    /* Ship may start on Build's unmerged branch: not held, so neutral (its "early" mark says why). */
    expect(edgeFlow(agents!, byKey)).toBeNull()
    expect(edgeFlow({ ...agents!, stacked: false }, byKey)).toBe('blocking')
    expect(edgeFlowSaid(agents!, 'blocking', names)).toBe('Blocked: Build isn’t done.')
    /* Shares and set inside: neutral. A space the Map does not know: neutral. */
    expect(edgeFlow(carried, byKey)).toBeNull()
    expect(edgeFlow(mine!, new Map())).toBeNull()
    /* The tooltip and the accessible name say the state after the sentence. */
    expect(edgeTold(mine!, names, 'cleared')).toBe('Build waits for Design. Cleared: Design is done.')
  })

  test('a line on the canvas is marked only where it asks for something: an agent’s link first, then one let start early', () => {
    const [mine, agents] = flowOf(map, []).edges
    expect(edgeMark(mine!)).toBeNull()
    expect(edgeMark(agents!)).toBe('agent')
    expect(edgeMark({ ...agents!, by: null })).toBe('early')
    expect(edgeMark(flowOf(map, []).edges.find((one) => one.carried)!)).toBeNull()
  })

  test('the legend explains only what is drawn, in a fixed order', () => {
    expect(legendOf(flowOf(map, []).edges)).toEqual(['blocks', 'shares', 'inside', 'agent', 'early'])
    expect(legendOf(flowOf(map, ['build']).edges)).toEqual(['blocks'])
    /* With the states the Map has, a waits-for line with a state is that state's entry. */
    const root = flowOf(map, [])
    expect(legendOf(root.edges, new Map(root.nodes.map((one) => [one.key, one])))).toEqual(['blocks', 'cleared', 'shares', 'inside', 'agent', 'early'])
    const inside = flowOf(map, ['build'])
    expect(legendOf(inside.edges, new Map(inside.nodes.map((one) => [one.key, one])))).toEqual(['blocking'])
    expect(legendOf([])).toEqual([])
    for (const tag of ['agent', 'inside', 'plan', 'early'] as const) expect(TAG_SAID[tag].word).toBe(tag)
  })

  test('no developer words reach the person', () => {
    const said = flowOf(map, []).edges.flatMap((one) => [edgeSaid(one, names), ...edgeAbout(one, names), ...actsOn(one).map((act) => actSaid(act, one, names))]).join(' ')
    for (const word of ['carried from below', 'Stacked', 'stack', 'blocks', 'yours', 'rebased', 'edit_space']) expect(said).not.toContain(word)
  })

  test('the next step where nothing is drawn yet names the host’s skill in the agent’s own spelling', () => {
    expect(nextStepSaid('Developing', null, true)).toBe('Developing has no sub-spaces yet. Ask an agent to plan them with /kehikko-spaces (or $kehikko-spaces).')
    expect(nextStepSaid('Developing', { name: 'Codex', skillPrefix: '$' }, true)).toBe('Developing has no sub-spaces yet. Ask Codex to plan them with $kehikko-spaces.')
    expect(nextStepSaid('Developing', { name: 'Claude', skillPrefix: '/' }, false)).toBe('No links yet. Drag from one space to another to link them, or ask Claude to order them with /kehikko-spaces.')
  })
})

describe('what went wrong, in one line: what happened and what to do', () => {
  const silent = new HostRefused({ reason: 'silent', error: 'The host was asked spaces.states and had not answered 12 seconds later.' })
  test('a timeout says try again, with no method name or seconds', () => {
    const said = failureSaid('read the spaces', silent)
    expect(said).toBe('Kehikot did not answer in time, so Map could not read the spaces. Try again.')
    expect(said).not.toMatch(/spaces\.states|seconds/)
  })

  test('a read Kehikot was too busy to answer says so plainly: the map updates when it does', () => {
    expect(readFailSaid(silent)).toBe('Kehikot is busy and didn’t answer; the map will update when it does.')
    expect(readFailSaid(new HostRefused({ reason: 'failed', error: 'No project here' }))).toBe('Map could not read the spaces. No project here.')
  })

  test('a host too old says update Kehikot; a page nobody greeted says reload; anything else keeps the host’s sentence', () => {
    expect(failureSaid('change the link', new HostRefused({ reason: 'unknown-method', error: 'x' }))).toBe('This Kehikot is too old to change the link. Update Kehikot, then try again.')
    expect(failureSaid('read the spaces', new HostRefused({ reason: 'silent', error: 'Nothing has greeted this page, so there is nobody to ask.' }))).toBe('Map is not connected to Kehikot yet, so it could not read the spaces. Reload the container.')
    expect(failureSaid('open Build', new HostRefused({ reason: 'failed', error: 'That space is gone' }))).toBe('Map could not open Build. That space is gone.')
    expect(failureSaid('open Build', new Error(''))).toBe('Map could not open Build. Try again.')
  })

  test('a refused link, unreadable links, and what Start and Stop came to', () => {
    expect(declinedSaid('A space cannot link to itself.')).toBe('Not changed. A space cannot link to itself.')
    expect(offSaid('space-links.json is not valid JSON; fix or remove it')).toBe('The links of this project cannot be read, so no order is shown. space-links.json is not valid JSON; fix or remove it.')
    expect(callSaid('start', { outcome: 'asked', why: '', answer: null })).toEqual({ text: 'Choose the agent and confirm in Kehikot’s dialog.', alert: false })
    expect(callSaid('start', { outcome: 'unavailable', why: SERVICE_CALL_SAYS.none, answer: null })?.text).toBe('No agent is in use here to start it. Put an agent module on this kehikko, then press Start again.')
    expect(callSaid('start', { outcome: 'declined', why: 'Nothing was done: this takes a press in the module’s page, just before.', answer: null })).toEqual({ text: 'Not started. Nothing was done: this takes a press in the module’s page, just before.', alert: true })
    expect(callSaid('stop', { outcome: 'answered', why: '', answer: { outcome: 'notYours', why: 'x' } })?.text).toBe('Map can stop only work it started. Open the space to stop this one.')
  })
})

describe('the person’s edits are spaces.link calls', () => {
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

  test('drawing from Build to Ship offers “Ship waits for Build” (from Build to Ship) or “Build and Ship share work”', () => {
    const [, build, ship] = map.nodes
    expect(connectChoices(build!, ship!)).toEqual([
      { kind: 'blocks', said: 'Ship waits for Build', call: { act: 'add', from: ['build'], to: ['ship'], kind: 'blocks' } },
      { kind: 'shares', said: 'Build and Ship share work', call: { act: 'add', from: ['build'], to: ['ship'], kind: 'shares' } },
    ])
    expect(connectChoices(ship!, ship!)).toBeNull()
  })

  test('each act on a line is said in plain words about its two spaces', () => {
    const [, agents] = flowOf(map, []).edges
    expect(actsOn(agents!).map((act) => actSaid(act, agents!, names))).toEqual(['Make Ship wait until Build is merged', 'Keep this link', 'Take it back'])
    expect(actSaid('stack', agents!, names)).toBe('Let Ship start on Build’s unmerged branch')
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
      expect(unlinked(flow)).toBe(true)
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
      { states: [{ space: [...at, 'a'], state: 'done', why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null }], root: { parent: null } },
    )
  }
  for (const { name, at } of DEPTHS) {
    test(`${name}: the boxes stand and list in the chain's order; a space with any line is not unlinked`, () => {
      const read = chained(at)
      const flow = flowOf(read, at)
      expect(flowOrder(flow.nodes, flow.edges).map((one) => `${one.node.id}:${one.column}`)).toEqual(['a:0', 'c:0', 'b:1', 'd:0'])
      expect(drawnEdges(flow.nodes, flow.edges).map((one) => `${one.from.split('/').at(-1)}>${one.to.split('/').at(-1)}`)).toEqual(['a>b', 'c>b'])
      expect(unlinked(flow)).toBe(false)
    })
  }

  test('with nothing linked, two or more sub-spaces are unlinked; one alone never is', () => {
    const bare = mapOf({ tree: [{ id: 'x', name: 'X', children: [] }, { id: 'y', name: 'Y', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } })
    expect(unlinked(flowOf(bare, []))).toBe(true)
    const one = mapOf({ tree: [{ id: 'x', name: 'X', children: [] }], finished: [] }, { edges: [], off: null }, { states: [], root: { parent: null } })
    expect(unlinked(flowOf(one, []))).toBe(false)
  })
})
