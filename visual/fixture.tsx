import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'

import type { SpacesRunsResult } from 'kehikot-module-protocol'
import { HostRefused } from 'kehikot-module-protocol/client'

import '../src/index.css'

import { Screen } from '../src/app.tsx'
import type { View } from '../src/header.ts'
import { mapOf, type MapRead } from '../src/map.ts'
import type { Spaces } from '../src/wire/spaces.ts'
import type { Host } from '../src/wire/use-kehikot.ts'
import { HELD, LINKS, STATES, TREE, TREE_SECTIONED, catalog, trackerRow } from './data.ts'

/*
 * The page `shoot.mjs` photographs: the Map's own `Screen`, as wide as the window (which is how a container holds
 * it), drawn from a made-up host and a fake `Spaces` — no Kehikot, no network. Query:
 *   ?case=linked     the made-up map at Root (`data.ts`): Design → Build → Ship, done, working, waiting; an agent's line, one set inside.
 *   ?case=branched   #10's catalog: Catalog → Tools → Migration and Catalog → Skills, each with its why; Catalog working,
 *                    the rest waiting. `agent-menu` and `connect` are the same Map, for the shots that open a line's menu
 *                    and draw a link.
 *   ?case=unlinked   eight sub-spaces, none linked: the one line on how to link them, above the nodes.
 *   ?case=long       long names and summaries, and spaces with neither: every node as tall, names cut at two lines.
 *   ?case=empty      a space with no sub-spaces: one line and the next step, nothing else.
 *   ?case=running    Build not started; the shot presses Start, and the work it started runs: Stop.
 *   ?case=blocked    inside Build: API needs you, UI waits for API.
 *   ?case=error      the Map read once, then Kehikot was too busy to answer; and a Start nothing could do.
 *   ?case=sections   Root in sections (2.158.0): Design in none, Build in Make, Ship in Release, Later empty — one
 *                    column each where they fit, the list grouped by section where they do not. `section-menu` is the
 *                    same Map, for the shot that opens Make's menu.
 *   ?case=linked-space  Mobile's Map: its own Push notifications, and Sign in linked from Web (2.160.0).
 *   ?view=list       the ordered list view, as the person picks it; `?view=canvas` the canvas. Neither: the Map picks.
 *   ?theme=dark      the `dark` class on <html>, set before the first draw, as `useHost` sets it from the host.
 *   ?agent=1         the host named the kehikko's agent and its spelling (`context.agent`).
 * Every case's spaces hold issues and changes (`ALL_HELD`), drawn on their nodes. `ten` and `sections` have runs at
 * work and waiting too (`runsOf`, 2.161.0).
 */

const params = new URLSearchParams(location.search)
const dark = params.get('theme') === 'dark'
const which = params.get('case') ?? 'linked'
const view: View | null = params.get('view') === 'list' ? 'list' : params.get('view') === 'canvas' ? 'canvas' : null
document.documentElement.classList.toggle('dark', dark)
document.documentElement.classList.toggle('light', !dark)

function unlinkedMap(): MapRead {
  const tree = ['research', 'design', 'api', 'ui', 'tests', 'docs', 'beta', 'launch'].map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), children: [] }))
  const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: 'Nobody is on it, and it waits for nothing.', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

/**
 * The ten unlinked sub-spaces the person met 0.1.10's letters on: one working, one needing them; half with no summary;
 * kehikkos of their own, one unnamed, some of the space above, and some the host sent none for.
 */
