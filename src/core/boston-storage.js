import { auth, requireBostonUser, requireWrite } from './family-auth.js';
import { command, initialize } from './boston-commands.js';
import { reconcile } from './boston-events.js';
import { preview } from './boston-verizon.js';
import { privateVaultSync, readVaultTables, uploadEvidence, retrieveEvidence } from '../services/private-vault-sync.js';

const tabs = {
  contacts: 'boston_contacts_config', days: 'boston_time_logs', messages: 'boston_comm_logs',
  expenses: 'boston_expenses', incidents: 'boston_care_and_incidents', orders: 'boston_court_orders'
};

function changedRows(previous, next, key) {
  const old = new Map(previous[key].map(row => [row.id, JSON.stringify(row)]));
  const changes = [];
  for (const row of next[key]) {
    if (old.get(row.id) === JSON.stringify(row)) continue;
    if (key === 'days' && !old.has(row.id)) row.id = 'day_' + row.log_date;
    if (key === 'messages' && !old.has(row.id) && row.source === 'VERIZON_IMPORT') {
      row.id = 'vz_' + row.dedupe_key.replace(/[^a-zA-Z0-9_-]/g, '_');
    }
    changes.push(row);
  }
  return changes;
}

async function publish(vault, previous, next, check) {
  for (const [key, tab] of Object.entries(tabs)) {
    const changes = changedRows(previous, next, key);
    for (let i = 0; i < changes.length; i += 200) {
      check();
      const batch = changes.slice(i, i + 200);
      const receipt = await vault.write(tab, batch);
      if (receipt.written !== batch.length) throw Error('Incomplete save. Refresh before trying again.');
    }
  }
}

async function importSetup(data, form, actor) {
  if (data.contacts.length || data.messages.length || data.incidents.length) throw Error('Setup records already exist.');
  const file = form.get('setup');
  if (!file?.size) throw Error('Choose a setup file.');
  const { contacts, messages, incidents } = initialize(JSON.parse(await file.text()), actor, new Date().toISOString());
  return { ...data, contacts, messages, incidents };
}

async function prepare(vault, data, action, form, rows, actor) {
  if (action === 'setup') return importSetup(data, form, actor);
  const input = form.get('file');
  const ctx = { actor, now: new Date().toISOString(), rows, file: input?.size ? 'pending' : null, name: input?.name || null };
  const draft = command(data, action, form, ctx);
  if (!ctx.file) return draft;
  const file = await uploadEvidence(vault, 'boston_tracker', input);
  return command(data, action, form, { ...ctx, file });
}

export async function trackerStore(viewer, signal, vault = privateVaultSync(auth)) {
  const check = () => {
    signal.throwIfAborted();
    return requireBostonUser(viewer);
  };
  check();
  let snapshot = await readVaultTables(vault, tabs, signal);
  const read = () => {
    check();
    const { data } = snapshot;
    return { ...data, messages: reconcile(data.messages, data.orders, Date.now()) };
  };
  return {
    read,
    notice: () => snapshot.offline ? 'Offline copy · Connect and refresh to save.' : 'Private cloud',
    async refresh() {
      check();
      snapshot = await readVaultTables(vault, tabs, signal);
    },
    evidence(id) {
      check();
      return retrieveEvidence(vault, 'boston_tracker', id);
    },
    async preview(form) {
      const file = form.get('bill');
      const text = file?.size ? await file.text() : form.get('table');
      if (!text.trim()) throw Error('Select a statement or paste its text.');
      const { contacts, messages } = read();
      return preview(text, form.get('line'), contacts, messages, check());
    },
    async save(action, form, rows) {
      requireWrite('boston-tracker');
      if (snapshot.offline) throw Error('Refresh online to save.');
      const previous = read();
      const next = await prepare(vault, previous, action, form, rows, check());
      await publish(vault, previous, next, check);
      check();
      snapshot = { data: next, offline: false };
    }
  };
}
