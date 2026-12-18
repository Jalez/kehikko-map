import { defineSteps } from 'kehikot-module-protocol/testing/gherkin'

import {
  FLOW_SAID,
  KIND_SAID,
  TAG_SAID,
  actSaid,
  actionsOf,
  connectChoices,
  edgeTold,
  kehikkoSaid,
  legendOf,
  linkCall,
  actsOn,
  linkedSaid,
  lockedOf,
  nextStepSaid,
  subStatesSaid,
  unlinked,
  ACTION_LABEL,
  ROOT_NAME,
} from '../src/map.ts'
import { heldLine, heldOf } from '../src/held.ts'
import { queuedMark, runsSaid } from '../src/runs.ts'
import { columnSaid, columnsOf, sectionCall } from '../src/sections.ts'

import type { MapWorld } from './world.ts'

/** What the person does in the Map's page, and what they can tell from it. */

const same = (said: unknown, want: unknown, what: string) => {
  if (said !== want) throw new Error(`${what}:\n      said: ${JSON.stringify(said)}\n    wanted: ${JSON.stringify(want)}`)
}

const sectionId = (w: MapWorld, name: string): string => {
  const found = w.flow().sections.find((one) => one.name === name)
  if (!found) throw new Error(`this Map has no section ${JSON.stringify(name)}`)
  return found.id
}

