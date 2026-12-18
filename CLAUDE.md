# Map — notes for agents

A Kehikot module: a program with its own server, page and MCP door that a
Kehikot host frames in a container. The whole guide is
[Building a module](https://github.com/Jalez/kehikko-protocol/blob/main/docs/building-a-module.md);
what follows is how THIS repository is built, and the rules a change here keeps.

## Behaviour is tested end to end

- What the module does is tested by end-to-end scenarios against the real module. There are no unit or
  integration tests: new behaviour comes with its scenario.
- The use cases are `docs/use-cases.md` (`UC-MAP-n`). Each is walked by a hand-written scenario in
  `behaviour/*.feature`, tagged `@UC-MAP-n`, or is on `behaviour/uncovered.json`, which only shrinks. `bun test`
  (`bun run test`) plays them with the protocol's `runFeatures` against the real module (`behaviour/world.ts`: the
  page through `src/wire/spaces.ts` and the Map's own rules, the door through `doors.ts`) and the protocol's
  stand-in Kehikot (`fakeKehikot`, `kehikot-module-protocol/testing`), held to the Map's manifest. Steps say what the person or the agent can tell, never layout.
- What only the real page can tell — the keyboard (Tab, Enter, the arrow keys in a node's menu) and whether the whole
  Map fits its container — is walked in the browser world: a feature tagged `@world:browser` plays in the page built
  as a release builds it, framed and answered by `fakeKehikot`, in headless Chromium (`behaviour/browser.ts`,
  `behaviour/steps-browser.ts`). Never headed. It needs Chromium, so `bun test` skips those scenarios by name, with a
  notice; `.github/workflows/browser.yml` installs Chromium and plays them (`bun run test:browser`, `MAP_BROWSER=1`).
- What only a picture shows (colours, how it looks at each size) is the visual shots' (`visual/`, drawn from the
  made-up map in `visual/data.ts`). There is no `test/` folder.

## Where things are

| | |
|---|---|
| `manifest.ts` | Who the module is. `DECLARED`; the version is package.json's. |
| `doors.ts` | Every door but the page: `/healthz`, `/mcp`, `/api/*`, the skills. Pure `answer()`. |
| `serve.ts`, `build.ts` | How it runs once installed: `bun run build` compiles the page into `dist/` and stamps the commit, and `serve.ts` (`start`) serves it on the same doors. A release ships that as its ready-built bundle. `start` never runs Vite (`bun run check:serving`). |
| `vite.config.ts` | The dev server (`bun run dev`, and `run.sh` in a checkout with no build of its commit). |
| `map-door.ts` | `read_map` and `link_spaces`: the host door's tools, asked of the host with `askHost` (`spaces.*`). |
| `src/map.ts` | THE rules: the three reads as one Map (`mapOf`), the Map of one space (`flowOf`: its own sub-spaces, then those linked to it from their homes elsewhere, `linkedHere`, protocol 2.160.0 — drawn dashed and muted with a link icon that never drops, `LinkedMark` in `src/parts.tsx`; a line is drawn at its home only), the lines drawn (`drawnEdges`), what each says (`edgeSaid`, `edgeTags`, `edgeAbout`, `edgeTold`, `legendOf`), where a waits-for line stands (`edgeFlow`: blocking or cleared) and what it marks (`edgeMark`), what a node waits for and its border (`waitingFor`, `lockedOf`, `nodeTone`: needs you, yellow `--warning`, wins over blocked, working and ready; `TONES` is that order everywhere), a node's badge and buttons (`badgeOf`, `actionsOf`), every word including every error (`failureSaid`, `readFailSaid`, `callSaid`, `nextStepSaid`), and the person's edits as calls (`actSaid`, `connectChoices`). Pure. |
| `src/layout.ts` | Where each node and line goes (`layoutOf`, dagre): a waits-for line ranks the nodes; no room is kept for words (a line has none on the canvas), only for its mark at its middle (`mid`, `MARK`). In a space with sections, one column each (`columnsLayoutOf`): each laid out top down, a line between two columns with its middle in the gap; columns wrap into bands (`perRow`) where they do not fit side by side. Sub-spaces no line joins are a grid (`gridOf`), of whichever number of columns is biggest in the area. Every step shows a node's name: a minimal tile is its state's icon and its name in two lines at most, never an initial (0.1.10's letters told nobody anything). The Map always fits (`fitOf`): the first step (`STEPS`: full, compact, minimal nodes) at which the whole of it fits the module at that step's floor (`zoomFloorOf`: no words on screen below `TEXT_FLOOR`, a full name 14 px, a compact one 12, the rest 11, given the type a node is drawn in, `TEXT`) or more, the way that is bigger, centred below the notes' band; null is the one button. Nobody pans or zooms (`FIXED` in canvas.tsx); never add a zoom control or a `fitView`. Pure. |
| `src/sections.ts`, `src/section-head.tsx` | A space's sections (protocol 2.158.0, the host's, kept with the tree): the columns (`columnsOf`, the protocol's `bySection`), each edit as its `spaces.sections` call (`sectionCall`), and the header both views draw (rename in place, move, add, remove). Columns squeeze with their nodes (`COLUMNS` per step); a header is cut to its column, whole in its tooltip. The list grouped by section is only the person's pick. |
| `src/held.ts` | What a node says of the issues and changes its space holds: number as its tracker writes it, state, CI, review (`heldOf`, `heldSaid`). Pure. |
| `src/tiles.ts`, `src/node-menu.tsx` | A node's menu as tiles (0.1.12). `tiles.ts` holds every rule, pure: the groups (Run, Space, Links: `menuOf`), each tile's one- or two-word title, its tooltip and why it is off; the pick pages (`picksOf`), the links page (`linkRowsOf`, Early start a switch) and where an arrow key goes (`stepIn`, from the tiles' boxes, so a wrapped grid needs nothing more). `node-menu.tsx` draws them inside the node's own dropdown (`NodeMenuContent`). Every tile is a method the protocol already has; never add one that is not. Theme tokens only; the press shrinks with `motion-safe:` only. The Map shows a change from its own answer (`spacesOf` drops what it kept on a changed edit). |
| `src/canvas.tsx`, `src/list-view.tsx`, `src/parts.tsx` | The flow canvas (React Flow; nothing measured from the DOM: nodes carry their size and handles), the ordered list view, and what both draw: a node's badge, what it holds (`HeldChips`), buttons and menu, a line's menu. A full node is fixed in size (`SIZE`): name in two lines at most, the space's summary (protocol 2.159.0) in one, sub-spaces one, held one row, one footer row; whatever is cut is whole in the name's tooltip. Its type sizes come from `TEXT`, never a Tailwind text class, so `fitOf`'s floors hold. Going into a node is the Map's own place (`at` in `SpacesMap`), never the container's view: the back bar (`BackBar`, `pathOf`, `upKey` in app.tsx: up button, path, Backspace / Alt+↑) and the header's "Back up to" both move it through `go`, and the View switch (Flow / List) is untouched by either. Every node control (lock, Start, Stop, the kehikko chip, the up button) takes `CONTROL` and `CONTROL_ICON` (parts.tsx) and nothing of its own look: muted, no fill, no border. Nothing frames the page: no box with a border, padding or background around the flow or the list (`visual/shoot.mjs` fails on one). |
| `src/wire/spaces.ts` | The page's `spaces.*`, `tracker.get` (a node's space), `view.goto` and `services.call` (Start / Stop) calls; the tree and links are asked again only on spaces news, what a node holds only when the tracker reading changed (`context.tracker.changedAt`, else `at` from an older host: `trackerAtOf`). |
| `skills-offered.ts` | Which skills the Map offers, and `HOST_ROADMAP_SKILL`: the host's `kehikko-spaces` skill its next-step line names (ordering sub-spaces is the host's job; the Map is a view and never ships its own copy). |
| `skills.ts`, `plugin/skills/<name>/SKILL.md` | The Claude Code skills offered, served with the real origin filled in. |
| `src/header.ts` | What goes in the container's header: a pure function of state. |
| `src/app.tsx` | The page. `Screen` renders from a plain `Host`, so the visual shots need no host. |
| `dev/stub-host.ts` | `bun run stub`: frames the module the way Kehikot does, for looking at it. |

## The rules

- **Map keeps nothing.** The spaces, their links and states are the host's
  (`spaces.json`, `space-links.json` and their one writers). The page and the
  door read and edit them through `spaces.*` (protocol 2.132.0) only, never
  the files. Should Map ever keep data, it goes under `<project>/.kehikot/map/`
  with the protocol's `moduleDir`/`moduleFile`; Kehikot's `check:storage`
  fails on anything else.
- **Whose an edit is.** A `spaces.link`, a Start or a Stop from the page is the
  person's and is asked only from their press (Start and Stop go through
  Kehikot's own dialog every time; no header item starts anything, and no
  `agents: true` on one). A `spaces.link` from the door is
  an agent's: a server call carrying the conversation's place token, never
  `keep` or `take-back`. The host enforces `linkRefusal`, provenance and pace;
  never re-implement or bypass them here.
