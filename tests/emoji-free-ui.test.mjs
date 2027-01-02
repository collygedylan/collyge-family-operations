import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromeLabel, icon, reactionIcon, workspaceIcon } from '../src/ui/icons.js';
import { connectionStatus } from '../src/ui/login-modal.js';
import { reactionFor } from '../src/core/family-board.js';
import { reactions } from '../src/services/social-media.js';

const pictograph = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u20E3]/u;
const source = /\.(?:[mc]?[jt]sx?|html?|css|svg)$/i;

function violations(file, content) {
  const hits = [];
  for (const [index, line] of content.split(/\r?\n/).entries()) {
    if (pictograph.test(line)) hits.push(file + ':' + (index + 1));
  }
  return hits;
}

test('UI sources contain no literal pictographs, emoji variants, flags or keycaps', () => {
  const hits = [];
  for (const dir of ['ui', 'views']) {
    const root = join(import.meta.dirname, '..', 'src', dir);
    const files = readdirSync(root, { recursive: true }).filter(name => source.test(name));
    assert.ok(files.length, 'Missing ' + dir + ' sources');
    for (const name of files) {
      hits.push(...violations(dir + '/' + name, readFileSync(join(root, name), 'utf8')));
    }
  }
  assert.deepEqual(hits, [], 'Replace UI pictographs with vector icons at ' + hits.join(', '));
});

test('the gate detects both planes and presentation sequences while allowing text and SVG', () => {
  const cases = [[0x1f525], [0x260e], [0x1f1fa, 0x1f1f8], [0x31, 0xfe0f, 0x20e3]];
  for (const sequence of cases) {
    const fixture = '<button>\n' + String.fromCodePoint(...sequence) + '</button>';
    assert.deepEqual(violations('example', fixture), ['example:2']);
  }
  assert.deepEqual(violations('safe', '<button>' + icon('check') + ' Save 12.5%</button>'), []);
});

function vector(markup, size) {
  assert.match(markup, /stroke="currentColor" stroke-width="1\.75"/);
  assert.match(markup, /stroke-linecap="round" stroke-linejoin="round"/);
  assert.match(markup, /aria-hidden="true"/);
  assert.ok(markup.includes('width="' + size + '" height="' + size + '"'));
  assert.doesNotMatch(markup, pictograph);
  return markup.match(/<path d="([^"]+)"/)[1];
}

test('launcher routes have unique 20px outlines and action icons are 16px', () => {
  const ids = [
    'drive-mode', 'av', 'que', 'storefront', 'map-zones', 'agronomy', 'schedule', 'smart-field', 'profit-mulch',
    'farm-photos', 'farm-brain', 'comms', 'personal-finance', 'household-banking', 'private-finance', 'finance',
    'boston-tracker', 'table-management', 'inventory', 'stockroom', 'woodshop', 'labor', 'ops-equipment',
    'materials-bom', 'holiday-decor', 'kitchen', 'hub', 'wall', 'flash', 'stockroom?tab=TOOLS',
    'stockroom?tab=SUPPLIES', 'stockroom?tab=HOLIDAY_DECOR', 'map-zones/27.PH-POOL'
  ];
  const paths = ids.map(id => vector(workspaceIcon(id), 20));
  assert.equal(new Set(paths).size, ids.length);
  const actions = ['brain', 'comms', 'bell', 'vault', 'bolt', 'printer', 'flame', 'backspace'];
  for (const name of actions) vector(icon(name), 16);
  assert.throws(() => icon('unknown'));
});

test('every stored reaction maps to a distinct vector without changing the saved value', () => {
  const keys = Object.keys(reactions);
  const paths = keys.map(key => vector(reactionIcon(key), 16));
  assert.equal(new Set(paths).size, keys.length);
  const vote = reactionFor('post', 'member', reactions.love, []);
  assert.equal(vote.reaction, reactions.love);
  assert.equal(reactionFor('post', 'member', reactions.love, [vote]).reaction, '');
  assert.equal(chromeLabel(reactions.love + ' Dashboard'), 'Dashboard');
});

test('the header requires a joined operations channel and no queued mutations', () => {
  const channel = { topic: 'realtime:cfo-ops-sync', state: 'joined' };
  const scope = { provider: 'Supabase', pending: 0, client: { getChannels: () => [channel] } };
  const current = { online: true };
  const status = () => connectionStatus(scope, current, true);
  assert.equal(status().heading, 'Supabase Live');
  assert.equal(connectionStatus(null, current, true).heading, 'Offline Cache');
  assert.equal(connectionStatus(scope, current, false).heading, 'Offline Cache');
  scope.pending = 3;
  assert.equal(status().heading, 'Offline Cache');
  assert.match(status().description, /3 queued/);
  scope.pending = 0;
  channel.state = 'joining';
  assert.equal(status().live, false);
  channel.state = 'joined';
  channel.topic = 'realtime:other';
  assert.equal(status().live, false);
  channel.topic = 'realtime:cfo-ops-sync';
  scope.failure = 'Interrupted';
  assert.equal(status().live, false);
});
