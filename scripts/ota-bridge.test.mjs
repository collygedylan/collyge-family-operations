import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import assert from 'node:assert/strict';
import config from '../capacitor.config.ts';
import { runningVersion } from '../src/core/version-check.js';

function nativeDevice(t, calls) {
  const methods = ['notifyAppReady', 'getBuiltinVersion', 'list', 'download', 'set'];
  const version = '12.31.99.01';
  const otaSha256 = 'b'.repeat(64);
  const bridge = {
    PluginHeaders: [{ name: 'CapacitorUpdater', methods: methods.map(name => ({ name, rtype: 'promise' })) }],
    nativePromise: async (plugin, method) => {
      assert.equal(plugin, 'CapacitorUpdater');
      calls.push(method);
      if (method === 'getBuiltinVersion') return { version: runningVersion };
      if (method === 'list') return { bundles: [] };
      if (method === 'download') return { version, checksum: otaSha256, status: 'pending', id: 'test' };
    }
  };
  const button = Object.assign(new EventTarget(), { style: {} });
  const elements = { '#update-now': button, '#reload-version': {}, '#release-banner': { querySelector: () => ({}) } };
  const doc = Object.assign(new EventTarget(), { hidden: false, querySelector: key => elements[key] });
  Object.assign(globalThis, { window: new EventTarget(), androidBridge: {}, Capacitor: bridge, document: doc });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ version, nativeBuild: runningVersion, otaSha256 }));
  t.after(() => {
    for (const key of ['window', 'androidBridge', 'Capacitor', 'document']) delete globalThis[key];
  });
  return { button, doc };
}

test('native updater uses only manual downloads and no remote telemetry', () => {
  const plugin = config.plugins.CapacitorUpdater;
  assert.equal(plugin.autoUpdate, false);
  assert.equal(plugin.statsUrl, '');
  assert.equal(plugin.channelUrl, '');
  assert.equal(plugin.updateUrl, '');
});

test('packaged header blocks foreground typing, editable frames and camera capture on background', async t => {
  const calls = [];
  const { button, doc } = nativeDevice(t, calls);
  const { createNativeRelease } = await import('../dist/src/ui/ota-header.js');
  let camera = false;
  const release = createNativeRelease(() => camera, status => { button.hidden = !status.update; });
  await release.check();
  assert.deepEqual(calls, ['notifyAppReady', 'getBuiltinVersion', 'list', 'download']);
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, 'Update ready — Tap to apply');
  for (const tag of ['textarea', 'input', 'iframe', 'div']) {
    doc.activeElement = { matches: selector => selector.includes(tag), isContentEditable: tag === 'div' };
    await release.reload();
  }
  doc.activeElement = null;
  doc.hidden = true;
  camera = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  await setImmediate();
  assert(!calls.includes('set'));
  camera = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  await setImmediate();
  assert.equal(calls.at(-1), 'set');
});
