/**
 * The agent skills this module offers (protocol 2.5.0, `declares.skills`): name, a line about each for the person
 * choosing, and whether it fills this module's blank (`starts`, protocol 2.149.0). Pure, so the page reads the same
 * list for its get-started panel (`GetStarted`) that the server declares with each skill's version (`skills.ts`).
 * Each skill's text is `plugin/skills/<name>/SKILL.md`.
 *
 * - `order-sub-spaces` puts a space's sub-spaces in one line to done and links them in one pass: what the page offers
 *   when a space's sub-spaces have no links yet.
 * - `design-flow` designs the flow with the person, asking where unsure: blocks, shares and stacked links.
 */
export const OFFERED = [
  {
    name: 'order-sub-spaces',
    summary: 'Puts the sub-spaces of a space in order, one after another to done, and links them for you. Says why each step comes where it does; you can take back any link.',
    starts: true,
  },
  {
    name: 'design-flow',
    summary: 'Type /design-flow: an agent reads the sub-spaces of a space and their plans, proposes the flow between them (what blocks what, what shares), asks you where it is unsure, and links them in the Map.',
  },
] as const satisfies readonly { name: string; summary: string; starts?: true }[]

/** The list as the page's get-started panel reads it: a manifest's `declares.skills`, without versions (the server's to say). */
export const PAGE_SKILLS = { declares: { skills: OFFERED.map((one) => ({ ...one, version: 'page' })) } }
