import { icon } from './icons.js';
import { cameraActive } from '../core/version-check.js';
import { syncNow } from '../core/cfo-data-client.js';
import { state } from '../core/state.js';
import { farmPhotos, photoStats } from '../core/farm-photos-catalog.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { openQueCount } from '../engine/que-lifecycle-engine.js';
import { schedule } from '../engine/planting-schedule-engine.js';
import { openOrders } from '../engine/store-shipping-engine.js';
import { syncMessage } from './login-modal.js';

const stages = [
  ['ZONES & CROP BLOCKS', ['Zones', 'Crop_Blocks', 'Irrigation_Zones'], fieldData],
  ['ACTION QUE & 5-YR SCHEDULE', ['Schedule_Tasks'], taskData],
  ['CONTAINER PAR & WOOD SHOP', ['Containers_Supplies', 'Woodshop_SKUs', 'Store_Orders'], stockData],
  ['LABOR & TAX LEDGER', ['Labor_Logs', 'Finance_Ledger'], ledgerData],
  ['PHOTOS & ACCESS SETTINGS', ['Family_Users', 'App_Settings'], photoData]
];
const stalled = new Error('Sync timed out.');
let flight;

function fieldData(tables) {
  const rows = listCanonicalFarmRows(tables);
  const plants = rows.filter(row => row.category !== 'WOODSHOP');
  return { plants, zones: tables.Zones.length, ready: rows.reduce((n, row) => n + row.readyMatchQty, 0) };
}

function taskData(tables) {
  return { queue: openQueCount(tables), tasks: schedule(tables).filter(job => job.status === 'Open').length };
}

function stockData(tables) {
  const orders = openOrders(tables).map(order => order.row);
  const par = tables.Containers_Supplies.filter(row => Number.isFinite(row.par)).length;
  return { orders, par, skus: tables.Woodshop_SKUs.length };
}

function ledgerData(tables) {
  return { logs: tables.Labor_Logs.length, entries: tables.Finance_Ledger.length };
}

function photoData(tables) {
  const photos = farmPhotos(tables);
  return { photos, members: tables?.Family_Users?.length, ...photoStats(photos) };
}

function checkStage(index, tables) {
  const [name, keys, read] = stages[index];
  if (!keys.every(key => Array.isArray(tables?.[key]))) throw Error('Missing tables for ' + name);
  return read(tables);
}

export function operationalSummary(tables) {
  const data = { issues: [] };
  if (!tables) return { ...data, ...photoData() };
  for (const [index, [name]] of stages.entries()) {
    try {
      Object.assign(data, checkStage(index, tables));
    } catch (error) {
      data.issues.push(name + ' · ' + error.message);
    }
  }
  return data;
}

function modal() {
  const dialog = document.createElement('dialog');
  dialog.id = 'cfo-sync-progress-modal';
  dialog.className = 'cfo-glass-dialog';
  dialog.setAttribute('aria-labelledby', 'sync-title');
  const lines = stages.map(([label], index) => `<li><i>${index + 1}</i><span>${label}</span><b>${20 * (index + 1)}%</b></li>`);
  dialog.innerHTML = `<div class="sync-head"><h2 id="sync-title">Family sync</h2><output>0%</output></div>
    <progress class="cfo-progress-bar" aria-label="Sync progress" max="100" value="0"></progress>
    <ol>${lines.join('')}</ol><p role="status"></p>
    <div class="sync-foot"><button data-close>Hide</button><button class="primary" data-retry hidden>Retry</button></div>`;
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-retry]').onclick = runSync;
  document.body.append(dialog);
  return dialog;
}

function progress(dialog, index) {
  const percent = 20 * index;
  dialog.querySelector('progress').value = percent;
  dialog.querySelector('output').textContent = percent + '%';
  dialog.querySelectorAll('li').forEach((line, i) => {
    line.dataset.step = i < index ? 'done' : i === index ? 'active' : 'waiting';
    line.querySelector('i').innerHTML = i < index ? icon('check') : String(i + 1);
  });
}

async function deadline(work) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(stalled), 90000);
  });
  try {
    return await Promise.race([work(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function checkSession(user) {
  if (!user || user !== state.username || state.preview) throw Error('sign_in');
  if (cameraActive(state.cameraCaptureInFlight)) throw Error('busy');
}

async function advance(index, user, snapshot) {
  checkSession(user);
  const tables = snapshot ?? await syncNow();
  checkSession(user);
  if (state.syncError) throw Error(state.syncError);
  checkStage(index, tables);
  await new Promise(resolve => setTimeout(resolve, 180));
  checkSession(user);
  return tables;
}

async function step(index, context, message) {
  try {
    // Wait for a background flush before requesting the full Sheets snapshot.
    if (!index && state.syncing) await deadline(syncNow);
    return await deadline(() => advance(index, context.user, context.tables));
  } catch (error) {
    if (error !== stalled && error.name !== 'TimeoutError') throw error;
    message.textContent = 'Reconnecting once. Local changes are safe.';
    return deadline(() => advance(index, context.user));
  }
}

async function sequence(dialog) {
  const close = dialog.querySelector('[data-close]');
  const retry = dialog.querySelector('[data-retry]');
  const message = dialog.querySelector('p');
  const context = { user: state.username };
  retry.hidden = true;
  close.textContent = 'Hide';
  progress(dialog, 0);
  try {
    for (const [index] of stages.entries()) {
      message.textContent = index ? 'Checking synced records…' : 'Saving local changes and loading family records…';
      context.tables = await step(index, context, message);
      progress(dialog, index + 1);
    }
    message.textContent = 'Sync complete. All five groups checked.';
    close.textContent = 'Done';
  } catch (error) {
    message.textContent = (error === stalled ? error.message : syncMessage(error.message)) + ' Local data retained.';
    retry.hidden = false;
    close.textContent = 'Close';
  }
}

export function runSync() {
  const dialog = document.getElementById('cfo-sync-progress-modal') ?? modal();
  if (!dialog.open) dialog.showModal();
  flight ??= sequence(dialog).finally(() => { flight = null; });
  return flight;
}
