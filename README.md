# Map — a Kehikot module

The sub-spaces of the space you are in, drawn as a flow: what has to be done
before what, what shares, and where each one stands. The same at every depth,
Root included.

- **The space you stand in.** Map shows the direct sub-spaces of the space the
  kehikko stands in, left to right by what blocks what, and follows you when
  you move. Each one says its name, its state (needs you, working, blocked,
  ready, idle, done), the kehikko it uses (its own, or the one of the space
  above it) and how many sub-spaces it has. Only spaces are drawn:
  a plan's steps belong to the plan's module and refs to the tracker.
- **Go in, come back up.** The arrow on a sub-space, a double-click or Enter
  shows its own Map; the header's Go menu goes back up and its Open on the
  kehikko takes the kehikko there; nothing else moves your view.
- **Links.** Blocks (the later waits for the earlier) and shares are drawn as
  their own lines; a link between spaces deeper down is drawn dotted between
  the two sub-spaces it runs between, "from below". Add a link, remove yours,
  keep or take back an agent's, and say whether the next may start on an
  unmerged branch — each on your press.
- **Who runs the sub-spaces.** The switch on a parent space says whether its
  conversation runs its sub-spaces or they work with you directly.
- **Narrow containers.** In a narrow container the sub-spaces are a list in the
  order the flow runs.
- **Agents read and link.** An agent on the kehikko reads the Map with
  `read_map` and links two spaces with `link_spaces`; its links are marked as
  its own, for you to keep or take back.

## Skills

- **`/order-sub-spaces`**: an agent reads the sub-spaces of a space (this
  conversation's, or one you name), their plan and their tracker items, puts
  them in one line to done — what is needed first, then what is riskiest, then
  what is worth most — and links them in one pass. It tells you the order with
  a reason per step; each link is marked as the agent's, with Take back. When a
  space's sub-spaces have no links yet, the Map shows this skill above them.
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
bun test               # the layout rule, the words, the link calls, the door against a fake host, the skill, the page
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
