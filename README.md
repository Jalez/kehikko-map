# Map — a Kehikot module

The sub-spaces of the space you are in, as a flow: where each one stands, who
waits for whom, and a button to get each one running. The same at every depth,
Root included.

- **The flow.** Map lays out the direct sub-spaces of the space the kehikko
  stands in, first to last, left to right when wide and top down when tall. The
  Map is the whole module, edge to edge, and always shows all of it: nobody pans
  or zooms. As the module gets smaller, nodes get smaller (full, then compact,
  then a small tile with its state's icon and its name, never a letter alone),
  never too small to read. Sub-spaces no line joins fill the module as a grid,
  and sections that do not fit side by side wrap into bands. A module too small
  even for that is one button with how many need you, are blocked, working and
  ready, which shows the Map large.
  Lines carry no words: a solid line with an arrow says one waits for another,
  a dashed one says two share work, a dotted one was set between spaces inside.
  A waits-for line is red with an X while the one it waits for is not done, and
  green with a running dash once it is. Hovering a line, or Tab to it, says in a
  tooltip who waits for whom and why; a small icon at its middle marks only what
  asks for you (an agent's link to keep). The legend, behind the "i" button,
  explains the lines drawn and the borders. A node's border says where it stands: yellow with a question sign
  when it needs your answer (it wins over the rest; the sign goes to the space),
  green ready, blue with a moving sweep while work goes on, red with a lock
  while it waits (the lock's tooltip names what for). A node shows its name (two lines at most) and its space's
  summary (one line, smaller and muted; "No summary" in italics when it has none,
  a press that opens its Summary editor; a small pen beside the icon on the
  smallest tiles), both whole in the name's tooltip, the kehikko its space
  works in as a small chip under them (a press opens the space there; "No
  kehikko" when the host sent none, "Unnamed kehikko" for one without a name;
  in the tooltip on the smallest tiles), how its own sub-spaces stand, and one
  footer row with its buttons. Every node is as tall as the next, and its words are never smaller on
  screen than 14 px for a name, 11 px for the rest. Nothing moves with reduced motion. Only spaces are drawn: a
  plan's steps belong to the plan's module and refs to the tracker.
- **Runs at work and waiting.** From the host's `spaces.runs` (protocol
  2.161.0), read on its news of the spaces and never on a timer: the name's
  tooltip says which conversation works in a space and for how long; a space
  whose start waits shows "Queued · 2nd", its tooltip saying the title and why
  it waits (an hourglass beside the icon on the smallest tiles); the node's
  menu has Cancel (`spaces.unqueue`, only on the person's press); each
  section's heading counts what runs and waits in it. A host without
  `spaces.runs` marks nothing.
- **Link by drawing.** Drag from one node to another and pick "waits for" or
  "share work"; or, from the keyboard, a node's menu. A line's own menu keeps
  or takes back an agent's link, removes yours, or lets the waiting space start
  on the other's unmerged branch.
- **A node's menu is tiles.** Press a node's name: square tiles under Run
  (Open, Start, Stop, Go in), Space (Summary, Section) and Links (Waits for,
  Shares, Links), each a word or two with its icon; the tooltip says more, and
  a dimmed tile says why it cannot be pressed now. Links lists the node's own
  lines, each with Early start (a switch), Keep link and Unlink. Arrow keys
  move between tiles, Enter presses, Escape closes.
- **Run from the Map.** Start on a node asks Kehikot to start agent work in that
  space; Kehikot's own dialog asks you which agent, and whether, every time.
  While the work Map started runs, the node offers Stop. Both are icon buttons
  with their name in a tooltip. The kehikko's name on a node takes the kehikko
  there. No agent can press Start.
- **Go in, come back up.** A double click, or "Show its 2 sub-spaces" in a
  node's menu, shows its own Map. Its top left then says where you are, each
  earlier part a button back to it, beside an up button ("Back to …");
  Backspace or Alt+↑ goes up one level too, as does the header's Go menu. Its
  Open on the kehikko takes the kehikko there; nothing else moves your view.
- **Tree.** View › Tree follows every branch below the current space. Fold
  branches independently or open a descendant by name. The layout follows
  the module size, switching to a scrolling outline when space is tight.
- **A list, too.** View › List is the same Map as an ordered list, each link in
  words. Tab and Enter reach every node and line.
- **Kind to a busy Kehikot.** One read at a time, again only when Kehikot says
  the spaces changed; going into a card asks for no new tree. A slow answer
  keeps the Map with "Updating…"; every problem is one plain line.
- **Agents read and link.** An agent on the kehikko reads the Map with
  `read_map` and links two spaces with `link_spaces`; its links are marked as
  its own, for you to keep or take back.

## Skills

- **Putting sub-spaces in order** is Kehikot's own `/kehikko-spaces` skill,
  not the Map's: it makes a space's sub-spaces a roadmap to done with or without
  the Map on the kehikko. When a space has no sub-spaces, or none linked yet,
  the Map names that skill in one line, spelled the way the kehikko's agent
  runs skills.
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
bun install && bun run typecheck
```

Or type `/kehikot-module` in Claude Code: Kehikot's own skill asks what the
module is for, writes a one-page design with you, and builds it from here.
