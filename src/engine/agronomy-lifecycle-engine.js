import { getSnapshot, syncNow, upsertRow } from '../core/cfo-data-client.js';
import { productionCatalog } from '../core/agronomy-production-catalog.js';
import { landscapeCatalog } from '../core/agronomy-landscape-catalog.js';

export const plants = [...productionCatalog, ...landscapeCatalog];
const byId = new Map(plants.map(plant => [plant.id, plant]));
const key = 'agronomy_logs_json';
const dayMs = 86400000;
const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' });
export const today = () => local.format(new Date());

export function quantity(category) {
  return plants.filter(plant => plant.category === category).reduce((sum, plant) => sum + plant.qty, 0);
}

export function plantGuide(blockId) {
  return blockId === 'ORNAMENTAL' ? landscapeCatalog : [byId.get(blockId)].filter(Boolean);
}

export function timeline(plant) {
  if (plant.category === 'LANDSCAPE') return `${plant.monthsToEstablish} mo to establish · ${plant.bloomWindow}`;
  const first = plant.monthsToFirstHarvest;
  const full = plant.monthsToFullYield;
  const span = first === full ? `${first} mo / ${first / 12} yrs to cut` : `First ${first} mo · Full ${full} mo`;
  return span + ' · ' + plant.harvestWindow;
}

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function dateValue(day) {
  const value = new Date(day + 'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(+value) || iso(value) !== day) throw Error('Enter a valid date.');
  return value;
}

export function weekOf(day) {
  const date = dateValue(day);
  const start = new Date(+date - (date.getUTCDay() + 6) % 7 * dayMs);
  return { start: iso(start), end: iso(new Date(+start + 6 * dayMs)) };
}

function plusMonths(day, months) {
  const date = dateValue(day);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0));
  last.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()));
  return last;
}

function harvestAfter(plant, planted, age) {
  const eligible = plusMonths(planted, age);
  const month = eligible.getUTCMonth() + 1;
  if (plant.harvestMonths.includes(month)) return eligible;
  const wait = Math.min(...plant.harvestMonths.map(next => (next - month + 12) % 12));
  return new Date(Date.UTC(eligible.getUTCFullYear(), month - 1 + wait, 1));
}

export function countdown(plant, planted, day = today()) {
  if (!planted) return 'Set the planting date to start tracking.';
  const landscape = plant.category === 'LANDSCAPE';
  const target = landscape ? plusMonths(planted, plant.monthsToEstablish)
    : harvestAfter(plant, planted, plant.monthsToFirstHarvest);
  const label = landscape ? 'Establishment' : 'First harvest';
  const days = Math.round((target - dateValue(day)) / dayMs);
  const time = days > 0 ? days + ' days left' : days === 0 ? 'Today' : 'Milestone reached';
  const full = !landscape && plant.monthsToFullYield > plant.monthsToFirstHarvest
    ? ' · Full yield ' + iso(harvestAfter(plant, planted, plant.monthsToFullYield)) : '';
  return `${label} ${iso(target)} · ${time}${full}`;
}

export function phStatus(plant, input) {
  const ph = Number(input);
  if (!String(input ?? '').trim() || !Number.isFinite(ph) || ph < 0 || ph > 14) throw Error('Enter pH from 0 to 14.');
  const high = ph > plant.phMax;
  const low = ph < plant.phMin;
  if (!high && !low) return { ph, inRange: true, message: '🟢 IN RANGE · Hold sulfur and lime.' };
  const delta = Math.abs(ph - (high ? plant.phMax : plant.phMin)).toFixed(2);
  const correction = high ? 'elemental sulfur to lower pH' : 'agricultural lime to raise pH';
  const container = plant.zoneId === 'GH_30X84' || plant.id === 'TROPICAL';
  const check = container ? 'Test media and irrigation alkalinity first. Use only a container-specific recommendation.'
    : 'Confirm with a soil test. Use the lab rate for this bed and retest in several months before repeating.';
  const direction = high ? 'above' : 'below';
  return {
    ph, inRange: false,
    message: `🔴 OUT OF RANGE · ${delta} ${direction} target. Apply ${correction} only if indicated. ${check}`
  };
}

