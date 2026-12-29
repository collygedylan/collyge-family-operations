import { auth, requireWrite, moduleAccess } from '../core/family-auth.js';

export function watchFamilyFeed(refresh, signal, page = document, clock = window) {
  let timer, flight, failures = 0;
  function schedule() {
    flight = null;
    if (signal.aborted || page.visibilityState !== 'visible') return;
    timer = clock.setTimeout(wake, Math.min(200000, 25000 * 2 ** failures));
  }
  function wake() {
    clock.clearTimeout(timer);
    if (signal.aborted || flight || page.visibilityState !== 'visible') return;
    flight = refresh().then(ok => { failures = ok ? 0 : Math.min(3, failures + 1); }).finally(schedule);
  }
  signal.addEventListener('abort', () => clock.clearTimeout(timer), { once: true });
  page.addEventListener('visibilitychange', wake, { signal });
  wake();
}

function familyCache(key, render, status, current) {
  function publish({ tables, circles }) {
    if (!tables || !Array.isArray(circles)) throw Error('Invalid Sheets response');
    render(tables, circles);
    status('Synced with Sheets');
    try {
      localStorage.setItem(key, JSON.stringify({ tables, circles }));
    } catch (error) {
      status('Synced. Device cache unavailable (' + error.name + ').');
    }
  }
  function fail(error) {
    if (!current()) return false;
    if (error.code === 403) {
      localStorage.removeItem(key);
      render({}, []);
    }
    status('Sync failed (' + error.message + '). Try again.');
    return false;
  }
  return { publish, fail };
}

export function connectFamily(ctx, render, status) {
  const { signal, route, state } = ctx;
  const area = route.id;
  const actor = state.username;
  const key = 'cfo.family.v1.' + actor + '.' + area;
  let reading, writing, revision = 0;
  function current() {
    return !signal.aborted && actor === state.username && moduleAccess(actor, area) !== 'HIDDEN';
  }
  const { publish, fail } = familyCache(key, render, status, current);
  async function read(start) {
    try {
      const result = await auth.request('family_read', { area });
      if (current() && revision === start) publish(result);
      return true;
    } catch (error) {
      return revision === start && fail(error);
    } finally {
      reading = null;
    }
  }
  function refresh() {
    if (!current() || writing) return Promise.resolve(false);
    return reading ??= read(revision);
  }
  async function save(tab, rows, photo) {
    if (!current() || writing) return false;
    writing = true;
    revision++;
    status('Saving…');
    try {
      requireWrite(area);
      const result = await auth.request('family_save', { area, tab, rows, photo });
      if (!current()) return false;
      publish(result);
      return true;
    } catch (error) {
      return fail(error);
    } finally {
      writing = false;
    }
  }
  return { refresh, save, start: () => startFamily({ key, signal, area, render, refresh, status }) };
}

function startFamily({ key, signal, area, render, refresh, status }) {
  try {
    const cached = JSON.parse(localStorage.getItem(key));
    render(cached?.tables ?? {}, cached?.circles ?? ['All Family']);
    status(cached ? 'Showing saved data' : 'Loading from Sheets…');
  } catch (error) {
    render({}, ['All Family']);
    status('Device cache unavailable (' + error.name + ').');
  }
  if (['wall', 'flash'].includes(area)) watchFamilyFeed(refresh, signal);
  else refresh();
}

export async function familyPhoto(area, id) {
  const tab = area === 'wall' ? 'wall_posts' : 'flash_snaps';
  const { photo } = await auth.request('family_photo', { area, tab, id });
  if (!photo) throw Error('Photo unavailable');
  return 'data:image/webp;base64,' + photo;
}
