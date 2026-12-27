import { requireCapability } from '../core/family-auth.js';
import { getSnapshot } from '../core/cfo-data-client.js';
import { readFarmSetting } from '../core/block-owner-resolver.js';
import { plants, readLogs, historyFor, weekTask, targetRange } from './agronomy-lifecycle-engine.js';
import { listCanonicalFarmRows, farmKey } from './canonical-farm-row.js';
import { linerCounts, pipeline, today } from './inventory-par-engine.js';
import { createQueItem, refreshQue } from './que-lifecycle-engine.js';
import { schedule } from './planting-schedule-engine.js';
import { openOrders } from './store-shipping-engine.js';

const endpoint = 'https://api.open-meteo.com/v1/forecast?latitude=36.0225&longitude=-94.6088'
  + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  + '&temperature_unit=fahrenheit&timezone=America%2FChicago&past_days=7&forecast_days=7';
const cacheKey = 'cfo.weather.westville.daily.v1';
const catalog = new Map(plants.map(plant => [plant.id, plant]));
const conifer = /^(27|28|29|30|31)\.CT-/;
let flight;

export function dailyGdd(highF, lowF) {
  if (!Number.isFinite(highF) || !Number.isFinite(lowF) || lowF > highF) throw Error('Invalid daily temperatures.');
  return Math.max(0, ((highF + lowF) - 50) / 2);
}

function offset(day, delta) {
  const time = Date.parse(day + 'T00:00:00Z');
  return new Date(time + delta * 86400000).toISOString().slice(0, 10);
}

function decode({ daily, daily_units: units }, anchor) {
  if (units && units.temperature_2m_max !== '°F') throw Error('Expected Fahrenheit.');
  if (!Array.isArray(daily?.time) || daily.time.length !== 14) throw Error('Incomplete weather series.');
  return daily.time.map((date, index) => {
    if (date !== offset(anchor, index - 7)) throw Error('Unexpected forecast dates.');
    const high = daily.temperature_2m_max[index];
    const low = daily.temperature_2m_min[index];
    const rain = daily.precipitation_probability_max?.[index];
    return { date, high, low, rain: Number.isFinite(rain) ? rain : null, gdd: dailyGdd(high, low) };
  });
}

function accumulated(rows) {
  let cumulative = 0;
  return rows.map(row => {
    cumulative += row.gdd;
    return { ...row, cumulative };
  });
}

function report(entry, day, status) {
  const days = decode(entry.data, entry.anchor);
  const recent = accumulated(days.filter(row => row.date < day && row.date >= offset(day, -7)));
  const forecast = accumulated(days.filter(row => row.date >= day && row.date < offset(day, 7)));
  return { recent, forecast, saved: entry.saved, status };
}

function fallback(day, error) {
  let status = 'Weather unavailable · ' + error.message;
  try {
    const entry = JSON.parse(localStorage.getItem(cacheKey));
    if (entry) return report(entry, day, 'Offline forecast · cached');
  } catch (reason) {
    status += ' · Cache unavailable (' + reason.message + ')';
  }
  return { recent: [], forecast: [], status };
}