function season(plant, month) {
  const plan = plant.weeklyFertilityPlan;
  if (plant.zoneId === 'GH_30X84' && plant.harvestMonths.includes(month)) {
    return 'Check fruit maturity and media salts indoors. Keep above 38°F and reduce irrigation in low light.';
  }
  if (plant.id === 'TROPICAL' && (month <= 3 || month >= 10)) return 'Shelter pots indoors and monitor moisture and mites.';
  if (plant.harvestMonths?.includes(month)) return 'Harvest window · ' + plant.processSteps[5].task;
  if (plant.category === 'PRODUCTION' && month > Math.max(...plant.harvestMonths) && month < 11) {
    return plan.postHarvestRecovery;
  }
  if (month <= 2 || month >= 11) return plan.winter;
  if (plant.zoneId === 'GH_30X84' && month >= 9) return plan.fruitSetFill;
  if (month <= 4) return plan.earlySpringBudbreak;
  if (month <= 8) return plan.fruitSetFill;
  return plan.postHarvestRecovery;
}

export function weekTask(plant, day, history) {
  const plan = plant.weeklyFertilityPlan;
  const week = weekOf(day);
  const month = Number(day.slice(5, 7));
  const reviews = plan.reviewDates.map(date => day.slice(0, 5) + date);
  const due = reviews.find(date => date >= week.start && date <= week.end);
  const applied = history.find(log => log.type === 'feed' && log.date >= week.start && log.date <= week.end);
  const closed = day.slice(5) >= plan.nitrogenCutoff || month < 3;
  const task = season(plant, month);
  let action = 'No feed scheduled. Check moisture and emitter flow.';
  if (due && !closed) action = `Review ${due} · ${plan.npk}. ${plan.activeGrowthWeekly}`;
  if (closed) action = 'Hold nitrogen. Check mulch and root-zone moisture.';
  if (applied) action = `Applied ${applied.date} · ${applied.product} · ${applied.rate}. Check before repeating.`;
  return { action, task, due: Boolean(due && !closed && !applied) };
}

export function calendarWeeks(plant, month, history) {
  const start = dateValue(month + '-01');
  const weeks = [];
  for (let date = start; iso(date).startsWith(month);) {
    const day = iso(date);
    const { start: monday, end } = weekOf(day);
    const action = weekTask(plant, day, history);
    weeks.push({ monday, end, ...action });
    date = new Date(+dateValue(end) + dayMs);
  }
  return weeks;
}

function textField(value, label, limit) {
  const text = String(value ?? '').trim();
  if (!text || text.length > limit) throw Error('Enter ' + label + ' (up to ' + limit + ' characters).');
  return text;
}

function entry(input, user) {
  const plant = byId.get(input.id);
  if (!plant) throw Error('Choose a catalog plant.');
  const date = iso(dateValue(input.date));
  if (date > today() || date < '1900-01-01') throw Error('Choose a date between 1900 and today.');
  const base = { id: plant.id, type: input.type, date, user: textField(user, 'a family member', 80) };
  if (input.type === 'plant') return base;
  if (input.type === 'ph') return { ...base, ph: phStatus(plant, input.ph).ph };
  if (input.type === 'feed') {
    return { ...base, product: textField(input.product, 'product / N-P-K', 80), rate: textField(input.rate, 'rate and units', 60) };
  }
  if (input.type !== 'step' || !Number.isInteger(input.step) || !plant.processSteps[input.step]) {
    throw Error('Choose a valid process step.');
  }
  if (typeof input.done !== 'boolean') throw Error('Invalid process status.');
  return { ...base, step: input.step, done: input.done };
}

export function readLogs(snapshot) {
  const raw = snapshot.App_Settings.find(setting => setting.key === key)?.value;
  if (raw == null || raw === '') return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error('Invalid agronomy log. Check Sheets before recording.');
  return rows.map(row => entry(row, row.user));
}

export function historyFor(rows, id) {
  return rows.filter(row => row.id === id).sort((a, b) => b.date.localeCompare(a.date));
}

export async function syncAgronomy() {
  if (!getSnapshot()) throw Error('Open a family session first.');
  await syncNow();
}

export function record(input, user) {
  const snapshot = getSnapshot();
  if (!snapshot) throw Error('Open a family session first.');
  const next = entry(input, user);
  const logs = readLogs(snapshot);
  const matches = row => row.id === next.id && row.type === next.type && row.step === next.step;
  const replace = ['plant', 'step'].includes(next.type);
  const value = JSON.stringify([next, ...logs.filter(row => !replace || !matches(row))]);
  if (value.length > 49000) throw Error('Agronomy log nearly fills the Sheets cell. Archive it before adding more.');
  upsertRow('App_Settings', { key, value });
}
