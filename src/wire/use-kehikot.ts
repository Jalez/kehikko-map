import { useMemo } from 'react'

import { CONTENT_SPACES, contentStamp, trackerChangedAt, type ContextAgent, type TrackerSignal } from 'kehikot-module-protocol'
import { useHost, useKept, type Host as ProtocolHost } from 'kehikot-module-protocol/client/react'
import type { HostEvents } from 'kehikot-module-protocol/client'

import { ID } from '../../manifest.ts'

/**
 * What the screen needs from the host: the protocol's `useHost` — which has already put the theme on <html> and
 * flattened the context — with the two things the Map follows read out of the context: the space the canvas stands
 * in, and the stamp that moves when the spaces' map may have changed (`CONTENT_SPACES`). A plain object, so a screen
 * renders in a test without a host.
 */
export interface Host extends Partial<Pick<ProtocolHost, 'drawsHeader' | 'headerPressed'>>,
    Pick<ProtocolHost, 'where' | 'project' | 'projectPath' | 'theme' | 'header' | 'request'> {
  /** The space the canvas stands in, by its path of ids; null at Root ("All spaces", or no space open). */
  space: string[] | null
  /** Moves when, and only when, what `spaces.*` answer may have changed. */
  spacesStamp: string
  /**
   * The agent a person on this kehikko talks to and how it spells a skill (`context.agent`, protocol 2.149.0), for the
   * words of the get-started panel only. Null when the host does not say: both spellings are shown.
   */
  agent: ContextAgent | null
  /**
   * When what the host's shared tracker reading holds last changed (`trackerAtOf`): what each node holds is asked again
   * then, and only then.
   */
  trackerAt: string | null
  /** Whether the person showed the legend, kept by the host for this container (`useKept`, `state.set`); hidden at first. */
  legend: boolean
  showLegend(shown: boolean): void
}

export function useKehikot(events: HostEvents = {}): Host {
  const host = useHost(ID, events)
  const path = host.context?.space?.path
  const spaceKey = path ? path.map((step) => step.id).join('/') : ''
  const space = useMemo(() => (spaceKey ? spaceKey.split('/') : null), [spaceKey])
  const spacesStamp = contentStamp(host.context?.content, { sources: [CONTENT_SPACES] })
  const said = host.context?.agent ?? null
  const agentName = said?.name ?? null
  const agentPrefix = said?.skillPrefix
  const agent = useMemo<ContextAgent | null>(() => (agentName ? { name: agentName, ...(agentPrefix ? { skillPrefix: agentPrefix } : {}) } : null), [agentName, agentPrefix])
  const trackerAt = trackerAtOf(host.context?.tracker)
  const [legend, showLegend] = useKept(host, 'legend', false)
  const { where, project, projectPath, theme, header, request } = host
  return useMemo(
    () => ({ where, project, projectPath, theme, header, request, space, spacesStamp, agent, trackerAt, legend, showLegend }),
    [where, project, projectPath, theme, header, request, space, spacesStamp, agent, trackerAt, legend, showLegend],
  )
}

/**
 * When to ask `tracker.get` again for what each node holds: `context.tracker.changedAt` (protocol 2.182.0), which a
 * scheduled read that found everything as it was leaves where it was, else `at` from an older host, which moved it on
 * every read. Before this the Map asked once a minute per node at rest (11 calls a minute on a Map of 11 nodes).
 */
export function trackerAtOf(tracker: Partial<TrackerSignal> | null | undefined): string | null {
  return trackerChangedAt(tracker)
}
