export const runningVersion = '12.26.26.01';

async function serverVersion() {
  const response = await fetch('./version.json?t=' + Date.now(), {
    cache: 'no-store', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok || response.headers.has('X-CFO-Offline')) {
    throw new Error('Cannot reach the release server.');
  }
  const { version } = await response.json();
  if (typeof version !== 'string' || !/^\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(version)) {
    throw new Error('Invalid release stamp.');
  }
  return version;
}

async function clearShellCaches() {
  if (!globalThis.caches) return;
  const names = await caches.keys();
  const shell = names.filter(name => name.startsWith('collyge-family-operations-'));
  await Promise.all(shell.map(name => caches.delete(name)));
}

export function createVersionCheck(isCapturing, render) {
  let live;
  let message = '';
  let pending;
  let reloading = false;

  function refresh() {
    const capturing = isCapturing();
    render({
      live, message, busy: Boolean(pending) || reloading, capturing,
      update: Boolean(live && live !== runningVersion && !capturing)
    });
  }

  function check() {
    if (pending || reloading) return pending;
    message = 'Checking for updates…';
    pending = serverVersion().then(version => {
      live = version;
      message = version === runningVersion ? 'You’re up to date.' : 'Update available.';
    }).catch(error => {
      live = undefined;
      message = 'Check failed. ' + error.message;
    }).finally(() => {
      pending = undefined;
      refresh();
    });
    refresh();
    return pending;
  }

  async function reload() {
    if (reloading || isCapturing()) return refresh();
    await check();
    if (!live || reloading || isCapturing()) return;
    reloading = true;
    message = 'Loading the latest release…';
    refresh();
    try {
      await clearShellCaches();
      if (!isCapturing()) return location.reload();
      message = 'Finish camera capture before reloading.';
    } catch (error) {
      message = 'Reload failed. ' + error.message;
    }
    reloading = false;
    refresh();
  }

  return { check, refresh, reload };
}
