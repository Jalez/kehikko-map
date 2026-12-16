import { MANIFEST_KIND, PROTOCOL, manifestSchema, type Manifest } from 'kehikot-module-protocol'

import pkg from './package.json'

/*
 * Who this module is. The id never changes: a host files the module, its
 * skills and its door under it.
 */
export const ID = 'kehikot.map'
/** The module's version: package.json's, the one place it is written. A release is tagged with it. */
export const VERSION: string = pkg.version

/**
 * Where this module would like to answer while you run it yourself. Read by
 * `vite.config.ts` and `register.ts`. Modules on a machine sit ten apart, so a
 * drift up from one never lands on a neighbour's number; a host that installs
 * the module hands it a port of its own (`$PORT`).
 */
export const PREFERRED_PORT = 8170

/**
 * What this module says about itself, parsed when imported: a manifest no host
 * would accept fails here, in a test, rather than on somebody's canvas.
 *
 * What is served (`MANIFEST` in doors.ts) is this with `declares.skills` added,
 * because a skill's version follows the origin the process really serves on.
 */
export const DECLARED: Manifest = manifestSchema.parse({
  kind: MANIFEST_KIND,
  protocol: PROTOCOL,
  id: ID,
  name: 'Map',
  icon: 'lucide:map',
  version: VERSION,
  /* Map keeps nothing under `.kehikot/`: the spaces, their links and states are the host's, read through `spaces.*`. */
  dataVersion: 1,
  summary: 'The sub-spaces of the space you are in, as a flow: what blocks what, what shares, and where each one stands.',
  /* Where a host files this module in its list, most fitting first. The words are `TAGS` in the protocol. */
  tags: ['planning', 'agents'],
  /* Composed into every agent's prompt on the canvas: what this module's presence obliges an agent to do. */
  guidance:
    'This canvas has Map on it: the sub-spaces of a space as a flow, with the links between them (blocks, shares). '
    + 'Read it with `read_map` before you start work that depends on another space, and link two spaces with `link_spaces` '
    + '(say why in one line); the person sees your link marked as yours and keeps it or takes it back. Never remove a link the person made.',
  entry: '/app',
  modes: [{ id: 'map', label: 'Map', scope: 'project', scopeSays: 'the sub-spaces of the space the kehikko stands in' }],
  mcp: {
    url: '/mcp',
    transport: 'http',
    about: 'The Spaces Map of a project: read_map reads spaces, states and links; link_spaces links two spaces for this conversation, for the person to keep or take back.',
  },
  extensions: { emits: [], consumes: [] },
  /* A space's sub-spaces are spaces, not parts to narrow: the Map shows the space the canvas stands in, whole. */
  partless: 'The Map shows every sub-space of the space you stand in, as a flow; picking parts does not narrow it.',
  /*
   * content: it re-reads when the host says the spaces changed (`CONTENT_SPACES`). tracker: it re-asks `tracker.get`
   * for the issues and changes each node holds when what the host's reading holds changed (`context.tracker.changedAt`,
   * protocol 2.182.0; `at` from an older host).
   */
  reacts: ['content', 'tracker'],
  declares: {
    protocol: `>=${PROTOCOL} <${PROTOCOL + 1}`,
    /*
     * Only what is called:
     * - spaces:read — `spaces.tree`, `spaces.links`, `spaces.states`, from the page and from the MCP door; and
     *   `spaces.runs` (2.161.0), from the page: the runs at work and waiting, marked on the nodes.
     * - spaces:links — `spaces.link` (the person's press in the page; an agent's from the door, with its place
     *   token); and `spaces.unqueue` (2.161.0): a node's Cancel, only ever on the person's press in the page.
     * - view:navigate — `view.goto` with a space: a card's Open, on the person's press.
     * - services:call — `services.call` → `agent.tasks.start` / `agent.tasks.stop` in a space: a card's Start and
     *   Stop, on the person's press; Kehikot's own dialog asks them which agent, and whether, every time.
     * - trackers:read — `tracker.get` with a node's `space`: the issues and changes it holds, their state, CI and
     *   review, drawn on the node.
     * - parts:set — `spaces.sections` (2.158.0): the person's edit of a space's sections, the Map's columns, and
     *   dragging a sub-space into one. Sections have no owner; the host keeps them with the tree.
     * - state:keep — `state.set` through the protocol's `useKept`: whether the person showed the legend, kept by the
     *   host for this container. Nothing goes to browser storage.
     * - view:expand — `view.expand`: in a module too small for the Map, its one button asks the host to show this
     *   container large, where the Map fits; only on the person's press.
     */
    uses: ['spaces:read', 'spaces:links', 'view:navigate', 'services:call', 'trackers:read', 'parts:set', 'state:keep', 'view:expand'],
    /* Framed on its real origin, so its page and scripts are same-origin and need no permissive CORS header. */
    storage: true,
    prompt: false,
  },
  health: '/healthz',
})
