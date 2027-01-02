import { iconLabel } from '../ui/icons.js';
import { getSnapshot, subscribe, syncNow, upsertRow } from '../core/cfo-data-client.js';
import { bindPhotoPicker, driveId, uploadPhoto } from './property-media-hub.js';

const key = 'ops_equipment_logs_json';
const central = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' });
const today = () => central.format(new Date());
const assets = [
  ...[42, 60, 72].map(deck => ({
    id: 'mower' + deck, title: 'BigDog Mower · ' + deck + '″ Deck', meter: true,
    note: 'Record deck, blade, belt and engine service.'
  })),
  { id: 'tractor', title: '30 HP Tractor & Rock Auger', meter: true, note: 'Track tractor hours, auger wear and attachment service.' },
  { id: 'well', title: '90-ft 1 HP Well · CSV1A · 150-Mesh Filter', note: 'Record 150-mesh filter flushes, pressure readings and pump checks.' },
  { id: 'greenhouse', title: '30×84 Greenhouse · Mist & >38°F Heater', note: 'Log mist coverage, nozzle inspections, heater checks and lows against the >38°F target.' },
  { id: 'shop', title: '32×30 East-Hill Wood Shop Machinery', note: 'Name the tool and record maintenance, calibration or repairs.' },
  { id: 'custom', title: 'General Property Maintenance & Lab Tests', note: 'Add soil and water lab results, building checks or general maintenance.' }
];
const kinds = ['Service', 'Inspection', 'Filter flush', 'Soil lab', 'Water lab', 'Maintenance note', 'Mist check', 'Heater check'];
const css = `
.ops .equipment{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,370px),1fr));gap:14px;align-items:start}
.ops .equipment article{min-width:0;overflow-wrap:anywhere}
.ops .equipment [role=status]{position:static}
.ops .equipment [data-due]{text-align:right;color:#fecaca}
.ops .equipment [data-badge].due{color:#ffe4e6;background:#881337}
.ops .equipment input[type=file]{max-width:100%}
.ops .row{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.ops .pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:10px}
.ops .stats{display:grid;gap:6px;padding:12px;background:var(--slate);border-radius:12px;font-size:14px}
.ops .stats b{font-variant-numeric:tabular-nums}
.ops fieldset{min-inline-size:0;margin:0;padding:0;border:none;display:grid;gap:12px}
.ops .summary{margin:0 0 16px}
.ops .feed{max-height:330px;overflow:auto}
.ops .feed section{border-top:1px solid var(--edge);padding:10px 0;display:grid;gap:6px;white-space:pre-wrap}
.ops .feed a{display:inline-flex;align-items:center;min-height:44px;gap:10px}
.ops .feed img{width:56px;height:56px;object-fit:cover;border-radius:10px}
.ops summary{color:#ff9898}
.ops .cfo-pill.pending-date{color:#fcd34d;background:#eab30820}
`;

function dateField(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))
      || new Date(value).toISOString().slice(0, 10) !== value) throw Error('Enter a valid calendar date.');
  return value;
}

function meter(value) {
  if (value == null || value === '') return null;
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0) throw Error('Use a nonnegative hour reading.');
  return hours;
}

function nextDate(date, days) {
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw Error('Use a whole interval of 1 to 3650 days.');
  const due = new Date(date);
  due.setUTCDate(due.getUTCDate() + days);
  return due.toISOString().slice(0, 10);
}

function serviceEntry(input, user) {
  const asset = assets.find(item => item.id === input.id);
  if (!asset || !kinds.includes(input.kind) || !user) throw Error('Choose an asset, activity and family session.');
  const date = dateField(input.date);
  const days = input.days == null || input.days === '' ? null : Number(input.days);
  const due = days === null ? (input.due ? dateField(input.due) : '') : nextDate(date, days);
  if (input.due && input.due !== due) throw Error('Choose a date or a day interval for the next visit.');
  if (date > today() || (due && due < date)) throw Error('Check the service and next due dates.');
  const hours = asset.meter ? meter(input.hours) : null;
  const interval = asset.meter ? meter(input.interval) : null;
  if (interval !== null && (!interval || hours === null)) throw Error('Enter the meter reading and a positive service interval.');
  const notes = String(input.notes ?? '').trim();
  if (!notes || notes.length > 750) throw Error('Enter up to 750 characters of service or inspection notes.');
  return { id: asset.id, kind: input.kind, date, user, notes, hours, interval, days, due };
}

export function serviceLogs(snapshot) {
  const raw = snapshot.App_Settings.find(row => row.key === key)?.value;
  const entries = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(entries)) throw Error('Invalid equipment log. Check Sheets before saving.');
  return entries.map(row => ({ ...serviceEntry(row, row.user), photo: row.photo }));
}