export const pageSteps = defineSteps<MapWorld>((define) => {
  /* ------------------------------------------------------------ looking and moving */

  define('the person is looking at the Map of Root', (w) => w.lookAt([]))
  define('the person is looking at the Map of {string}', (w, name) => w.lookAt(w.host.pathOf(String(name))))
  define('Kehikot says the spaces changed', (w) => w.read())
  define('Kehikot is too busy to answer', (w) => {
    w.host.silent = 1
  })
  define('the person goes into {string}', async (w, name) => {
    w.mark = w.host.asked.length
    w.at = w.node(String(name)).path
    await w.read()
  })
  define('the person goes back up to {string}', async (w, name) => {
    const crumb = w.flow().crumbs.find((one) => one.name === name)
    if (!crumb) throw new Error(`${name} is not above this Map`)
    w.at = crumb.path
    await w.read()
  })
  define('the person presses Open on the kehikko', async (w) => {
    const why = await w.spaces.open(w.flow().at)
    w.note = why
  })
  define('the person presses the link mark on {string}', async (w, name) => {
    const linked = w.node(String(name)).linked
    if (!linked) throw new Error(`${name} is not marked as linked`)
    if (!linked.home.length) w.at = []
    else w.note = await w.spaces.open(linked.home)
  })
  define('the person switches {word} to {string}', (w, item, value) => w.switch(String(item).toLowerCase(), String(value)))

  /* ------------------------------------------------------------ what the Map shows */

  define('the Map shows {string}', (w, list) => same(w.order().map((node) => node.name).join(', '), list, 'the sub-spaces, in order'))
  define('{string} is folded under Finished', (w, name) => {
    if (!w.flow().finished.some((one) => one.name === name)) throw new Error(`${name} is not under Finished`)
  })
  define('{string} says {string}', (w, name, word) => same(w.badge(String(name)).label, word, `what ${name} says`))
  define('{string} says where it works {string}', (w, name, said) => {
    const kehikko = w.node(String(name)).kehikko
    same(kehikko ? kehikkoSaid(kehikko) : null, said, `the kehikko of ${name}`)
  })
  define('the lock on {string} says {string}', (w, name, said) => {
    const node = w.node(String(name))
    if (!lockedOf(node, w.waiting(node))) throw new Error(`${name} shows no lock`)
    same(w.badge(String(name)).title, said, `the lock on ${name}`)
  })
  define('{string} shows the summary {string}', (w, name, summary) => same(w.node(String(name)).summary, summary, `the summary of ${name}`))
  define('{string} says of its sub-spaces {string}', (w, name, said) => same(subStatesSaid(w.node(String(name))), said, `what ${name} says of its sub-spaces`))
  define('{string} says it holds {string}', (w, name, said) => same(heldLine(heldOf(w.held.get(w.node(String(name)).key) ?? [])), said, `what ${name} holds`))
  define('{string} says of its runs {string}', (w, name, said) => {
    const all = runsSaid(w.runs.get(w.node(String(name)).key), w.names(), Date.now())
    if (!all.includes(String(said))) throw new Error(`${name}'s runs say ${JSON.stringify(all)}`)
  })
  define('{string} is marked {string}', (w, name, mark) => {
    const node = w.node(String(name))
    same(node.linked ? linkedSaid(node.linked) : queuedMark(w.runs.get(node.key)), mark, `the mark on ${name}`)
  })
  define('{string} is not marked queued', (w, name) => same(queuedMark(w.runs.get(w.node(String(name)).key)), null, `the mark on ${name}`))
  define('the line between {string} and {string} says {string}', (w, a, b, said) => {
    const edge = w.line(String(a), String(b))
    same(edgeTold(edge, w.names(), w.flowOf(edge)), said, 'the line')
  })
  define('no line is drawn between {string} and {string}', (w, a, b) => {
    const keys = [w.node(String(a)).key, w.node(String(b)).key]
    if (w.lines().some((edge) => keys.includes(edge.from) && keys.includes(edge.to))) throw new Error(`a line is drawn between ${a} and ${b}`)
  })
  define('the legend explains {string}', (w, said) => {
    const words = legendOf(w.lines(), w.byKey()).map((one) => (one in KIND_SAID ? KIND_SAID[one as keyof typeof KIND_SAID] : one in FLOW_SAID ? FLOW_SAID[one as keyof typeof FLOW_SAID] : TAG_SAID[one as keyof typeof TAG_SAID].means))
    if (!words.includes(String(said))) throw new Error(`the legend says ${JSON.stringify(words)}`)
  })
  define('the list reads {string}', (w, said) => {
    same(w.view, 'list', 'the view')
    same(w.list(), said, 'the list')
  })
  define('the columns are {string}', (w, said) => {
    const columns = columnsOf(w.order(), w.flow().sections) ?? []
    same(columns.map((one) => `${columnSaid(one.section)}: ${one.nodes.map((node) => node.name).join(', ')}`).join(' | '), said, 'the columns')
  })
  define('the Map says {string}', (w, said) => {
    const flow = w.flow()
    const lines = [w.readFail, flow.nodes.length === 0 ? nextStepSaid(flow.here?.name ?? ROOT_NAME, w.agent, true) : unlinked(flow) ? nextStepSaid(flow.here?.name ?? ROOT_NAME, w.agent, false) : ''].filter(Boolean)
    if (!lines.includes(String(said))) throw new Error(`the Map says ${JSON.stringify(lines)}`)
  })
  define('the person is told {string}', (w, said) => same(w.note, said, 'what the person is told'))
  define('the header offers to go back up to {string}', (w, name) => {
    const up = w.header().find((item) => item.id === 'up') as { options?: { label: string }[] } | undefined
    if (!up?.options?.some((one) => one.label === name)) throw new Error(`the header offers no way up to ${name}`)
  })
  define('an agent may press only {string} in the header', (w, list) => {
    same(w.header().filter((item) => 'agents' in item && item.agents).map((item) => item.label).join(', '), list, 'the header items agents may press')
  })
  define('the kehikko has not moved', (w) => same(w.host.went.length, 0, 'how often the kehikko was moved'))
  define('the kehikko goes to {string}', (w, name) => same(w.host.went.at(-1)?.join('/'), w.host.pathOf(String(name)).join('/'), 'where the kehikko went'))

  /* ------------------------------------------------------------ the person's edits and presses */

  define('the person draws from {string} to {string} and picks {string}', async (w, from, to, said) => {
    const choice = connectChoices(w.node(String(from)), w.node(String(to)))?.find((one) => one.said === said)
    if (!choice) throw new Error(`drawing from ${from} to ${to} offers no ${JSON.stringify(said)}`)
    await w.link(choice.call)
  })
  define('the line between {string} and {string} offers {string}', (w, a, b, list) => {
    const edge = w.line(String(a), String(b))
    same(actsOn(edge).map((act) => actSaid(act, edge, w.names())).join(', '), list, "the line's menu")
  })
  define('the person presses {string} on the line between {string} and {string}', async (w, said, a, b) => {
    const edge = w.line(String(a), String(b))
    const act = actsOn(edge).find((one) => actSaid(one, edge, w.names()) === said)
    if (!act) throw new Error(`the line's menu has no ${JSON.stringify(said)}`)
    await w.link(linkCall(edge, act))
  })
  define('{string} offers {string}', (w, name, list) => {
    const node = w.node(String(name))
    same(actionsOf(node.state, w.started.has(node.key), lockedOf(node, w.waiting(node))).map((one) => ACTION_LABEL[one]).join(', '), list, `the buttons of ${name}`)
  })
  define('the person presses Start on {string}', (w, name) => w.press(String(name), 'start'))
  define('the person presses Stop on {string}', (w, name) => w.press(String(name), 'stop'))
  define('the person presses Open on {string}', (w, name) => w.press(String(name), 'open'))
  define('Kehikot is asked to start {string} in {string}', (w, title, name) => {
    const call = w.host.calls.at(-1)
    same(call?.op, 'start', 'what Kehikot was asked')
    same(call?.body.title, title, 'the title of the work')
    same((call?.body.space as string[]).join('/'), w.host.pathOf(String(name)).join('/'), 'the space to work in')
  })
  define('Kehikot is asked to stop the work Map started in {string}', (w, name) => {
    const call = w.host.calls.at(-1)
    same(call?.op, 'stop', 'what Kehikot was asked')
    same((call?.body.forSpace as string[]).join('/'), w.host.pathOf(String(name)).join('/'), 'the space to stop work in')
  })
  define('the person cancels the start waiting in {string}', (w, name) => w.unqueue(String(name)))

  define('the person adds the section {string}', (w, name) => w.sections(sectionCall.add(w.flow().at, String(name))))
  define('the person puts {string} in the section {string}', (w, name, section) => w.sections(sectionCall.place(w.node(String(name)), sectionId(w, String(section)))))
  define('the person renames the section {string} to {string}', (w, section, name) => w.sections(sectionCall.rename(w.flow().at, sectionId(w, String(section)), String(name))))
  define('the person moves the section {string} first', (w, section) => w.sections(sectionCall.move(w.flow().at, sectionId(w, String(section)), null)))
  define('the person removes the section {string}', (w, section) => w.sections(sectionCall.remove(w.flow().at, sectionId(w, String(section)))))
  define('the person writes the summary {string} for {string}', (w, summary, name) => w.describe(String(name), String(summary)))

  /* ------------------------------------------------------------ what was asked of Kehikot */

  define('Kehikot was asked for no tree, links or runs since', (w) => {
    const asked = w.askedSince().filter((one) => one === 'spaces.tree' || one === 'spaces.links' || one === 'spaces.runs')
    same(asked.join(', '), '', 'what was asked again')
  })
  define('Kehikot was asked for the tree since', (w) => {
    if (!w.host.asked.slice(w.mark).some((one) => one.method === 'spaces.tree')) throw new Error('the tree was not asked for again')
  })
})
