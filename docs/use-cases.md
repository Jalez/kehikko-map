# What Map is for

> **Draft for the person to review.** An agent wrote this list from the README, CLAUDE.md, the door, the page and
> the visual shots; nothing in it has been decided yet. Reword, merge, split or strike a line. Every use case gets an
> end-to-end Gherkin scenario in `behaviour/`, tagged `@UC-MAP-…`; until a use case has one it is in
> `behaviour/uncovered.json`, which only shrinks.

The use cases, in the person's words, and the ones an agent has. An id is for good: reword a line freely, never reuse or
rename its id. "Covered" means a scenario walks the use case, not that every word of the line is tested.

## Seeing the flow

- **UC-MAP-1** I see the sub-spaces of the space I am in as a flow, first to last in their order, the same at every depth, Root included; the ones I finished fold away.
- **UC-MAP-2** Each sub-space says where it stands in a word: needs you, stalled, blocked (and what it waits for), working, paused, ready or done.
- **UC-MAP-3** A line says who waits for whom or which two share work, whether the wait still blocks or is cleared, and whose it is and why.
- **UC-MAP-4** A sub-space shows its summary, the kehikko it works in, how its own sub-spaces stand, and the issues and changes it holds with their state, CI and review.
- **UC-MAP-5** A sub-space shows the run at work in it and a start that waits for room, and I cancel a waiting start.
- **UC-MAP-6** A space that lives elsewhere and is shown here is marked as linked, says where it lives, and takes me there.
- **UC-MAP-7** The whole Map fits the module with no panning or zooming, its nodes smaller as the module is; too small even for that, it is one button with the counts that shows it large.

## Moving around

- **UC-MAP-8** I go into a sub-space's own Map and back up, and Open on the kehikko takes the kehikko there; nothing else moves my view.
- **UC-MAP-9** I read the same Map as an ordered list, each link in words, and show only the sub-spaces not done.
- **UC-MAP-10** I work the Map from the keyboard: Tab and Enter reach every node and line, and a node's menu of tiles moves with the arrow keys.

## Changing it

- **UC-MAP-11** I link two sub-spaces by drawing from one to the other (waits for, or share work), and a link Kehikot refuses says why.
- **UC-MAP-12** I keep or take back an agent's link, remove my own, and let a waiting space start early on the other's unmerged branch.
- **UC-MAP-13** I group a space's sub-spaces in sections: add, rename, move and remove one, and put a sub-space in one.
- **UC-MAP-14** I write a space's summary from its node.
- **UC-MAP-15** I start agent work in a space from its node, and Kehikot's own dialog asks which agent and whether, every time; I stop the work Map started; no agent can press Start.
- **UC-MAP-16** A space with no sub-spaces, or none linked, says the next step and names the skill that plans them.

## Living with Kehikot

- **UC-MAP-17** The Map asks Kehikot little: it reads again only when the spaces changed, going into a sub-space asks for no new tree, and a slow or failed read is one plain line.

## Agents

- **UC-MAP-18** An agent reads the Map with `read_map`: spaces, states and edges with whose each is, narrowed to what needs me, is blocked or is not done.
- **UC-MAP-19** An agent links two spaces with `link_spaces` for its conversation; the link is marked as its own for me to keep or take back, and a refusal is said in words.
- **UC-MAP-20** I am offered `/design-flow`, with which an agent proposes the flow between sub-spaces, asks me where it is unsure, and links them with the Map's tools.

- **UC-MAP-21** I switch to Tree to follow branches from the current space or Root, fold them independently and open a descendant. Not done keeps ancestors needed to reach unfinished spaces.

## Writing a test

- A test is a scenario in `behaviour/*.feature`, tagged with what it covers: `@UC-MAP-…` above `Scenario:` (or
  `Feature:`). Its sentences are bound to step definitions in `behaviour/steps-*.ts`, run against the real module in
  `behaviour/world.ts`. There are no unit or integration tests.
- One happy path through the use case, plus at most one failure: the one that matters to the person.
- Nothing about layout: no sizes, positions, classes or colours. Steps say what the person or the agent can tell. What
  only a picture shows is the visual shots' (`visual/`).