function tenMap(): MapRead {
  const names = ['Host', 'Protocol', 'Desktop', 'Agent modules', 'Map', 'Queue', 'Journeys', 'Paper', 'Other modules', 'Issue intake']
  const SUMMARY: Record<string, string> = {
    Host: 'Runs every module on one canvas per project',
    Protocol: 'The messages modules and the host speak',
    Map: 'Sub-spaces as a flow you can link',
    Journeys: 'What has to become true, step by step',
    'Issue intake': 'Turns new issues into placed work',
  }
  const KEHIKKO: Record<string, { key: string; name: string; id: number; own: boolean }> = {
    Host: { key: 'host-wide', name: 'Host, wide', id: 2, own: true },
    Protocol: { key: 'k-7f3a', name: '', id: 4, own: true },
    Desktop: { key: 'main', name: 'Main', id: 1, own: false },
    'Agent modules': { key: 'agents', name: 'Agents side by side', id: 5, own: true },
    Map: { key: 'map-review', name: 'Map review', id: 6, own: true },
    Journeys: { key: 'main', name: 'Main', id: 1, own: false },
  }
  const tree = names.map((name) => ({ id: name.toLowerCase().replace(' ', '-'), name, summary: SUMMARY[name] ?? null, kehikko: KEHIKKO[name] ?? null, children: [] }))
  const states = tree.map((one, index) => ({ space: [one.id], state: index === 1 ? ('working' as const) : index === 3 ? ('you' as const) : ('idle' as const), why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

/** Spaces with long names and summaries, and one with neither: what made a node tall up to 0.1.9. */
function longMap(): MapRead {
  const tree = [
    { id: 'research', name: 'Research into how people actually read long maps of their work', summary: 'What readers need from a map, from five interviews', children: [] },
    { id: 'design', name: 'Design', summary: 'Wireframes and the copy for every screen', children: [] },
    { id: 'build', name: 'Build the whole thing end to end, with its tests and its documentation', children: [] },
    { id: 'ship', name: 'Ship', children: [] },
  ]
  const states = tree.map((one) => ({ space: [one.id], state: 'idle' as const, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' }))
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states, root: { parent: null } })
}

/**
 * A parent with one own and one linked sub-space (2.160.0): Web › Sign in is also listed under Mobile, whose Map is
 * shown — Push notifications its own, Sign in linked from Web (dashed, muted, the link icon), ready.
 */
function linkedSpaceMap(): MapRead {
  const tree = [
    { id: 'web', name: 'Web', children: [{ id: 'signin', name: 'Sign in', summary: 'One sign-in screen for the web and the apps', alsoUnder: ['mobile'], children: [] }, { id: 'checkout', name: 'Checkout', children: [] }] },
    { id: 'mobile', name: 'Mobile', children: [{ id: 'push', name: 'Push notifications', summary: 'Tell people when their order ships', children: [] }] },
  ]
  const row = (space: string[], state: 'ready' | 'working' | 'idle') => ({ space, state, why: '', watched: 0, parent: null, finished: false, turn: null, turnWhy: '' })
  return mapOf({ tree, finished: [] }, { edges: [], off: null }, { states: [row(['web', 'signin'], 'ready'), row(['web', 'checkout'], 'idle'), row(['mobile', 'push'], 'working')], root: { parent: null } })
}

/** The fixture's map with Build in the state given. */
const withBuild = (state: 'idle' | 'working'): MapRead =>
  mapOf(TREE, LINKS, { ...STATES, states: STATES.states.map((row) => (row.space.join('/') === 'build' ? { ...row, state, why: state === 'working' ? 'A conversation is working.' : '' } : row)) })

/**
 * The runs at work and waiting (`spaces.runs`, 2.161.0). Ten: Protocol's conversation works, Host waits 2nd and Map 1st
 * in Root's queue for room. Sections: Build works, Ship waits. Since: twelve minutes ago, so the words stay the same.
 */
function runsOf(): SpacesRunsResult | null {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
  const run = (space: string, title: string) => ({ id: `run-${space}`, space: [space], title, module: 'kehikot.claude', session: '4f2a91c0d3e5', since: ago(12), by: { module: null, session: null, space: null, name: '' } })
  const wait = (space: string, title: string, place: number) => ({ id: `wait-${space}`, space: [space], title, queue: [], place, since: ago(5), waits: { limit: 'at-work' as const, count: 3, of: 3 }, by: { module: null, session: null, space: null, name: '' } })
  const limits = { atWork: 3, startsAnHour: 10, depth: 3, queued: 2 }
  if (which === 'ten') return { runs: [run('protocol', 'Version the wire')], waiting: [wait('map', 'Mark queued spaces', 1), wait('host', 'Answer spaces.runs', 2)], limits }
  if (SECTIONS) return { runs: [run('build', 'Build the API')], waiting: [wait('ship', 'Ship the beta', 1)], limits }
  return null
}

const CATALOG = ['branched', 'agent-menu', 'connect'].includes(which)
const SECTIONS = ['sections', 'section-menu'].includes(which)

/**
 * What each space holds of the trackers: `data.ts`'s (`HELD`: Build's failing pull request with changes asked, Ship's
 * draft merge request with CI running, Design's closed issue), and in the catalog a merged pull request and a passing
 * one waiting for review.
 */
const ALL_HELD = new Map([
  ...HELD,
  ['catalog/catalog', [trackerRow({ number: 120, kind: 'change', state: 'merged', pipeline: 'success', review: 'approved', title: 'The tool list' })]],
  ['catalog/tools', [trackerRow({ number: 131, kind: 'change', pipeline: 'success', review: 'required', title: 'Tools read the list' }), trackerRow({ number: 118, title: 'Tools' })]],
])

function Fixture() {
  const [stamp, setStamp] = useState('s0')
  /* The legend's switch, as the host keeps it: `?legend=1` starts with it shown. */
  const [legend, setLegend] = useState(params.get('legend') === '1')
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
          : Promise.resolve(which === 'linked-space' ? linkedSpaceMap() : which === 'unlinked' ? unlinkedMap() : which === 'ten' ? tenMap() : which === 'long' ? longMap() : CATALOG ? catalog('Needs the tool list') : SECTIONS ? mapOf(TREE_SECTIONED, LINKS, STATES) : withBuild(build)),
      link: () => Promise.resolve({ outcome: 'unchanged', why: '', key: null }),
      sections: () => Promise.resolve({ outcome: 'unchanged', why: '', section: null, sections: [] }),
      describe: (_, summary) => Promise.resolve({ outcome: 'unchanged', why: '', summary }),
      open: () => Promise.resolve(null),
      start: () => {
        if (which === 'error') return Promise.resolve({ outcome: 'unavailable', why: 'Nothing on this computer that is in use provides that.', answer: null })
        /* As if the person confirmed in Kehikot's dialog and the conversation went to work: the host's news follows. */
        setTimeout(() => (setBuild('working'), setStamp('s2')), 50)
        return Promise.resolve({ outcome: 'asked', why: '', answer: null })
      },
      stop: () => Promise.resolve({ outcome: 'asked', why: '', answer: null }),
      held: (paths) => Promise.resolve(new Map(paths.map((path) => [path.join('/'), ALL_HELD.get(path.join('/')) ?? []]))),
      runs: () => Promise.resolve(runsOf()),
      unqueue: () => Promise.resolve({ outcome: 'unchanged', why: '' }),
    }),
    [build, busy],
  )
  const host: Host = {
    where: 'hosted',
    /* A host that draws the header, as Kehikot does: the page draws no control of its own. */
    drawsHeader: true,
    project: 'Thesis',
    projectPath: '/work/thesis',
    theme: dark ? 'dark' : 'light',
    header: () => {},
    request: () => Promise.reject(new Error('no host in the fixture')),
    space: which === 'linked-space' ? ['mobile'] : which === 'blocked' ? ['build'] : CATALOG ? ['catalog'] : which === 'empty' ? ['ship'] : null,
    spacesStamp: stamp,
    agent: params.get('agent') === '1' ? { name: 'Claude', skillPrefix: '/' } : null,
    trackerAt: 't0',
    legend,
    showLegend: setLegend,
  }
  return <Screen host={host} spaces={spaces} view={view} />
}

createRoot(document.getElementById('root')!).render(<Fixture />)
