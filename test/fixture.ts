import { linkKey, trackerRowSchema, type SpacesLinksResult, type SpacesStatesResult, type SpacesTreeResult, type TrackerRow } from 'kehikot-module-protocol'

import { mapOf, type MapRead } from '../src/map.ts'

/*
 * One project's spaces' map, as the host would answer the three reads (protocol 2.132.0):
 *
 *   Root
 *   ├─ Design (wire, copy)        design blocks build (the person's)
 *   ├─ Build (api, ui)            build blocks ship (an agent's, stacked)
 *   ├─ Ship                       build/api blocks build/ui (inside Build)
 *   └─ Old (finished)             design/copy shares build/ui (across branches: carried to Root)
 */
export const TREE: Omit<SpacesTreeResult, 'root' | 'holds'> = {
  tree: [
    { id: 'design', name: 'Design', children: [{ id: 'wire', name: 'Wireframes', children: [] }, { id: 'copy', name: 'Copy', children: [] }] },
    { id: 'build', name: 'Build', summary: 'The API and its pages, ready to ship', children: [{ id: 'api', name: 'API', children: [] }, { id: 'ui', name: 'UI', children: [] }] },
    { id: 'ship', name: 'Ship', children: [] },
    { id: 'old', name: 'Old', children: [] },
  ],
  finished: [['old']],
}

const edge = (over: Partial<SpacesLinksResult['edges'][number]> & Pick<SpacesLinksResult['edges'][number], 'from' | 'to' | 'kind'>): SpacesLinksResult['edges'][number] => ({
  key: linkKey(over),
  source: 'link',
  at: '2026-12-01T10:00:00Z',
  by: null,
  session: null,
  why: null,
  stacked: false,
  plan: null,
  ...over,
})

export const LINKS: SpacesLinksResult = {
  edges: [
    edge({ from: ['design'], to: ['build'], kind: 'blocks' }),
    edge({ from: ['build'], to: ['ship'], kind: 'blocks', by: { module: 'kehikot.claude', name: 'Claude' }, why: 'Ship needs the build', stacked: true }),
    edge({ from: ['build', 'api'], to: ['build', 'ui'], kind: 'blocks' }),
    edge({ from: ['design', 'copy'], to: ['build', 'ui'], kind: 'shares' }),
  ],
  off: null,
}

export const STATES: Omit<SpacesStatesResult, 'steps'> = {
  states: [
    { space: ['design'], state: 'done', why: 'Every conversation finished.', watched: 0, parent: 'on', finished: false, turn: null, turnWhy: '', left: null },
    { space: ['design', 'wire'], state: 'done', why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null },
    { space: ['design', 'copy'], state: 'done', why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null },
    { space: ['build'], state: 'working', why: 'A conversation is working.', watched: 1, parent: 'off', finished: false, turn: null, turnWhy: '', left: null },
    { space: ['build', 'api'], state: 'you', why: 'Waits for your answer.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null },
    { space: ['build', 'ui'], state: 'blocked', why: 'Waits for API.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null },
    { space: ['ship'], state: 'blocked', why: 'Waits for Build.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null },
    { space: ['old'], state: 'done', why: '', watched: 0, parent: null, finished: true, turn: null, turnWhy: '', left: null },
  ],
  root: { parent: 'on' },
}

/** 2.134.0: the same tree with each space's kehikko (Build has its own, its sub-spaces use it), and the root's. */
export const TREE_KEHIKOT: Omit<SpacesTreeResult, 'holds'> = {
  ...TREE,
  tree: TREE.tree.map((node) =>
    node.id === 'build'
      ? { ...node, kehikko: { key: 'wide', name: 'Wide', id: 3, own: true }, children: node.children.map((child) => ({ ...child, kehikko: { key: 'wide', name: 'Wide', id: 3, own: false } })) }
      : { ...node, kehikko: null },
  ),
  root: { kehikko: { key: 'main', name: 'Main', id: 1, own: true }, sections: [] },
}

/**
 * 2.158.0: Root's sections, Make, Release and an empty Later: Design in none, Build in Make, Ship in Release, so both
 * of Root's blocks lines run from one column to the next.
 */
export const TREE_SECTIONED: Omit<SpacesTreeResult, 'holds'> = {
  ...TREE,
  tree: TREE.tree.map((node) => (node.id === 'build' ? { ...node, section: 'make' } : node.id === 'ship' ? { ...node, section: 'release' } : node)),
  root: {
    kehikko: null,
    sections: [
      { id: 'make', name: 'Make' },
      { id: 'release', name: 'Release' },
      { id: 'later', name: 'Later' },
    ],
  },
}

/**
 * Jalez/kehikko-map#10, as it was found: the space Catalog with four sub-spaces and three blocks links an agent made
 * with edit_space's follows, with no why — a chain with a branch (Catalog → Tools → Migration, and Catalog → Skills).
 * `why` gives each link a reason, as edit_space now takes one.
 */
export function catalog(why: string | null = null): MapRead {
  const ids = ['catalog', 'tools', 'migration', 'skills']
  const tree = [{ id: 'catalog', name: 'Catalog', children: ids.map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), children: [] })) }]
  const by = { module: 'kehikot.kehikko', name: 'Kehikko' }
  const links = [
    edge({ from: ['catalog', 'catalog'], to: ['catalog', 'tools'], kind: 'blocks', by, why }),
    edge({ from: ['catalog', 'tools'], to: ['catalog', 'migration'], kind: 'blocks', by, why }),
    edge({ from: ['catalog', 'catalog'], to: ['catalog', 'skills'], kind: 'blocks', by, why }),
  ]
  const states = ids.map((id) => ({ space: ['catalog', id], state: id === 'catalog' ? ('working' as const) : ('blocked' as const), why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '', left: null }))
  return mapOf({ tree, finished: [] }, { edges: links, off: null }, { states, root: { parent: null } })
}

