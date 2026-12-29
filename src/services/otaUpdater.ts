import type { CapacitorUpdaterPlugin } from '@capgo/capacitor-updater';
import { releaseNumber } from '../core/version-check.js';

export const apkRelease = 'https://github.com/collygedylan/collyge-family-operations/releases/latest';
const pages = 'https://collygedylan.github.io/collyge-family-operations/';
type Bridge = Pick<CapacitorUpdaterPlugin, 'notifyAppReady' | 'getBuiltinVersion' | 'list' | 'download' | 'set' | 'reset'>;
type Manifest = { version: string; nativeBuild: string; otaSha256: string };
type Offer = { kind: 'apk' | 'fallback' } | { kind: 'bundle'; id: string; restored: boolean };

export type UpdateState = {
  live?: string;
  offer?: Offer;
  message: string;
  busy: boolean;
};

type Options = {
  bridge: Bridge;
  active: string;
  render: (state: UpdateState) => void;
  blocked: () => boolean;
  openApk: () => Promise<void>;
  hidden: () => boolean;
  interacted: () => boolean;
};

function stamp(value: string) {
  if (typeof value !== 'string' || !/^\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(value)) throw Error('Invalid version');
  return releaseNumber(value);
}

export function updateKind(remote: Manifest, active: string, installed: string) {
  const next = stamp(remote.version);
  const required = stamp(remote.nativeBuild);
  const native = stamp(installed);
  if (next <= stamp(active) || required < native) return 'current';
  if (required > next) throw Error('Invalid native build');
  return required > native ? 'apk' : 'bundle';
}

async function readManifest(): Promise<Manifest> {
  const response = await fetch(pages + 'version.json?t=' + Date.now(), {
    cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Error('Release check failed');
  return response.json();
}

async function stage(bridge: Bridge, remote: Manifest): Promise<Offer> {
  const { version, otaSha256: checksum } = remote;
  if (!/^[a-f0-9]{64}$/.test(checksum)) throw Error('Missing OTA checksum');
  const { bundles } = await bridge.list();
  const saved = bundles.find(item => item.version === version && item.checksum === checksum && item.status === 'pending');
  const bundle = saved ?? await bridge.download({
    version, checksum, url: pages + 'ota-bundle.zip?v=' + encodeURIComponent(version)
  });
  if (!bundle.id || bundle.version !== version || bundle.checksum !== checksum || bundle.status !== 'pending') {
    throw Error('Unverified release');
  }
  return { kind: 'bundle', id: bundle.id, restored: Boolean(saved) };
}

async function checkRelease(options: Options, state: UpdateState) {
  state.offer = undefined;
  const { version } = await options.bridge.getBuiltinVersion();
  const remote = await readManifest();
  const kind = updateKind(remote, options.active, version);
  state.live = remote.version;
  if (kind === 'current') state.message = 'You’re up to date.';
  if (kind === 'apk') {
    state.offer = { kind };
    state.message = 'New Android APK Available';
  }
  if (kind === 'bundle') {
    try {
      state.offer = await stage(options.bridge, remote);
      state.message = 'Update ready — Tap to apply';
    } catch (error) {
      if (options.active === version) throw error;
      state.offer = { kind: 'fallback' };
      state.message = 'Download failed. The built-in app will resume when safe.';
    }
  }
}

export function createUpdater(options: Options) {
  const state: UpdateState = { busy: false, message: '' };
  const refresh = () => options.render({ ...state });
  let ready = false;
  let pending: Promise<void> | undefined;

  function run(action: () => Promise<void>, failure: string) {
    if (pending) return pending;
    state.busy = true;
    pending = action().catch(() => {
      state.message = failure;
    }).finally(() => {
      pending = undefined;
      state.busy = false;
      refresh();
    });
    refresh();
    return pending;
  }

  function reload() {
    const offer = state.offer;
    if (!offer) return check();
    if (offer.kind === 'apk') return run(options.openApk, 'Could not open GitHub Releases.');
    if (options.blocked()) {
      state.message = 'Finish editing or capturing before updating.';
      return refresh();
    }
    const apply = offer.kind === 'bundle' ? () => options.bridge.set({ id: offer.id }) : () => options.bridge.reset();
    return run(apply, 'Update failed. Your current version is still available.');
  }

  function check(): Promise<void> {
    if (pending) return pending;
    const launch = !ready;
    const result = run(async () => {
      if (!ready) {
        await options.bridge.notifyAppReady();
        ready = true;
      }
      await checkRelease(options, state);
    }, 'Update unavailable. Keeping the current version.');
    return result.then(async () => {
      if (!state.offer || state.offer.kind === 'apk' || options.blocked()) return;
      const restored = state.offer.kind === 'bundle' && state.offer.restored;
      const startup = launch && (restored || state.offer.kind === 'fallback') && !options.interacted();
      if (startup || options.hidden()) await reload();
    });
  }

  function background() {
    if (options.hidden() && !state.busy && state.offer && state.offer.kind !== 'apk') return reload();
  }

  return { check, reload, refresh, background };
}