async function load(day) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1450);
  try {
    const response = await fetch(endpoint, { signal: controller.signal, cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (response.status !== 200) throw Error('Open-Meteo HTTP ' + response.status);
    const entry = { anchor: day, data: await response.json(), saved: new Date().toISOString() };
    const result = report(entry, day, 'Live forecast');
    try {
      localStorage.setItem(cacheKey, JSON.stringify(entry));
    } catch (error) {
      result.status += ' · Could not cache (' + error.message + ')';
    }
    return result;
  } catch (error) {
    return fallback(day, error);
  } finally {
    clearTimeout(timer);
  }
}

export function westvilleWeather() {
  if (!flight) flight = load(today()).finally(() => { flight = null; });
  return flight;
}

function action(row, title, notes, priority, kind = 'HOLD', qty = 1) {
  return { source: farmKey(row), block: row.blockCode, name: row.name, title, notes, priority, kind, qty };
}

function harvestBlocks(tables, day) {
  const month = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const window = new Set([day, offset(day, 6)].map(date => month.format(new Date(date))));
  const planned = schedule(tables).filter(job => job.harvestJob && job.status === 'Open');
  return new Set(planned.filter(job => window.has(job.month + ' ' + job.year)).map(job => job.blockCode));
}

function outbound(tables, row, day, orders) {
  const last = offset(day, 6);
  const current = date => !date || (date >= day && date <= last);
  const booked = orders.some(({ info, row: order }) => order.sku_id === 'RESERVE-TREES'
    && (!info.blockCode || info.blockCode === row.blockCode) && current(info.dropDate));
  if (booked) return true;
  return tables.Schedule_Tasks.some(task => {
    if (/^(done|closed|cancelled|completed)$/i.test(task.status) || !current(task.due_on)) return false;
    if (/^PLAN_\d{4}_HARVEST$/.test(task.id) && !task.due_on) return false;
    const label = [task.title, task.id, task.notes].join(' ');
    if (!/(?:^|[^a-z])(cut|harvest|outbound)(?:$|[^a-z])/i.test(label)) return false;
    const explicit = task.blockCode || label.match(/\d\d\.CT-[A-Z0-9]+/i)?.[0]?.toUpperCase();
    if (explicit) return explicit === row.blockCode;
    if (!task.zone_id) return /tree|conifer|christmas/i.test(label);
    return [row.blockCode, catalog.get(row.itemCode)?.zoneId].includes(task.zone_id);
  });
}

function heatRisk(forecast, target, required) {
  const hot = forecast.findLast(row => row.high >= 92);
  if (!hot) return '';
  const base = hot.date + ' · ' + hot.high + '°F';
  if (!target || !(required > 0)) return base + ' · Recovery date or GDD threshold unset.';
  const recovery = forecast.filter(row => row.date > hot.date && row.date < target);
  const total = recovery.reduce((sum, row) => sum + row.gdd, 0);
  if (total >= required && forecast.at(-1).date >= offset(target, -1)) return '';
  return base + ' · Forecast recovery ' + total.toFixed(1) + ' of ' + required + ' GDD before ' + target;
}

function weatherActions(rows, tables, forecast, day, options) {
  const actions = [];
  const cold = forecast.filter(date => date.low <= 38).sort((a, b) => a.low - b.low)[0];
  const citrus = rows.find(row => row.blockCode === '27.CIT-GH');
  if (cold && citrus) {
    const label = '❄️ FREEZE GUARD — ROLL 60 CITRUS INTO 30×84 GH';
    actions.push(action(citrus, label, cold.date + ' · Low ' + cold.low + '°F · All citrus lots', 0, 'HOLD', 60));
  }
  const planned = harvestBlocks(tables, day);
  const orders = openOrders(tables);
  const heat = heatRisk(forecast, options.target, options.required);
  for (const row of rows.filter(item => conifer.test(item.blockCode))) {
    const load = planned.has(row.blockCode) || outbound(tables, row, day, orders) ? 'Scheduled cut or harvest' : '';
    const detail = [load, heat].filter(Boolean).join(' · ');
    if (detail) actions.push(action(row, '🛑 DO NOT SHEAR — OUTBOUND / HEAT STRESS CONFLICT', detail, 1));
  }
  return actions;
}

function fertility(rows, tables, day) {
  const logs = readLogs(tables);
  const actions = [];
  const cutoff = new Map();
  for (const row of rows) {
    const plant = catalog.get(row.itemCode);
    if (!plant) continue;
    if (['HIGH_ADD_SULFUR', 'LOW_ADD_LIME'].includes(row.phStatus)) {
      actions.push(action(row, 'Soil pH hold', 'Reading ' + row.soilPh + ' · Target ' + targetRange(plant), 2));
    }
    const week = weekTask(plant, day, historyFor(logs, plant.id));
    if (week.programs.has('cutoff')) {
      const group = cutoff.get(row.blockCode) ?? [];
      group.push({ row, notes: week.action });
      cutoff.set(row.blockCode, group);
    }
    if (week.due) actions.push(action(row, 'Weekly fertility review', week.action, 5, 'REQUEST'));
  }
  for (const group of cutoff.values()) {
    const { row, notes } = group[0];
    const hold = action(row, 'Fertility hold', notes, 4);
    if (group.length > 1) {
      hold.name = 'Block review';
      hold.notes = group.map(item => item.row.name).join(', ') + ' · Hold nitrogen. Check block logs before feeding.';
    }
    actions.push(hold);
  }
  return actions;
}

function moves(rows, tables) {
  const actions = [];
  for (const row of rows) {
    if (!/^(27\.BR-|27\.CIT-GH)/.test(row.blockCode)) continue;
    if (!tables.Crop_Blocks.some(crop => crop.id === row.itemCode)) continue;
    const counts = linerCounts(tables, row.itemCode);
    const stage = counts.findIndex((qty, index) => qty > 0 && index < pipeline.length - 1);
    const berry = row.blockCode.startsWith('27.BR-');
    if (stage < 0 && (!berry || row.readyMatchQty <= 0)) continue;
    const qty = stage < 0 ? row.readyMatchQty : counts[stage];
    const task = stage < 0 ? 'ready matches · Review consolidation for stand'
      : pipeline[stage] + ' → ' + pipeline[stage + 1] + ' · Check roots and container stock first';
    const notes = (berry ? '27.BR-1B' : '30×84 GH') + ' · ' + qty + ' ' + task;
    actions.push(action(row, 'Smart Consolidation / Pot-Up Move', notes, 3, 'REQUEST', qty));
  }
  return actions;
}

function existing(items, task) {
  return items.find(item => !item.completedAt && item.source === task.source
    && (item.reason === task.title || (task.title === 'Soil pH hold' && item.trigger === 'soil:' + task.source)));
}

export function fieldActions(tables, weather, options = {}, day = today()) {
  const rows = listCanonicalFarmRows(tables);
  const items = readFarmSetting(tables, 'cfo_que_items_json', []);
  const actions = weatherActions(rows, tables, weather.forecast, day, options);
  actions.push(...fertility(rows, tables, day), ...moves(rows, tables));
  return actions.sort((a, b) => a.priority - b.priority).map(task => ({ ...task, queued: Boolean(existing(items, task)) }));
}

export function dispatchFieldAction(task, state) {
  requireCapability(state.username, 'view_que');
  requireCapability(state.username, 'create_request');
  if (task.title === 'Soil pH hold') {
    if (state.syncing) throw Error('Wait for Sheets to finish syncing.');
    const { cards } = refreshQue(state);
    if (!existing(cards, task)) throw Error('Review the latest pH reading in Que.');
    return;
  }
  const items = readFarmSetting(getSnapshot(), 'cfo_que_items_json', []);
  if (existing(items, task)) return;
  const { kind, source, notes, title, qty } = task;
  createQueItem({ kind, source, notes, reason: title, request_qty: qty }, state);
}
