export const runningVersion = '12.28.26.20';

async function serverVersion() {
  const response = await fetch('./version.json?t=' + Date.now(), {
    cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000)
  });
  if (response.status !== 200 || response.headers.has('X-CFO-Offline')) {
    throw new Error('Cannot reach the release server.');
  }
  const { version } = await response.json();
  if (typeof version !== 'string' || !/^\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(version)) {
    throw new Error('Invalid release stamp.');
  }
  return version;
}

export function releaseNumber(version) {
  const [month, day, year, build] = version.split('.').map(Number);
  const date = new Date(Date.UTC(2000 + year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw Error('Invalid release date.');
  return date.getTime() + build;
}

export function cameraActive(inFlight) {
  return Boolean(globalThis.__CFO_CAMERA_ACTIVE__ || inFlight);
}

async function clearShellCaches(job) {
  if (!globalThis.caches || job.cleared) return true;
  const names = await caches.keys();
  if (job.capturing()) return false;
  const prefix = 'collyge-family-operations-';
  // Activation can finish before the page check. Keep the newly installed offline shell.
  const fresh = job.live !== runningVersion ? prefix + 'cfo-v' + job.live : null;
  const stale = names.filter(name => name.startsWith(prefix) && name !== fresh);
  await Promise.all(stale.map(name => caches.delete(name)));
  job.cleared = true;
  return true;
}

async function verify(job) {
  job.live = undefined;
  const version = await serverVersion();
  const newer = releaseNumber(version) > releaseNumber(runningVersion);
  job.live = version;
  job.queued = newer || (job.manual && job.live === runningVersion);
  job.message = newer ? 'Update available.' : 'You’re up to date.';
}

async function apply(job) {
  if (!job.queued || job.capturing()) return;
  const ready = await clearShellCaches(job);
  if (!ready || job.capturing()) return;
  location.reload();
  job.queued = false;
  job.reloading = true;
  job.message = 'Loading the latest release…';
}

export function createVersionCheck(isCapturing, render) {
  const job = { capturing: () => cameraActive(isCapturing()), message: '' };
  let pending, watcher;

  function present() {
    const capturing = job.capturing();
    render({
      live: job.live, message: job.message, busy: Boolean(pending || job.reloading),
      capturing, update: Boolean(job.queued && !capturing)
    });
  }

  function refresh() {
    if (job.queued && !pending && !job.capturing()) return start();
    present();
    return pending;
  }

  function stopWatching() {
    clearInterval(watcher);
    watcher = undefined;
    globalThis.removeEventListener?.('pagehide', stopWatching);
  }

  function resume() {
    if (!job.capturing()) refresh();
  }

  function settle() {
    pending = undefined;
    job.manual = false;
    if (job.queued && !watcher) {
      // Some external camera pickers only change the global flag. No network polling.
      watcher = setInterval(resume, 250);
      globalThis.addEventListener?.('pagehide', stopWatching, { once: true });
      watcher.unref?.();
    }
    return refresh();
  }

  function start(manual = false) {
    if (job.reloading) return;
    if (manual) job.manual = true;
    if (pending) return pending;
    stopWatching();
    pending = runUpdate(job).finally(settle);
    present();
    return pending;
  }

  return { check: () => start(), reload: () => start(true), refresh };
}

async function runUpdate(job) {
  try {
    if (job.queued) {
      // Let picker change handlers hand off to compression and upload first.
      await new Promise(resolve => setTimeout(resolve, 0));
    } else {
      job.message = 'Checking for updates…';
      await verify(job);
    }
    await apply(job);
  } catch (error) {
    job.message = (job.queued ? 'Reload failed. ' : 'Check failed. ') + error.message;
    job.queued = false;
    job.cleared = false;
  }
}
