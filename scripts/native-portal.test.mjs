import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function mockAndroid(t, calls) {
  globalThis.window = globalThis;
  globalThis.androidBridge = {};
  globalThis.Capacitor = {
    PluginHeaders: [{ name: 'Browser', methods: [{ name: 'open', rtype: 'promise' }] }],
    nativePromise: async (...args) => calls.push(args)
  };
  t.after(() => {
    delete globalThis.Capacitor;
    delete globalThis.androidBridge;
    delete globalThis.window;
    delete globalThis.open;
  });
}

test('packaged Hub, Docs and reorder controls reach Browser only after URL validation', async t => {
  const calls = [];
  mockAndroid(t, calls);
  const hub = await import('../dist/src/services/hub-portals.js');
  const docs = 'https://docs.google.com/document/d/example/edit';
  const urls = Object.values(hub.portals).map(({ url }) => new URL(url).href);
  for (const key of Object.keys(hub.portals)) await hub.openService(key);
  await hub.openAppPortal(docs, 'Document');
  urls.push(docs);
  for (const store of hub.stores) {
    const item = { name: 'Warehouse item', upc: '01234567' };
    await hub.reorderItem(store, item);
    urls.push(hub.reorderUrl(store, item));
  }
  await assert.rejects(hub.openAppPortal('https://www.arvest.com.invalid/', 'Arvest'));
  assert.deepEqual(calls, urls.map(url => ['Browser', 'open', {
    url, toolbarColor: '#064e3b', presentationStyle: 'popover'
  }]));
  delete globalThis.androidBridge;
  globalThis.open = (...args) => calls.push(args);
  await hub.openAppPortal(docs, 'Document');
  assert.deepEqual(calls.at(-1), [docs, '_blank', 'noopener,noreferrer']);
});

test('native viewport uses system insets and app updates bypass the PWA cache', async () => {
  const { default: config } = await import('../capacitor.config.ts');
  assert.equal(config.plugins.SystemBars.insetsHandling, 'native');
  assert.equal(config.plugins.SystemBars.initialViewportFitValueHint, 'contain');
  assert.match(readFileSync('dist/index.html', 'utf8'), /viewport-fit=contain/);
  assert.doesNotMatch(readFileSync('dist/src/ui/app-shell.js', 'utf8'), /serviceWorker/);
  assert.deepEqual(readFileSync('dist/version.json'), readFileSync('version.json'));
});
