/**
 * The agent skills this module offers (protocol 2.5.0, `declares.skills`): name and a line about each for the person
 * choosing. Each skill's text is `plugin/skills/<name>/SKILL.md`; the server declares them with their versions
 * (`skills.ts`).
 *
 * - `design-flow` designs the flow with the person, asking where unsure: blocks, shares and stacked links.
 */
export const OFFERED = [
  {
    name: 'design-flow',
    summary: 'Type /design-flow: an agent reads the sub-spaces of a space and their plans, proposes the flow between them (what blocks what, what shares), asks you where it is unsure, and links them in the Map.',
  },
] as const satisfies readonly { name: string; summary: string }[]

/**
 * What the page's get-started panel (`GetStarted`) lists when a space's sub-spaces have no links yet: Kehikot's own
 * `kehikko-spaces` skill, which makes them a roadmap to done with the host's tools alone. The Map is only a view of
 * that flow, so ordering sub-spaces is the host's skill, installed for every agent module by Kehikot itself, not one
 * the Map serves. It is in the shape `GetStarted` reads (a manifest's `declares.skills`, `starts` marking the row) and
 * is never declared in the Map's manifest, which offers only the skills above.
 */
export const HOST_ROADMAP_SKILL = 'kehikko-spaces'

export const PAGE_SKILLS = {
  declares: {
    skills: [
      {
        name: HOST_ROADMAP_SKILL,
        summary: 'Plans the sub-spaces of a space, or puts the ones it has in order, one after another to done, and links them. It asks you before it changes anything.',
        version: 'host',
        starts: true as const,
      },
    ],
  },
}
