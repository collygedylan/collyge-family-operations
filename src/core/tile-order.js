// @ts-check
export const pageSize = 6;

/** @param {string|null|undefined} username */
export function orderKey(username) {
  return 'cfo_home_module_order_v1:' + (username || 'preview');
}

/** Stored IDs are hints only. Always resolve against the authorized registry.
 * @param {string[]} available @param {unknown} saved */
export function reconcileOrder(available, saved) {
  const remaining = new Set(available);
  const result = [];
  if (Array.isArray(saved)) {
    for (const id of saved) {
      if (typeof id === 'string' && remaining.delete(id)) result.push(id);
    }
  }
  return result.concat([...remaining]);
}

/** @param {string[]} ids @param {string} id @param {number} target */
export function insertTile(ids, id, target) {
  const from = ids.indexOf(id);
  if (from < 0 || !Number.isInteger(target) || target < 0 || target >= ids.length || target === from) return ids;
  const next = ids.slice();
  next.splice(from, 1);
  next.splice(target, 0, id);
  return next;
}

/** @param {string[]} available @param {string|null|undefined} username @param {(message:string)=>void} warn
 * @param {Pick<Storage,'getItem'|'setItem'|'removeItem'>} [storage] */
export function tileOrder(available, username, warn, storage = localStorage) {
  const key = orderKey(username);
  let ids = reconcileOrder(available, null);
  try {
    const value = storage.getItem(key);
    if (value !== null) ids = reconcileOrder(available, JSON.parse(value));
  } catch {
    warn('Saved order unavailable. Showing the default layout.');
  }
  /** @param {string[]} next @param {boolean} reset */
  function commit(next, reset) {
    if (!reset && next === ids) return;
    ids = next;
    try {
      if (reset) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(ids));
    } catch {
      warn('Could not save tile order on this device.');
    }
  }
  return {
    read: () => ids,
    /** @param {string} id @param {number} index */
    move: (id, index) => commit(insertTile(ids, id, index), false),
    reset: () => commit(reconcileOrder(available, null), true)
  };
}