/** 2.134.0: Build's plan — one step started (in Build › API), two not started yet (ghosts). */
export const STEPS: SpacesStatesResult['steps'] = [
  { top: 'build', module: 'kehikot.plans', id: 'api', title: 'API', after: [], space: ['build', 'api'], plan: 'Plans', state: 'you', why: 'Waits for your answer.' },
  { top: 'build', module: 'kehikot.plans', id: 'docs', title: 'Write the docs', after: ['api'], space: null, plan: 'Plans', state: 'blocked', why: 'It waits for API.' },
  { top: 'build', module: 'kehikot.plans', id: 'demo', title: 'Demo', after: ['docs'], space: null, plan: 'Plans', state: 'blocked', why: 'It waits for Write the docs.' },
]

/** One row of the host's shared tracker reading, as `tracker.get` answers it: a GitHub issue unless `over` says else. */
export function trackerRow(over: Partial<TrackerRow> & Pick<TrackerRow, 'number'>): TrackerRow {
  const tracker = over.tracker ?? 'github'
  const repo = over.repo ?? (tracker === 'gitlab' ? 'thesis/app' : 'jalez/thesis')
  const kind = over.kind ?? 'issue'
  return trackerRowSchema.parse({
    ref: `${tracker === 'gitlab' && kind === 'change' ? '!' : 'gh#'}${over.number}`,
    tracker,
    host: tracker === 'gitlab' ? 'gitlab.com' : 'github.com',
    repo,
    kind,
    state: 'open',
    title: `Item ${over.number}`,
    url: `https://${tracker === 'gitlab' ? 'gitlab.com' : 'github.com'}/${repo}/${over.number}`,
    readAt: '2026-12-10T08:00:00.000Z',
    ...over,
  })
}

/**
 * What the spaces of `TREE` hold of the trackers, by node key, as `Spaces.held` answers: Build a pull request whose CI
 * failed and whose review asks for changes, an open issue and a closed one (one more than a node shows); Ship a GitLab
 * merge request in draft with its CI running; Design one closed issue.
 */
export const HELD: ReadonlyMap<string, TrackerRow[]> = new Map([
  [
    'build',
    [
      trackerRow({ number: 12, title: 'Build the API' }),
      trackerRow({ number: 9, state: 'closed', title: 'Pick the stack' }),
      trackerRow({ number: 41, kind: 'change', pipeline: 'failed', review: 'changes-requested', title: 'API: first endpoints' }),
    ],
  ],
  ['ship', [trackerRow({ number: 56, tracker: 'gitlab', kind: 'change', draft: true, pipeline: 'running', title: 'Release script' })]],
  ['design', [trackerRow({ number: 3, state: 'closed', title: 'Wireframes' })]],
])