- **The door's words are the host's.** `read_map` and `link_spaces` keep the
  names, arguments and sentences the host's door gave them, so an agent sees no
  difference; change them only together with the host's.
- **Ask the host little.** One read at a time, again only on `CONTENT_SPACES`
  (news during a read asks for one more after it); `spaces.tree` and
  `spaces.links` are kept per news stamp, so going into a card asks only for
  states. Never a timer.
- **Never move the view.** The Map follows the canvas's space and re-reads on
  `CONTENT_SPACES`; nothing scrolls, re-centres or moves focus unasked. Going
  into a node moves the Map only; Open on the kehikko (`view.goto`) is its own press.
- **The header is the host's to draw.** Declare items (`src/header.ts`), handle
  presses in one handler, own all the state, and declare the whole list again on
  every change. It is one row at 380, 280 and 200 pixels: short labels (`LABEL_FIT`).
- **A module's strings are text.** Labels, notes and reasons are drawn as text,
  never as markup or links.
- **Agents never press what is a person's.** `agents: true` goes only on a
  harmless switch, toggle or jump; never on a run that writes, sends or
  deletes, never on a `confirm` run.
- **Ask only for what is called.** Each method needs its capability in
  `declares.uses`; nothing else goes there.
- **Kehikot says when it and the module do not fit.** Write no code for this.
  From protocol 2.22.0 Kehikot compares the manifest (`declares.uses`, the
  declarations, the protocol range) with its own protocol, and draws "<Module>
  needs a newer Kehikot" or "<Module> needs an update" in the container, with
  the button that fixes it. Keep `declares.uses` true, and the notice will be
  too. A call the host is too old for comes back `host-too-old`; you may show
  `FIT_SAYS.tooOld(since)` beside the control, after
  `hostTooOld(error)` (`kehikot-module-protocol/client`).
