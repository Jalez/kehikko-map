import { createRoot } from 'react-dom/client'

import '../src/index.css'

import { Screen } from '../src/app.tsx'
import { mapOf, type MapRead } from '../src/map.ts'
import type { Spaces } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { LINKS, STATES, TREE } from '../test/fixture.ts'

/*
 * The page `shoot.mjs` photographs: the Map's own `Screen`, as wide as the window (which is how a container holds
 * it), drawn from a made-up host and a fake `Spaces` — no Kehikot, no network. Query:
 *   ?case=unlinked  eight sub-spaces, none linked, every one idle: the get-started panel above the cards.
 *   ?case=linked    the test fixture's tree, with blocks, shares and a link from below: the legend, active lines.
 *   ?theme=dark     the `dark` class on <html>, set before the first draw, as `useHost` sets it from the host.
 *   ?agent=1        the host named the kehikko's agent and its spelling (`context.agent`).
 */

const params = new URLSearchParams(location.search)
const dark = params.get('theme') === 'dark'
document.documentElement.classList.toggle('dark', dark)
document.documentElement.classList.toggle('light', !dark)

function unlinkedMap(): MapRead {
  const tree = ['research', 'design', 'api', 'ui', 'tests', 'docs', 'beta', 'launch'].map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), children: [] }))
  const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: 'Nobody is on it, and it waits for nothing.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

const map = params.get('case') === 'linked' ? mapOf(TREE, LINKS, STATES) : unlinkedMap()

const spaces: Spaces = {
  read: () => Promise.resolve(map),
  link: () => Promise.resolve({ outcome: 'unchanged', why: '', key: null }),
  parent: (_space, runs) => Promise.resolve({ outcome: 'unchanged', why: '', mark: runs ? 'on' : 'off' }),
  open: () => Promise.resolve(null),
}

const host: Host = {
  where: 'hosted',
  project: 'Thesis',
  projectPath: '/work/thesis',
  theme: dark ? 'dark' : 'light',
  header: () => {},
  request: () => Promise.reject(new Error('no host in the fixture')),
  space: null,
  spacesStamp: '',
  agent: params.get('agent') === '1' ? { name: 'Claude', skillPrefix: '/' } : null,
}

createRoot(document.getElementById('root')!).render(<Screen host={host} spaces={spaces} />)
