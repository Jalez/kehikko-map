import { spaceRunSchema, spaceWaitingSchema, trackerRowSchema } from 'kehikot-module-protocol'
import { fakeSpaceId as slug } from 'kehikot-module-protocol/testing'
import { defineSteps } from 'kehikot-module-protocol/testing/gherkin'

import { AGENT, AGENT_TOKEN, type MapWorld } from './world.ts'

/**
 * The project as it is before the person looks: its spaces, their states and links, what they hold and what runs —
 * all of it the host's, set on the protocol's stand-in Kehikot (`fakeKehikot`). Names are the person's; ids are made from them.
 */

const names = (list: string): string[] => list.split(',').map((one) => one.trim()).filter(Boolean)
const STATES = ['working', 'done', 'ready', 'blocked', 'idle']
const MINUTE = 60_000

export const givenSteps = defineSteps<MapWorld>((define) => {
  define('Root holds {string}', (w, list) => {
    for (const name of names(String(list))) w.host.add([], name)
  })
  define('{string} holds {string}', (w, parent, list) => {
    const path = w.host.pathOf(String(parent))
    for (const name of names(String(list))) w.host.add(path, name)
  })
  define('{string} is added to Root', (w, name) => {
    w.host.add([], String(name))
    w.host.stamp += 1
  })

  define('{string} is {word}', (w, name, state) => {
    if (!STATES.includes(String(state))) throw new Error(`${state} is not a state a space is in: ${STATES.join(', ')}`)
    w.host.setState(w.host.pathOf(String(name)), { state: String(state) })
  })
  define('{string} needs the person: {string}', (w, name, why) => {
    w.host.setState(w.host.pathOf(String(name)), { state: 'you', why: String(why) })
  })
  define('{string} was left {word}', (w, name, how) => {
    if (how !== 'paused' && how !== 'stalled') throw new Error(`a space is left paused or stalled, not ${how}`)
    w.host.setState(w.host.pathOf(String(name)), { state: 'idle', left: how })
  })
  define('the person finished {string}', (w, name) => {
    w.host.finished.push(w.host.pathOf(String(name)))
  })

  define('{string} waits for {string}', (w, to, from) => {
    w.host.links.push({ from: w.host.pathOf(String(from)), to: w.host.pathOf(String(to)), kind: 'blocks', by: null, why: null, stacked: false })
  })
  define('{string} and {string} share work', (w, a, b) => {
    w.host.links.push({ from: w.host.pathOf(String(a)), to: w.host.pathOf(String(b)), kind: 'shares', by: null, why: null, stacked: false })
  })
  define('an agent linked {string} to wait for {string}, because {string}', (w, to, from, why) => {
    w.host.links.push({ from: w.host.pathOf(String(from)), to: w.host.pathOf(String(to)), kind: 'blocks', by: AGENT, why: String(why), stacked: false })
  })

  define('the summary of {string} is {string}', (w, name, summary) => {
    w.host.node(w.host.pathOf(String(name)))!.summary = String(summary)
  })
  define('{string} works in the kehikko {string}', (w, name, kehikko) => {
    w.host.node(w.host.pathOf(String(name)))!.kehikko = { key: slug(String(kehikko)), name: String(kehikko), own: true }
  })
  define('{string} is also listed under {string}', (w, name, parent) => {
    w.host.node(w.host.pathOf(String(name)))!.alsoUnder = [slug(String(parent))]
  })

  define('{string} holds the open pull request #{int} {string} whose CI failed', (w, name, number, title) => {
    hold(w, String(name), { number, kind: 'change', state: 'open', pipeline: 'failed', title })
  })
  define('{string} holds the closed issue #{int} {string}', (w, name, number, title) => {
    hold(w, String(name), { number, kind: 'issue', state: 'closed', title })
  })

  define('{string} has had a run at work for {int} minutes: {string} in Claude', (w, name, minutes, title) => {
    w.host.runs.push(spaceRunSchema.parse({ id: `run-${w.host.runs.length + 1}`, space: w.host.pathOf(String(name)), title: String(title), module: AGENT.module, session: '4f2a91c0-1111-4222-8333-444455556666', since: new Date(Date.now() - Number(minutes) * MINUTE - 5_000).toISOString() }))
  })
  define("a start {string} waits in {string}, 2nd in Root's queue, for room", (w, title, name) => {
    w.host.waiting.push(spaceWaitingSchema.parse({ id: `wait-${w.host.waiting.length + 1}`, space: w.host.pathOf(String(name)), title: String(title), queue: [], place: 2, since: new Date().toISOString(), waits: { limit: 'at-work', count: 3, of: 3 } }))
  })

  define('no agent module is on the kehikko', (w) => {
    w.host.agent = false
  })
  define('the agent on the kehikko is {string}, which runs skills with {string}', (w, name, prefix) => {
    w.agent = { name: String(name), skillPrefix: String(prefix) as never }
  })
  define("an agent's conversation is in {string}", (w, name) => {
    w.host.place(AGENT_TOKEN, AGENT, w.host.pathOf(String(name)))
  })
})

/** One item a space holds in the tracker, as the host's shared reading has it (`tracker.get` with `space`). */
function hold(w: MapWorld, name: string, over: Record<string, unknown>): void {
  const key = w.host.pathOf(name).join('/')
  const number = Number(over.number)
  const row = trackerRowSchema.parse({ ref: `gh#${number}`, tracker: 'github', host: 'github.com', repo: 'shop/app', url: `https://github.com/shop/app/${number}`, readAt: '2026-12-10T08:00:00.000Z', ...over, number })
  w.host.held.set(key, [...(w.host.held.get(key) ?? []), row])
}