export function serviceSummary(entries, day) {
  const rows = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  const last = rows.find(row => row.kind === 'Service' || row.kind === 'Filter flush');
  const hours = rows.find(row => row.hours != null)?.hours;
  const schedule = rows.find(row => row === last || row.due)?.due;
  const nextService = rows.find(row => row === last || row.interval != null);
  const target = nextService?.interval ? Number((nextService.hours + nextService.interval).toFixed(1)) : null;
  const due = Boolean((schedule && schedule <= day) || (target !== null && hours >= target));
  return { rows, last: last?.date, hours, schedule, target, interval: nextService?.interval, due };
}

export function appendService(entry, photo) {
  const snapshot = getSnapshot();
  if (!snapshot) throw Error('Open a family session first.');
  const row = serviceEntry(entry, entry.user);
  if (photo && !driveId(photo)) throw Error('Invalid Drive attachment.');
  const value = JSON.stringify([{ ...row, photo }, ...serviceLogs(snapshot)]);
  if (value.length > 49000) throw Error('Archive the equipment log in Sheets before adding more entries.');
  upsertRow('App_Settings', { key, value });
}

function formMarkup(asset) {
  const hours = asset.meter ? `<div class="pair">
    <label class="cfo-field">Engine hours<input type="number" name="hours" min="0" step="0.1" inputmode="decimal"></label>
    <label class="cfo-field">Interval · hours<input type="number" name="interval" min="0.1" step="0.1" inputmode="decimal"></label>
  </div>` : '';
  return `<form hidden><fieldset>
    <div class="pair"><label class="cfo-field">Activity<select name="kind">${kinds.map(kind => `<option>${kind}</option>`).join('')}</select></label>
    <label class="cfo-field">Work date<input type="date" name="date" required></label></div>
    ${hours}
    <div class="pair">
      <label class="cfo-field">Next due date<input type="date" name="due"></label>
      <label class="cfo-field">Or every N days<input type="number" name="days" min="1" max="3650" inputmode="numeric"></label>
    </div>
    <label class="cfo-field">Work performed / results<textarea name="notes" rows="3" maxlength="750" required></textarea></label>
    <label class="cfo-field">Drive photo · optional<input type="file" accept="image/*" name="photo"></label>
    <button class="cfo-btn-primary">Save log entry</button>
  </fieldset></form>`;
}

function card(asset) {
  return `<article class="cfo-card" data-asset="${asset.id}">
    <div class="row"><h3>${asset.title}</h3><span class="cfo-pill" data-badge></span></div>
    <p>${asset.note}</p>
    <div class="stats">
      ${asset.meter ? '<div class="row">Engine hours<b data-meter></b></div>' : ''}
      <div class="row">Last service<b data-last></b></div>
      <div class="row">Next due<b data-due></b></div>
    </div>
    <button class="cfo-btn-primary" data-toggle aria-expanded="false">+ Log Service / Note</button>
    ${formMarkup(asset)}
    <div role="status"></div>
    <details><summary></summary><div class="feed"></div></details>
  </article>`;
}

function attachment(url) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  iconLabel(link, 'external', 'Open Drive photo');
  const image = new Image();
  image.loading = 'lazy';
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.onerror = () => image.remove();
  image.src = 'https://drive.google.com/thumbnail?id=' + driveId(url) + '&sz=w128';
  link.prepend(image);
  return link;
}

function historyItem(row) {
  const section = document.createElement('section');
  const title = document.createElement('b');
  title.textContent = row.date + ' · ' + row.kind;
  const meta = document.createElement('p');
  const info = [row.user];
  if (row.hours !== null) info.push(row.hours + ' hr');
  if (row.interval !== null) info.push('Every ' + row.interval + ' hr');
  if (row.days) info.push('Every ' + row.days + ' days');
  if (row.due) info.push('Due ' + row.due);
  meta.textContent = info.join(' · ');
  section.append(title, row.notes, meta);
  if (driveId(row.photo)) section.append(attachment(row.photo));
  return section;
}

function renderCard(node, summary) {
  const { rows, last, hours, schedule, target, interval, due } = summary;
  const meterNode = node.querySelector('[data-meter]');
  if (meterNode) meterNode.textContent = hours ?? '—';
  node.querySelector('[data-last]').textContent = last ?? '—';
  const next = [schedule, target === null ? '' : target + ' hr (every ' + interval + ' hr)'].filter(Boolean);
  node.querySelector('[data-due]').textContent = next.join(' or ') || 'Unset';
  const badge = node.querySelector('[data-badge]');
  badge.classList.toggle('due', due);
  badge.classList.toggle('safe', Boolean(next.length && !due));
  badge.classList.toggle('pending-date', !next.length);
  badge.textContent = due ? 'Due now' : next.length ? 'Scheduled' : 'No schedule';
  node.querySelector('summary').textContent = 'Activity history · ' + rows.length;
  node.querySelector('.feed').replaceChildren(...rows.map(historyItem));
}

