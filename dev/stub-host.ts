#!/usr/bin/env bun
/**
 * A host that is not a host, for looking at this module the way it is used,
 * before you install it in Kehikot:
 *
 *   bun run stub                       # then open the address it prints
 *   STUB_PROJECT=/path/to/a/project bun run stub
 *
 * It starts this module (`vite`, with `KEHIKOT_ORIGINS` naming the stub, so the
 * page lets the stub frame it and the MCP door asks the stub which folders are
 * projects, and with a throwaway registry, so Kehikot never hears of this copy) and serves one page that frames it the way Kehikot does: the
 * greeting with a project, the header drawn from what the module declares (press
 * a switch and see it come back), a small tree of spaces it answers `spaces.*`
 * from (links edited in memory, a change announced as CONTENT_SPACES), and every
 * message logged. Stand in a space with the buttons.
 *
 * Nothing here is shipped, and nothing in `src/` knows it exists. It is no
 * substitute for the real host: install the module there too (README, "Try it").
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MESSAGE, PROTOCOL } from 'kehikot-module-protocol'
import { originFor } from 'kehikot-module-protocol/serve'

import { PREFERRED_PORT } from '../manifest.ts'

/* Inside this module's ten-port slot, so it never lands on a neighbour. */
const PORT = Number(process.env.STUB_PORT ?? PREFERRED_PORT + 9)
const STUB = originFor(PORT)
const MODULE = originFor(PREFERRED_PORT)
const PROJECT = process.env.STUB_PROJECT ?? process.cwd()

