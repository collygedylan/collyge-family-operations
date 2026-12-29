import { auth, moduleAccess, requireWrite } from '../core/family-auth.js';
import { getSnapshot, subscribe, syncNow } from '../core/cfo-data-client.js';
import { openAppPortal } from './hub-portals.js';

export function googleDocument(value) {
  const url = URL.parse(value);
  if (!url || url.origin !== 'https://docs.google.com' || url.username || url.password) return null;
  const match = /^\/(document|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]{10,128})(?:\/(?:edit|view|preview)?)?\/?$/.exec(url.pathname);
  if (!match) return null;
  const [, kind, id] = match;
  const sheet = kind === 'spreadsheets';
  const gid = new URLSearchParams(url.hash.slice(1)).get('gid') || url.searchParams.get('gid');
  const tab = sheet && gid && /^\d+$/.test(gid) ? '#gid=' + gid : '';
  const base = 'https://docs.google.com/' + kind + '/d/' + id;
  return { id, kind: sheet ? 'Sheet' : 'Doc', url: base + '/edit' + tab, preview: base + '/preview' + tab };
}

export function pinnedDocuments(rows) {
  const pins = [];
  for (const row of rows || []) {
    const doc = googleDocument(row.url);
    if (!doc || doc.id !== row.id || row.hidden === true || row.hidden === 'TRUE') continue;
    pins.push({ ...doc, title: String(row.title || doc.kind) });
  }
  return pins;
}

export function documentStore({ signal, state }, render) {
  let selected;
  const rows = () => pinnedDocuments(getSnapshot()?.pinned_docs);
  function refresh() {
    if (signal.aborted) return;
    const docs = rows();
    const current = docs.find(doc => doc.id === selected) || docs[0];
    selected = current?.id;
    render(docs, current, moduleAccess(state.username, 'hub') === 'FULL_EDIT');
  }
  function select(id) {
    selected = id;
    refresh();
  }
  async function save(fields, hidden = false) {
    requireWrite('hub');
    const doc = googleDocument(fields.url);
    const title = fields.title.trim();
    if (!doc || !title || title.length > 100 || title.startsWith('=')) throw Error('Enter a title and a Google Doc or Sheet link.');
    const row = { id: doc.id, title, url: doc.url, hidden };
    const receipt = await auth.request('upsert_row', { tab: 'pinned_docs', row });
    if (receipt.written !== 1) throw Error('Pin update was not confirmed.');
    if (signal.aborted) return;
    if (state.syncing) await syncNow();
    await syncNow();
    if (signal.aborted) return;
    const stored = rows().find(pin => pin.id === row.id);
    const confirmed = hidden ? !stored : stored?.title === title && stored.url === doc.url;
    if (!confirmed) throw Error('Refresh to verify this pin.');
    select(hidden ? undefined : doc.id);
  }
  function currentDoc() {
    const doc = rows().find(item => item.id === selected);
    if (!doc) throw Error('Select a pinned document.');
    return doc;
  }
  function open() {
    const doc = currentDoc();
    return openAppPortal(doc.url, doc.title);
  }
  const unsubscribe = subscribe(refresh);
  signal.addEventListener('abort', unsubscribe, { once: true });
  refresh();
  return { select, save, open, remove: () => save(currentDoc(), true) };
}
