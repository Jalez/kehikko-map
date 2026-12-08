import {
  navigationResult,
  spacesLinkResult,
  spacesLinksResult,
  spacesParentResult,
  spacesStatesResult,
  spacesTreeResult,
  type SpacesLinkResult,
  type SpacesParentResult,
} from 'kehikot-module-protocol'

import { gotoParams, mapOf, type LinkCall, type MapRead } from '@/map'

import type { Host } from './use-kehikot'

/**
 * The spaces' map as the page asks the host for it (protocol 2.132.0): the three reads, the person's edit of a link
 * and their switch of a parent's running of its sub-spaces, and opening a space on the canvas (`view.goto`). Every
 * edit is asked right after the person's press in this page, which is what makes it theirs; the host keeps the rules.
 * An interface, so a screen is drawn in a test with a fake.
 */
export interface Spaces {
  /** The whole Map; `top` is the top-level space being looked at, whose steps' turns the host works out. */
  read(top: string | null): Promise<MapRead>
  link(call: LinkCall): Promise<SpacesLinkResult>
  parent(space: string[], runs: boolean): Promise<SpacesParentResult>
  /** Go to a space on the canvas: null when moved, else the sentence why not. */
  open(path: readonly string[]): Promise<string | null>
}

export function spacesOf(request: Host['request']): Spaces {
  return {
    async read(top) {
      const [tree, links, states] = await Promise.all([
        request('spaces.tree', {}),
        request('spaces.links', {}),
        request('spaces.states', top ? { space: [top] } : {}),
      ])
      return mapOf(spacesTreeResult.parse(tree), spacesLinksResult.parse(links), spacesStatesResult.parse(states))
    },
    async link(call) {
      return spacesLinkResult.parse(await request('spaces.link', { ...call }))
    },
    async parent(space, runs) {
      return spacesParentResult.parse(await request('spaces.parent', { space, runs }))
    },
    async open(path) {
      const params = gotoParams(path)
      if (!params) return 'Root is the project itself: there is no one space to go to.'
      const done = navigationResult.parse(await request('view.goto', params))
      return done.outcome === 'moved' ? null : done.why || 'Kehikot did not go there.'
    },
  }
}

/** A refusal or failure as one sentence. */
export const saidError = (error: unknown): string => (error instanceof Error ? error.message : String(error))
