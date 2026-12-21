import { skillPath } from 'kehikot-module-protocol'
import { defineSteps } from 'kehikot-module-protocol/testing/gherkin'

import { MANIFEST, answer } from '../doors.ts'
import { servedOrigin } from '../skills.ts'

import type { MapWorld } from './world.ts'

/** What an agent does at the Map's MCP door (`read_map`, `link_spaces`), and what Kehikot reads of the Map's skills. */

const told = (w: MapWorld) => {
  if (!w.told) throw new Error('the agent has called nothing yet')
  return w.told
}

const skillText = async (name: string): Promise<string> => {
  const said = await answer('GET', skillPath(name), new URLSearchParams(), null, null)
  const bytes = said?.raw?.bytes
  if (typeof bytes !== 'string') throw new Error(`Map serves no text for ${name}`)
  return bytes
}

export const agentSteps = defineSteps<MapWorld>((define) => {
  define('the agent reads only blocked spaces', w => w.call('read_map', { only: 'blocked' }))
  define('the agent reads only unfinished spaces', w => w.call('read_map', { only: 'not-done' }))
  define('the agent reads the Map', (w) => w.call('read_map', {}))
  define('the agent reads the Map of what needs the person', (w) => w.call('read_map', { only: 'needs-me' }))
  define('an agent with no place in Kehikot reads the Map', (w) => w.call('read_map', {}, null))
  define('the agent links {string} to wait for {string}, because {string}', (w, to, from, why) =>
    w.call('link_spaces', { from: w.host.pathOf(String(from)), to: w.host.pathOf(String(to)), kind: 'blocks', why }),
  )
  define('the agent takes back the link {string} waits for {string}', (w, to, from) =>
    w.call('link_spaces', { from: w.host.pathOf(String(from)), to: w.host.pathOf(String(to)), kind: 'blocks', remove: true }),
  )

  define('the agent reads {string}', (w, line) => {
    const said = told(w)
    if (said.failed || !said.text.includes(String(line))) throw new Error(`the agent read:\n${said.text}`)
  })
  define('the agent does not read {string}', (w, line) => {
    if (told(w).text.includes(String(line))) throw new Error(`the agent read:\n${told(w).text}`)
  })
  define('the agent is told {string}', (w, said) => {
    const one = told(w)
    if (one.failed || one.text !== said) throw new Error(`the agent was told${one.failed ? ', as a failure' : ''}: ${one.text}`)
  })
  define('the agent is refused with {string}', (w, said) => {
    const one = told(w)
    if (!one.failed || !one.text.includes(String(said))) throw new Error(`the agent was told${one.failed ? ', as a failure' : ''}: ${one.text}`)
  })

  define('Kehikot reads the skills Map offers', async w => {
    for (const { name } of MANIFEST.declares?.skills ?? []) {
      const reply = await answer('GET', skillPath(name), new URLSearchParams(), null, null)
      const text = reply?.raw?.bytes
      if (typeof text !== 'string' || !text.trim()) throw new Error('Empty skill: ' + name)
      w.skills.set(name, text)
    }
  })
  define('Map offers {string}', (w, name) => {
    const offered = [...w.skills.keys()]
    if (!offered.includes(String(name))) throw new Error(`Map offers ${JSON.stringify(offered)}`)
  })
  define('the text of {string} has the agent use {string} and {string}', async (_w, name, a, b) => {
    const text = await skillText(String(name))
    for (const tool of [a, b]) if (!text.includes(String(tool))) throw new Error(`${name} does not name ${tool}`)
  })
  define('the text of {string} names the address Map serves on', async (_w, name) => {
    const text = await skillText(String(name))
    if (!text.includes(servedOrigin()) || text.includes('{{origin}}')) throw new Error(`${name} does not name ${servedOrigin()}`)
  })
})
