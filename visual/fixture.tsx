import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { HostRefused } from 'kehikot-module-protocol/client'

import '../src/index.css'

import { Screen } from '../src/app.tsx'
import { mapOf, type MapRead } from '../src/map.ts'
import type { Spaces } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { LINKS, STATES, TREE } from '../test/fixture.ts'

/*
 * The page `shoot.mjs` photographs: the Map's own `Screen`, as wide as the window (which is how a container holds
 * it), drawn from a made-up host and a fake `Spaces` — no Kehikot, no network. Query:
 *   ?case=linked    the test fixture's roadmap at Root: Design → Build → Ship, done, working, waiting.
 *   ?case=unlinked  eight sub-spaces, none in order: the get-started panel above the cards.
 *   ?case=running   Build not started; the shot presses Start, and the work it started runs: Stop.
 *   ?case=blocked   inside Build: API needs you, UI waits for API.
 *   ?case=editor    the linked roadmap with "Edit links" open (the shot presses it).
 *   ?case=error     the Map read once, then Kehikot was too busy to answer; and a Start nothing could do.
 *   ?theme=dark     the `dark` class on <html>, set before the first draw, as `useHost` sets it from the host.
 *   ?agent=1        the host named the kehikko's agent and its spelling (`context.agent`).
 */

const params = new URLSearchParams(location.search)
const dark = params.get('theme') === 'dark'
const which = params.get('case') ?? 'linked'
document.documentElement.classList.toggle('dark', dark)
document.documentElement.classList.toggle('light', !dark)

function unlinkedMap(): MapRead {
  const tree = ['research', 'design', 'api', 'ui', 'tests', 'docs', 'beta', 'launch'].map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), children: [] }))
  const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: 'Nobody is on it, and it waits for nothing.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

/** The fixture's roadmap with Build in the state given. */
const withBuild = (state: 'idle' | 'working'): MapRead =>
  mapOf(TREE, LINKS, { ...STATES, states: STATES.states.map((row) => (row.space.join('/') === 'build' ? { ...row, state, why: state === 'working' ? 'A conversation is working.' : '' } : row)) })

function Fixture() {
  const [stamp, setStamp] = useState('s0')
  const [build, setBuild] = useState<'idle' | 'working'>(which === 'running' || which === 'error' ? 'idle' : 'working')
  const busy = which === 'error' && stamp !== 's0'
  /* The error case: news arrives once the first read is drawn, and Kehikot is too busy to answer it. */
  useEffect(() => {
    if (which === 'error') setTimeout(() => setStamp('s1'), 50)
  }, [])
  const spaces = useMemo<Spaces>(
    () => ({
      read: () =>
        busy
          ? Promise.reject(new HostRefused({ reason: 'silent', error: 'The host was asked spaces.tree and had not answered 12 seconds later.' }))
          : Promise.resolve(which === 'unlinked' ? unlinkedMap() : withBuild(build)),
      link: () => Promise.resolve({ outcome: 'unchanged', why: '', key: null }),
      open: () => Promise.resolve(null),
      start: () => {
        if (which === 'error') return Promise.resolve({ outcome: 'unavailable', why: 'Nothing on this computer that is in use provides that.', answer: null })
        /* As if the person confirmed in Kehikot's dialog and the conversation went to work: the host's news follows. */
        setTimeout(() => (setBuild('working'), setStamp('s2')), 50)
        return Promise.resolve({ outcome: 'asked', why: '', answer: null })
      },
      stop: () => Promise.resolve({ outcome: 'asked', why: '', answer: null }),
    }),
    [build, busy],
  )
  const host: Host = {
    where: 'hosted',
    project: 'Thesis',
    projectPath: '/work/thesis',
    theme: dark ? 'dark' : 'light',
    header: () => {},
    request: () => Promise.reject(new Error('no host in the fixture')),
    space: which === 'blocked' ? ['build'] : null,
    spacesStamp: stamp,
    agent: params.get('agent') === '1' ? { name: 'Claude', skillPrefix: '/' } : null,
  }
  return <Screen host={host} spaces={spaces} />
}

createRoot(document.getElementById('root')!).render(<Fixture />)