function syncStatus(state) {
  if (state.preview) return 'Offline preview · sign in to attach photos and sync.';
  if (state.syncError) return 'Sync failed. Retry Sync Sheets on Home.';
  if (state.pending) return 'Saved locally · ' + state.pending + ' edits pending';
  if (state.syncing) return 'Syncing Sheets…';
  return 'Open an equipment card to record work or check past service.';
}

function renderTotals(root, summaries, entries) {
  const due = summaries.filter(item => item.due).length;
  const planned = summaries.filter(item => item.schedule || item.target != null).length;
  const totals = [summaries.length, due, planned - due, entries];
  root.querySelectorAll('dd').forEach((value, i) => { value.textContent = totals[i]; });
}

function render(root, ctx) {
  const snapshot = getSnapshot();
  const header = root.querySelector('[data-summary]');
  const equipment = root.querySelector('.equipment');
  root.querySelector('dl').hidden = !snapshot;
  equipment.hidden = !snapshot;
  if (!snapshot) {
    header.textContent = 'Open a family session to use the equipment log.';
    return;
  }
  try {
    const rows = serviceLogs(snapshot);
    const day = today();
    const summaries = assets.map(asset => serviceSummary(rows.filter(row => row.id === asset.id), day));
    const cards = root.querySelectorAll('article');
    summaries.forEach((summary, i) => renderCard(cards[i], summary));
    renderTotals(root, summaries, rows.length);
    header.textContent = syncStatus(ctx.state);
  } catch (error) {
    header.textContent = error.message;
  }
}

async function logWork(form, ctx) {
  const input = Object.fromEntries(new FormData(form));
  const user = ctx.state.preview ? 'Offline preview' : ctx.state.username;
  const entry = serviceEntry({ ...input, id: form.closest('article').dataset.asset }, user);
  const file = form.elements.photo.files[0];
  if (file && ctx.state.preview) throw Error('Sign in to attach a Drive photo or clear the file to log offline.');
  if (!file && !ctx.state.preview && navigator.onLine) await syncNow();
  const photo = file && await uploadPhoto(file, 'Schedule_Tasks', entry.id, ctx);
  ctx.signal?.throwIfAborted();
  if (!ctx.state.preview && user !== ctx.state.username) throw Error('Session changed. Check your account and try again.');
  appendService(entry, photo?.url);
  return photo;
}

async function submit(form, ctx) {
  const lock = form.querySelector('fieldset');
  if (lock.disabled) return;
  const article = form.closest('article');
  const message = article.querySelector('[role=status]');
  const toggle = article.querySelector('[data-toggle]');
  toggle.disabled = true;
  try {
    message.textContent = 'Saving entry…';
    const pending = logWork(form, ctx);
    lock.disabled = true;
    const photo = await pending;
    message.textContent = photo ? 'Drive photo confirmed. Entry saved on this device.' : 'Entry saved on this device.';
    form.reset();
    setFormOpen(article, false);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    lock.disabled = false;
    toggle.disabled = false;
  }
}

function setFormOpen(article, open) {
  const form = article.querySelector('form');
  form.hidden = !open;
  const button = article.querySelector('[data-toggle]');
  button.setAttribute('aria-expanded', String(!form.hidden));
  button.textContent = form.hidden ? '+ Log Service / Note' : 'Close entry';
  if (!form.hidden && !form.elements.date.value) form.elements.date.value = today();
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page ops';
  root.innerHTML = `<style>${css}</style>
    <dl class="cfo-kpi-strip">
      <div><dt>Work areas</dt><dd>—</dd></div><div><dt>Due now</dt><dd>—</dd></div>
      <div><dt>Upcoming</dt><dd>—</dd></div><div><dt>Entries</dt><dd>—</dd></div>
    </dl>
    <p class="summary" data-summary></p><div class="equipment">${assets.map(card).join('')}</div>`;
  for (const article of root.querySelectorAll('article')) {
    bindPhotoPicker(article.querySelector('[name=photo]'), ctx, article.querySelector('[role=status]'));
  }
  container.replaceChildren(root);
  root.onclick = event => {
    const toggle = event.target.closest('[data-toggle]');
    if (toggle) setFormOpen(toggle.closest('article'), toggle.getAttribute('aria-expanded') !== 'true');
  };
  root.onsubmit = event => {
    event.preventDefault();
    submit(event.target, ctx);
  };
  render(root, ctx);
  const unsubscribe = subscribe(() => render(root, ctx));
  ctx.signal.addEventListener('abort', unsubscribe, { once: true });
  return unsubscribe;
}
