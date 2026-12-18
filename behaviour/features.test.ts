import { afterAll, describe, test } from 'bun:test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { runFeatures } from 'kehikot-module-protocol/testing/gherkin'

import { BrowserWorld, closeBrowser, gated } from './browser.ts'
import { agentSteps } from './steps-agent.ts'
import { browserSteps } from './steps-browser.ts'
import { givenSteps } from './steps-given.ts'
import { pageSteps } from './steps-page.ts'
import { MapWorld } from './world.ts'

/**
 * The hand-written features in this folder, run end to end against the real Map (`world.ts`). Every scenario names
 * the use cases it covers (`docs/use-cases.md`); a use case with none is on `uncovered.json`, which only shrinks. Fails
 * on a sentence with no definition or more than one, and on a definition no feature uses.
 */
const features = readdirSync(import.meta.dir)
  .filter((name) => name.endsWith('.feature'))
  .sort()
  .map((name) => ({ file: `behaviour/${name}`, text: readFileSync(join(import.meta.dir, name), 'utf8') }))

const known = [...readFileSync(join(import.meta.dir, '..', 'docs', 'use-cases.md'), 'utf8').matchAll(/\*\*(UC-MAP-\d+)\*\*/g)].map((one) => one[1]!)
const uncovered = JSON.parse(readFileSync(join(import.meta.dir, 'uncovered.json'), 'utf8')) as string[]

runFeatures({
  features,
  steps: [...givenSteps, ...pageSteps, ...agentSteps, ...browserSteps],
  world: async () => new MapWorld(),
  /* A scenario tagged @world:browser plays in the real page in Chromium, where one is installed (`gated`, browser.ts). */
  worlds: { browser: async () => new BrowserWorld() },
  runner: { describe, test: gated(test) },
  useCases: { known, uncovered },
  main: process.env.GITHUB_REF_NAME === 'main',
})

afterAll(closeBrowser)