- **Plain language.** Every sentence a person reads says what happened and
  what to do, in their words: no ids, codes or stack traces.

## Working on it

```
bun run typecheck               # before every commit
bun test                        # the scenarios in behaviour/ (the browser's skipped)
bun run test:browser            # and the browser's, in headless Chromium (needs `playwright install chromium-headless-shell`)
bun run check:door              # what the MCP door says about its tools
bun run check:parts             # how the module follows the parts of an epic
bun run stub                    # look at it, framed, without Kehikot
```

New behaviour comes with its end-to-end scenario. Starting `./run.sh` or `bun run dev` from a checkout
registers that checkout with Kehikot on this computer when nothing else is
registered under the id; `bun run stub` never does.

## Merge requests

- **One coherent change per branch and pull request**, cut from the latest
  `main` and named `feat/...`, `fix/...`, `docs/...` and so on. Unrelated work
  goes on its own branch.
- **The agent opens the pull request itself** once the change is committed,
  pushed and `bun run typecheck` passes. **It never merges**: that
  stays the person's.
- **The description has a fixed shape:**

  ```markdown
  ## TL;DR
  <2-4 sentences: what changes for the person or the reviewer, and why>

  ## Test plan
  - [ ] <a checkable item a human can run through>

  <details><summary>Implementation details</summary>

  ...what moved where, how it was verified...

  </details>

  ## Release note
  Kind: none
  ```

  `## Release note` is what the release gates read: `Kind: breaking | feature |
  fix | none`. A change a person can see or use is never `none`; it comes with
  the version bump and `notes/<version>.md` (see Releasing).
- **A decision worth outliving the PR** goes in `docs/adr/NNNN-short-title.md`
  (copy `docs/adr/0000-template.md`). An accepted ADR is not re-argued: a new
  one supersedes it and the old one says so.

## Releasing

Kehikot installs and updates this module from its GitHub releases, not from `main`.
Nobody tags by hand: merging the version bump is the release.

1. Bump `version` in `package.json` (semver). It is the only place the version
   is written: the manifest reads it.
2. Write `notes/<version>.md`: what a person notices (see `notes/README.md`).
3. Open a PR with both; merge it.
4. On that push to `main`, `.github/workflows/release.yml` (the shared
   `module-release.yml` in Jalez/kehikko-desktop) sees that `package.json`'s
   version is newer than the latest `v*` tag and that the notes exist, creates
   the annotated tag `v<version>` on the merge commit, checks the notes,
   typechecks and tests, then publishes the release "Map <version>" in the
   same run. A push that keeps the version releases nothing; a newer version
   without notes fails the run. If a check fails nothing is published: fix it
   in a PR with a newer version.
