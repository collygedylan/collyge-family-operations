const projections = {
  cfo_drive_varieties: 'id,name,block_code,zone_id,plant_count,progress',
  cfo_drive_rows: 'id,variety_id,zone,plant_count,length_ft,spacing_ft',
  cfo_workspace_rows: 'id,tab,payload',
  cfo_que_items: 'id,title,status,details,created_at',
  shopping_items: 'id,item_name,qty_notes,category,status,added_by,approved_by,last_purchased_at,created_at,updated_at',
  daily_briefings: 'id,briefing_date,body,created_at',
  family_events: 'id,title,starts_at,ends_at,notes',
  cfo_stock_items: 'id,name,brand,item_number,model,category,unit_label,unit_price,image_path,wood_shop,well_house,barn,green_house,other_balances'
};
const names = Object.keys(projections);
const owners = new WeakMap();
const batchSize = 500;

function validate(table, rows, operation) {
  if (!Object.hasOwn(projections, table)) throw Error('Unsupported table');
  if (!Array.isArray(rows) || !rows.length || rows.length > batchSize) throw Error('Expected 1 to 500 rows');
  if (!['upsert', 'update', 'delete'].includes(operation)) throw Error('Unsupported operation');
  if (operation !== 'upsert' && rows.length !== 1) throw Error('Expected a single change');
  const fields = projections[table].split(',');
  const ids = new Set();
  for (const row of rows) {
    if (!row?.id || typeof row.id !== 'string' || ids.has(row.id)) throw Error('Unique stable IDs required');
    if (Object.keys(row).some(key => !fields.includes(key))) throw Error('Unexpected column');
    ids.add(row.id);
  }
}

function restore(storage, key) {
  const saved = storage.getItem(key);
  if (!saved) return { tables: {}, queue: [] };
  const state = JSON.parse(saved);
  if (!Array.isArray(state.queue) || !state.tables) throw Error('Invalid operations cache');
  for (const item of state.queue) validate(item.table, item.rows, item.operation);
  return state;
}

async function readTable(client, table, signal) {
  const rows = [];
  for (let offset = 0; offset < 5000; offset += batchSize) {
    const query = client.from(table).select(projections[table]);
    const page = table === 'daily_briefings'
      ? query.order('briefing_date', { ascending: false }).limit(7)
      : query.order('id').range(offset, offset + batchSize - 1);
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
    const { data } = await page.abortSignal(deadline).throwOnError();
    rows.push(...data);
    if (data.length < batchSize) return rows;
  }
  throw Error('Operations page limit exceeded');
}

async function replay(client, change, signal) {
  const { table, rows, operation } = change;
  validate(table, rows, operation);
  const query = client.from(table);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  if (operation === 'upsert') {
    await query.upsert(rows, { onConflict: 'id', ignoreDuplicates: table === 'shopping_items' })
      .abortSignal(deadline).throwOnError();
    return;
  }
  const { id, ...patch } = rows[0];
  const mutation = operation === 'update' ? query.update(patch) : query.delete();
  const { data } = await mutation.eq('id', id).select('id').abortSignal(deadline).throwOnError();
  if (data.length !== 1) throw Error('Change was not confirmed');
}

function overlay(rows = [], change) {
  const result = new Map(rows.map(row => [row.id, row]));
  for (const row of change.rows) {
    if (change.operation === 'delete') result.delete(row.id);
    else result.set(row.id, { ...result.get(row.id), ...row });
  }
  return [...result.values()];
}

function storeFor(storage, key, listeners) {
  let state = restore(storage, key);
  const snapshot = () => structuredClone({ tables: state.tables, pending: state.queue.length });
  function commit(next) {
    storage.setItem(key, JSON.stringify(next));
    state = next;
    for (const listener of listeners) listener(snapshot());
  }
  function enqueue(change) {
    validate(change.table, change.rows, change.operation);
    const rows = overlay(state.tables[change.table], change);
    const tables = { ...state.tables, [change.table]: rows };
    commit({ tables, queue: [...state.queue, structuredClone(change)] });
  }
  function accept(table, rows) {
    const edits = state.queue.filter(job => job.table === table);
    const next = edits.reduce(overlay, rows);
    if (JSON.stringify(state.tables[table]) === JSON.stringify(next)) return;
    commit({ ...state, tables: { ...state.tables, [table]: next } });
  }
  function acknowledge(change) {
    if (state.queue[0] !== change) throw Error('Operations queue changed');
    commit({ ...state, queue: state.queue.slice(1) });
  }
  return { snapshot, enqueue, accept, acknowledge, first: () => state.queue[0] };
}