const page = `<!doctype html>
<html><head><meta charset="utf-8"><title>stub host</title>
<style>
  body { font: 13px system-ui; margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) 320px; height: 100vh }
  header { grid-column: 1 / -1; padding: 6px 10px; border-bottom: 1px solid #ccc; display: flex; gap: 8px; flex-wrap: wrap; align-items: center }
  iframe { width: 100%; height: 100%; border: 0 }
  aside { border-left: 1px solid #ccc; overflow: auto; padding: 6px; font: 11px ui-monospace, monospace; white-space: pre-wrap }
  #menus button.on { font-weight: bold }
</style></head>
<body>
  <header>
    <strong>stub host</strong>
    <span id="where"></span>
    <span>space:</span><span id="parts"></span>
    <span>header:</span><span id="menus">(nothing declared)</span>
  </header>
  <iframe id="frame" sandbox="allow-scripts allow-forms allow-same-origin" src="${MODULE}/app"></iframe>
  <aside id="log"></aside>
<script>
(function () {
  var frame = document.getElementById('frame');
  var log = document.getElementById('log');
  var tree = [
    { id: 'design', name: 'Design', children: [{ id: 'wire', name: 'Wireframes', children: [] }, { id: 'copy', name: 'Copy', children: [] }] },
    { id: 'build', name: 'Build', children: [{ id: 'api', name: 'API', children: [] }, { id: 'ui', name: 'UI', children: [] }] },
    { id: 'ship', name: 'Ship', children: [] }
  ];
  var links = [
    { from: ['design'], to: ['build'], kind: 'blocks', by: null, stacked: false },
    { from: ['build'], to: ['ship'], kind: 'blocks', by: { module: 'kehikot.claude', name: 'Claude' }, why: 'Ship needs the build', stacked: true },
    { from: ['design', 'copy'], to: ['build', 'ui'], kind: 'shares', by: null, stacked: false }
  ];
  var marks = { '': 'on', design: 'on', build: 'on' };
  var space = null;
  var changed = new Date().toISOString();
  var kept = null;
  var presses = 0;
  function say(line) { log.textContent = line + '\n' + log.textContent; }
  function keyOf(l) { return l.from.join('/') + (l.kind === 'blocks' ? '>' : '~') + l.to.join('/') + ':' + l.kind; }
  function context() {
    return { epic: space ? space[0] : null, project: ${JSON.stringify(PROJECT.split('/').pop())}, projectPath: ${JSON.stringify(PROJECT)},
      theme: 'light', parts: [], selection: [], content: [{ source: 'spaces', epic: null, at: changed }],
      space: space ? { id: space[space.length - 1], path: space.map(function (id) { return { id: id, name: id }; }), picked: [] } : null };
  }
  function tell() { send(Object.assign({ type: '${MESSAGE.CONTEXT}', protocol: ${PROTOCOL} }, context())); }
  function touched() { changed = new Date().toISOString(); tell(); }
  document.getElementById('where').textContent = ${JSON.stringify(PROJECT)};
  function drawParts() {
    var box = document.getElementById('parts');
    box.textContent = '';
    [null, ['design'], ['build']].forEach(function (at) {
      var b = document.createElement('button');
      b.textContent = (String(space) === String(at) ? '✓ ' : '') + (at ? at.join('/') : 'Root');
      b.onclick = function () { space = at; drawParts(); tell(); };
      box.appendChild(b);
    });
  }
  drawParts();
  function spacesAnswer(method, params) {
    if (method === 'spaces.tree') return { tree: tree, finished: [] };
    if (method === 'spaces.links') return { edges: links.map(function (l) { return Object.assign({ key: keyOf(l), source: 'link', at: null, session: null, why: null, plan: null }, l); }), off: null };
    if (method === 'spaces.states') {
      var rows = [];
      (function walk(nodes, above) { nodes.forEach(function (n) { var p = above.concat([n.id]); rows.push({ space: p, state: p[0] === 'design' ? 'done' : 'idle', why: '', watched: 0, parent: n.children.length ? (marks[p.join('/')] || 'on') : null, finished: false }); walk(n.children, p); }); })(tree, []);
      return { states: rows, root: { parent: marks[''] } };
    }
    if (method === 'spaces.link') {
      var key = keyOf(params), at = links.findIndex(function (l) { return keyOf(l) === key; });
      if (params.act === 'add') { if (at >= 0) return { outcome: 'unchanged', why: 'Already linked so; nothing changed.', key: key }; links.push({ from: params.from, to: params.to, kind: params.kind, by: null, stacked: !!params.stacked }); }
      else if (at < 0) return { outcome: 'unchanged', why: 'There is no such link.', key: null };
      else if (params.act === 'remove' || params.act === 'take-back') links.splice(at, 1);
      else if (params.act === 'keep') links[at].by = null;
      else links[at].stacked = params.act === 'stack';
      touched();
      return { outcome: 'changed', why: '', key: key };
    }
    if (method === 'spaces.describe') {
      var words = String(params.summary || '').split(/\\s+/).filter(Boolean);
      if (!words.length || words.length > 10) return { outcome: 'declined', why: 'A space’s summary is what the space provides, in at most 10 words.', summary: null };
      (function find(nodes, path) { var n = nodes.find(function (one) { return one.id === path[0]; }); if (n && path.length > 1) find(n.children, path.slice(1)); else if (n) n.summary = words.join(' '); })(tree, params.space);
      touched();
      return { outcome: 'changed', why: '', summary: words.join(' ') };
    }
    if (method === 'spaces.parent') { marks[params.space.join('/')] = params.runs ? 'on' : 'off'; touched(); return { outcome: 'changed', why: '', mark: params.runs ? 'on' : 'off' }; }
    if (method === 'view.goto') { space = params.space; drawParts(); tell(); return { outcome: 'moved', epic: params.epic, why: '' }; }
    return undefined;
  }
  function send(message) { frame.contentWindow.postMessage(message, '${MODULE}'); }
  /* The header, drawn from the module's declaration as plain text and buttons: a module's strings are text. */
  function drawMenus(items) {
    var box = document.getElementById('menus');
    box.textContent = '';
    items.forEach(function (item) {
      (item.options || [{ id: null, label: item.label }]).forEach(function (option) {
        var b = document.createElement('button');
        b.textContent = item.label + (option.id ? ': ' + option.label : '');
        if (item.kind === 'switch' && item.value === option.id) b.className = 'on';
        b.onclick = function () {
          var value = item.kind === 'toggle' ? !item.checked : option.id;
          send({ type: '${MESSAGE.PRESS}', protocol: ${PROTOCOL}, id: 'press-' + (++presses), item: item.id, value: value === null ? undefined : value });
        };
        box.appendChild(b);
      });
    });
  }
  frame.addEventListener('load', function () {
    send({ type: '${MESSAGE.HELLO}', protocol: ${PROTOCOL}, session: 'stub', context: context(), state: kept,
      answers: ['state.set', 'spaces.tree', 'spaces.links', 'spaces.states', 'spaces.link', 'spaces.parent', 'view.goto'], header: true });
  });
  addEventListener('message', function (event) {
    if (event.source !== frame.contentWindow) return;
    var d = event.data;
    if (!d || typeof d.type !== 'string') return;
    say(JSON.stringify(d));
    if (d.type === '${MESSAGE.HEADER}') return drawMenus(d.items || []);
    if (d.type !== '${MESSAGE.REQUEST}') return;
    var answer = function (data) { send({ type: '${MESSAGE.RESPONSE}', id: d.id, ok: true, data: data }); };
    if (d.method === 'state.set') { kept = d.params.state; return answer(null); }
    var spaced = spacesAnswer(d.method, d.params || {});
    if (spaced !== undefined) return answer(spaced);
    send({ type: '${MESSAGE.RESPONSE}', id: d.id, ok: false, reason: 'unknown-method', error: 'the stub host answers state.set, spaces.* and view.goto' });
  });
})();
</script></body></html>`

const json = (body: unknown) => Response.json(body)

Bun.serve({
  port: PORT,
  hostname: '127.0.0.1',
  fetch(request) {
    const url = new URL(request.url)
    /* What a module's door asks a host: is this folder a project (2.3.0)? Here, the one project. */
    if (url.pathname === '/host/is-project') {
      const path = url.searchParams.get('path')
      return json(path === PROJECT ? { ok: true, project: true, path } : { ok: true, project: false, why: `${path} is not the stub's project.` })
    }
    /* No conversation has a recorded place here. */
    if (url.pathname === '/host/place') return json({ ok: true, place: null })
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  },
})

const module = Bun.spawn(['bunx', 'vite'], {
  cwd: `${import.meta.dirname}/..`,
  /* A registry of its own: a module's dev server registers itself, and this one must not land in Kehikot's. */
  env: { ...process.env, KEHIKOT_ORIGINS: STUB, PORT: String(PREFERRED_PORT), KEHIKOT_MODULES_DIR: mkdtempSync(join(tmpdir(), 'kehikot-stub-registry-')) },
  stdout: 'inherit',
  stderr: 'inherit',
})
const stop = () => {
  module.kill()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

console.log(`stub host: ${STUB}  (framing ${MODULE}/app, project ${PROJECT})`)
