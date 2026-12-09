# Map — a Kehikot module

The sub-spaces of the space you are in, as a roadmap: a numbered path, first to
last, where each one stands, and a button to get each one running. The same at
every depth, Root included.

- **The path.** Map shows the direct sub-spaces of the space the kehikko stands
  in, numbered in their order, with an arrow where one waits for the one above
  it — the order IS the "waits for" links. Each card says its name and its
  status in words ("Done", "Working", "Needs you", "Waiting for Build", "Not
  started"), what is going on only when something is, and how its own
  sub-spaces stand. Sub-spaces no link orders yet are listed under it. Only
  spaces are drawn: a plan's steps belong to the plan's module and refs to the
  tracker.
- **Run from the Map.** Start on a card asks Kehikot to start agent work in that
  space; Kehikot's own dialog asks you which agent, and whether, every time.
  While the work Map started runs, the card offers Stop. Open takes the kehikko
  there. No agent can press Start.
- **Go in, come back up.** "2 sub-spaces" on a card shows its own Map; the
  header's Go menu goes back up and its Open on the kehikko takes the kehikko
  there; nothing else moves your view.
- **Edit links.** Folded under one button, which says how many links an agent
  added for you to review: each link in words, Remove yours, Keep or Take back
  an agent's, let a step start before the merge, and add one with three
  pickers ("Ship" "waits for" "Build").
- **Kind to a busy Kehikot.** One read at a time, again only when Kehikot says
  the spaces changed; going into a card asks for no new tree. A slow answer
  keeps the Map with "Updating…"; every problem is one plain line.
- **Agents read and link.** An agent on the kehikko reads the Map with
  `read_map` and links two spaces with `link_spaces`; its links are marked as
  its own, for you to keep or take back.

## Skills

- **Putting sub-spaces in order** is Kehikot's own `/kehikko-spaces` skill,
  not the Map's: it makes a space's sub-spaces a roadmap to done with or without
  the Map on the kehikko. When a space's sub-spaces have no links yet, the Map
  shows that skill above them, spelled the way the kehikko's agent runs skills.
- **`/design-flow`**: an agent reads the sub-spaces of a space (this
  conversation's, or one you name), proposes the flow between them, asks you
  where it is unsure, and links them. Offered in Kehikot's Settings › Skills
  like any module's, and works from every agent module.

## Data

Map keeps nothing. The spaces, the links between them and what each one is
doing are the host's (`spaces.json`, `space-links.json`), read and edited
through the protocol's spaces' map; the host keeps the rules.

## Try it

1. `bun install`, then `bun run stub`: the module, framed the way Kehikot frames
   it, with a small tree of spaces to stand in and link.
2. Push the repository to GitHub, then in Kehikot: the modules list › **Install
   from repository…** › `owner/repo`. Kehikot reads it with your own `gh`,
   installs its newest release (or `main`, before the first), and starts it.

## Development

```
bun test               # the path rule, the words, the link calls, the door against a fake host, the skill, the page
bun run typecheck
bun run stub           # look at it, framed, without Kehikot
```

If the module needs a newer Kehikot than someone has, or is too old for theirs,
Kehikot says so in the module's container, with the button that updates the right
one. It works this out from the manifest, so there is nothing to write for it
([Whether a module and a host fit](https://github.com/Jalez/kehikko-protocol/blob/main/docs/fit.md)).

How it is built and released, and the rules a change keeps: [CLAUDE.md](CLAUDE.md).
The whole guide: [Building a module](https://github.com/Jalez/kehikko-protocol/blob/main/docs/building-a-module.md).

## Starting a module from this template

This repository is a GitHub template. Make yours with
`gh repo create <owner>/kehikko-<name> --template Jalez/kehikko-module-template --private --clone`
(or `--public`), then, inside it:

```
bun install
bun run rename <name>      # the id, the name, the data folder, the skill and a free port
bun install && bun test
```

Or type `/kehikot-module` in Claude Code: Kehikot's own skill asks what the
module is for, writes a one-page design with you, and builds it from here.