function worker(client, cache, signal, online, synced) {
  const dirty = new Set();
  let flight;
  async function send(change) {
    await replay(client, change, signal);
    if (signal.aborted) return;
    cache.acknowledge(change);
    dirty.add(change.table);
  }
  async function receive(table) {
    const rows = await readTable(client, table, signal);
    if (!signal.aborted) cache.accept(table, rows);
  }
  async function drain() {
    while (!signal.aborted && online() && (cache.first() || dirty.size)) {
      const change = cache.first();
      if (change) await send(change);
      else {
        const table = dirty.values().next().value;
        dirty.delete(table);
        await receive(table);
      }
    }
    if (!signal.aborted && online()) synced?.();
  }
  function wake(tables = names) {
    for (const table of tables) dirty.add(table);
    if (!flight) flight = Promise.resolve().then(drain).finally(() => { flight = undefined; });
    return flight;
  }
  return wake;
}

function subscribe(client, wake, report, onAccess) {
  const channel = client.channel('cfo-ops-sync');
  for (const table of names) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => wake([table]));
  }
  if (onAccess) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'user_access' }, () => onAccess().catch(report));
  }
  channel.subscribe((status, error) => {
    if (status === 'SUBSCRIBED') wake();
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') report(error ?? Error(status));
  });
  return channel;
}

function start(client, owner, options) {
  const { events, online, userId, storage } = options;
  const { signal } = owner.controller;
  const key = 'cfo.ops.v1.' + userId;
  const cache = storeFor(storage, key, owner.listeners);
  const sync = worker(client, cache, signal, online, options.onSynced);
  const report = error => owner.errors.forEach(handler => handler(error));
  const wake = tables => sync(tables).catch(report);
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' && session?.user.id === userId) return;
    if (event === 'SIGNED_OUT' || session?.user.id !== userId) owner.stop();
  });
  let channel;
  function connect() {
    if (signal.aborted || !online()) return;
    if (!channel) channel = subscribe(client, wake, report, options.onAccess);
    wake();
  }
  events.addEventListener('online', () => {
    options.onAccess?.().then(connect).catch(report);
    if (!options.onAccess) connect();
  }, { signal });
  signal.addEventListener('abort', () => {
    data.subscription.unsubscribe();
    if (channel) client.removeChannel(channel).catch(options.onError);
  }, { once: true });
  function change(table, rows, operation = 'upsert') {
    if (signal.aborted) throw Error('Session ended');
    cache.enqueue({ table, rows, operation });
    return sync([]);
  }
  queueMicrotask(connect);
  return { change, snapshot: cache.snapshot, refresh: tables => sync(tables) };
}

function createOwner(client, options) {
  const controller = new AbortController();
  const listeners = new Set();
  const errors = new Set();
  function stop() {
    controller.abort();
    listeners.clear();
    errors.clear();
    owners.delete(client);
  }
  const owner = { controller, listeners, errors, stop, userId: options.userId };
  return Object.assign(owner, start(client, owner, options));
}

/**
 * Pass the application's authenticated SDK client. The transport never stores auth tokens.
 * @param {object} client
 * @param {{ onChange: Function, onError: Function, signal: AbortSignal,
 *   onAccess?: Function, onSynced?: Function, storage?: Pick<Storage, 'getItem' | 'setItem'>, events?: EventTarget, online?: () => boolean }} options
 */
export async function connectOps(client, { onChange, onError, signal, onAccess, onSynced, storage = localStorage,
  events = window, online = () => navigator.onLine }) {
  if (signal.aborted) throw Error('Session ended');
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user.id || signal.aborted) throw error ?? Error('Sign in required');
  const userId = data.session.user.id;
  let owner = owners.get(client);
  if (owner && owner.userId !== userId) owner.stop();
  owner = owners.get(client) ?? createOwner(client, { userId, storage, events, online, onError, onAccess, onSynced });
  owners.set(client, owner);
  const notify = state => onChange(state);
  const report = error => onError(error);
  owner.listeners.add(notify);
  owner.errors.add(report);
  signal.addEventListener('abort', () => {
    owner.listeners.delete(notify);
    owner.errors.delete(report);
    if (!owner.listeners.size) owner.stop();
  }, { once: true });
  notify(owner.snapshot());
  function requireSession() {
    if (signal.aborted || owner.controller.signal.aborted) throw Error('Session ended');
  }
  function change(...args) {
    requireSession();
    return owner.change(...args);
  }
  function refresh(tables) {
    requireSession();
    if (tables && !tables.every(table => names.includes(table))) throw Error('Unsupported table');
    return owner.refresh(tables);
  }
  return { change, refresh };
}
