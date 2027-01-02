import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { includeInOta, pagesManifest } from './build-ota.mjs';
import { createUpdater, updateKind, apkRelease } from '../src/services/otaUpdater.ts';

const active = '12.28.26.15';
const remote = { nativeBuild: active, version: '12.29.26.01', otaSha256: 'a'.repeat(64) };
const pages = 'https://collygedylan.github.io/collyge-family-operations/';
const bundle = { id: 'downloaded', status: 'pending', version: remote.version, checksum: remote.otaSha256 };

test('Chicago stamps handle year boundaries, stale releases, native changes and invalid dates', () => {
  assert.equal(updateKind(remote, active, active), 'bundle');
  assert.equal(updateKind({ ...remote, version: '01.01.27.01' }, active, active), 'bundle');
  assert.equal(updateKind(remote, remote.version, active), 'current');
  assert.equal(updateKind(remote, '01.01.27.01', active), 'current');
  assert.equal(updateKind(remote, active, '12.28.26.16'), 'current');
  assert.equal(updateKind(remote, active, '12.28.26.14'), 'apk');
  for (const version of ['02.30.27.01', '01.01.27', '../latest', undefined]) {
    assert.throws(() => updateKind({ ...remote, version }, active, active));
  }
});

test('OTA excludes Android packages regardless of path or case', () => {
  assert.equal(includeInOta('CollygeFamilyOps-latest.apk'), false);
  assert.equal(includeInOta('downloads/release.APK'), false);
  assert.equal(includeInOta('ota-bundle.zip'), false);
  assert.equal(includeInOta('index.html'), true);
});

test('ZIP has the complete native site at root, a matching digest and no nested archive or APK', () => {
  const bytes = readFileSync('dist/ota-bundle.zip');
  const manifest = pagesManifest();
  assert.equal(manifest.otaSha256, createHash('sha256').update(bytes).digest('hex'));
  const files = unzipSync(bytes);
  const paths = Object.keys(files);
  assert(files['index.html'] && files['src/ui/ota-header.js']);
  assert.equal(paths.filter(name => name.endsWith('.webp')).length, 114);
  for (const name of ['kobalt-9023832', 'project-source-6565079', 'general-atc12-2416790']) {
    assert(files['assets/inventory-stock/' + name + '.webp']);
  }
  assert(!paths.some(name => /(^dist\/|\.zip$|\.apk$|\.jks$|\.env|\.keystore$|\.\.\/)/i.test(name)));
  const expected = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter(item => item.isFile() && includeInOta(item.name))
    .map(item => (item.parentPath + '/' + item.name).replaceAll('\\', '/').slice(5));
  assert.deepEqual(paths.sort(), expected.sort());
  const version = JSON.parse(strFromU8(files['version.json']));
  assert.equal(version.nativeBuild, manifest.nativeBuild);
  assert.equal(version.version, manifest.version);
  assert.match(strFromU8(files['src/ui/app-shell.js']), /release.check\(\);\s+startSession\(\);/);
});

function setup(t, overrides = {}) {
  const calls = [];
  const flags = { hidden: false, typing: false, interacted: false };
  const states = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push('fetch');
    assert(url.startsWith(pages + 'version.json?t='));
    assert.equal(options.cache, 'no-store');
    return Response.json(remote);
  });
  const bridge = {
    notifyAppReady: async () => calls.push('ready'),
    getBuiltinVersion: async () => ({ version: active }),
    list: async () => ({ bundles: [] }),
    download: async options => {
      calls.push('download');
      assert.equal(options.version, remote.version);
      assert.equal(options.checksum, remote.otaSha256);
      assert.equal(new URL(options.url).origin + new URL(options.url).pathname, pages + 'ota-bundle.zip');
      return bundle;
    },
    set: async ({ id }) => calls.push('set ' + id),
    ...overrides
  };
  const service = createUpdater({
    bridge, active, render: state => states.push(state),
    blocked: () => flags.typing, interacted: () => flags.interacted, hidden: () => flags.hidden,
    openApk: async () => calls.push('open')
  });
  return { calls, flags, service, states };
}

test('single flight, notify before fetching, never interrupt typing, apply in background', async t => {
  const { calls, flags, service } = setup(t);
  await Promise.all([service.check(), service.check()]);
  assert.deepEqual(calls, ['ready', 'fetch', 'download']);
  flags.typing = true;
  flags.hidden = true;
  await service.background();
  await service.reload();
  assert.equal(calls.length, 3);
  flags.typing = false;
  await service.background();
  assert.equal(calls.at(-1), 'set downloaded');
});

test('explicit tap applies a staged bundle in the foreground', async t => {
  const { calls, service } = setup(t);
  await service.check();
  await service.reload();
  assert.equal(calls.at(-1), 'set downloaded');
});

test('failed downloads leave the built-in app untouched', async t => {
  const { service, calls, states } = setup(t, { download: async () => { throw Error('offline'); } });
  await service.check();
  assert.equal(states.at(-1).offer, undefined);
  assert.match(states.at(-1).message, /Keeping/);
  assert.deepEqual(calls, ['ready', 'fetch']);
});

test('a failed download from an OTA defers built-in fallback during editing', async t => {
  const { service, calls, flags } = setup(t, {
    getBuiltinVersion: async () => ({ version: '12.28.26.14' }),
    download: async () => { throw Error('offline'); },
    reset: async () => calls.push('builtin')
  });
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ ...remote, nativeBuild: '12.28.26.14' }));
  flags.typing = true;
  await service.check();
  flags.hidden = true;
  await service.background();
  assert.deepEqual(calls, ['ready']);
  flags.typing = false;
  await service.background();
  assert.equal(calls.at(-1), 'builtin');
});

test('invalid checksum cannot be applied', async t => {
  const { service, states } = setup(t, { download: async () => ({ ...bundle, checksum: '' }) });
  await service.check();
  assert.equal(states.at(-1).offer, undefined);
});

test('an untouched cold launch reuses verified pending files without a second download', async t => {
  const { calls, service } = setup(t, { list: async () => ({ bundles: [bundle] }) });
  await service.check();
  assert.deepEqual(calls, ['ready', 'fetch', 'set downloaded']);
});

test('a cold launch waits for consent once the user has interacted', async t => {
  const { calls, service, flags } = setup(t, { list: async () => ({ bundles: [bundle] }) });
  flags.interacted = true;
  await service.check();
  assert.deepEqual(calls, ['ready', 'fetch']);
});

test('a newer native build opens only this repository release through the launcher', async t => {
  const { calls, service } = setup(t, { getBuiltinVersion: async () => ({ version: '12.28.26.14' }) });
  await service.check();
  await service.reload();
  assert.deepEqual(calls, ['ready', 'fetch', 'open']);
  const hub = await import('../dist/src/services/hub-portals.js');
  globalThis.window = { open: url => calls.push(url) };
  t.after(() => { delete globalThis.window; });
  await hub.openAppPortal(apkRelease, 'Download');
  assert.equal(calls.at(-1), apkRelease);
  await assert.rejects(hub.openAppPortal(apkRelease + '?redirect=external', 'Download'));
  await assert.rejects(hub.openAppPortal('https://github.com/another/repo/releases/latest', 'Download'));
});
