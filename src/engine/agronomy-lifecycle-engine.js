import { getSnapshot, syncNow, upsertRow } from '../core/cfo-data-client.js';
import { productionCatalog } from '../core/agronomy-production-catalog.js';
import { landscapeCatalog } from '../core/agronomy-landscape-catalog.js';
import { capacityNote, resolveZone } from '../core/zone-code-registry.js';

const groups = {
  FAST: /^27\.(LS-|CT-NW1|CIT-GH|PH-POOL)/, TREES: /^\d\d\.CT-/, LANDSCAPE: /^27\.LS-/,
  BERRIES: /^27\.BR-/, FRUIT: /^(28\.OR-|27\.CH-)/, CITRUS: /^27\.CIT-/
};

export const quickFilters = {
  FAST: '⚡ 2027 Fast Wave 1 (990+ ready)', TREES: '🌲 27.CT–31.CT (4,000)', LANDSCAPE: '🌸 27.LS Landscape (190)',
  BERRIES: '🫐 27.BR Berries (1,508)', FRUIT: '🍑 28.OR & 27.CH Fruit (535)', CITRUS: '🍋 27.CIT Citrus (60)'
};

export function matchesGroup(plant, group) {
  return group === 'WEEK' || group === plant.category || Boolean(groups[group]?.test(plant.blockCode));
}

function placed(plant) {
  const area = resolveZone(plant.blockCode)?.areas[0];
  if (!area || area.zoneId !== plant.zoneId) throw Error('Unmapped planting lot ' + plant.blockCode);
  return { ...plant, area, badge: plant.blockCode + ' · ' + plant.qty.toLocaleString('en-US'), year: area.year };
}

export const plants = [...productionCatalog, ...landscapeCatalog].map(placed);

export function placement(plant, snapshot) {
  return [plant.whereToPlant, plant.rowLayout, capacityNote(plant.area, snapshot)].filter(Boolean).join(' ');
}
const byId = new Map(plants.map(plant => [plant.id, plant]));
export const plantById = id => byId.get(id);
const key = 'agronomy_logs_json';
const dayMs = 86400000;
const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' });
export const today = () => local.format(new Date());

export function quantity(category) {
  return plants.filter(plant => plant.category === category).reduce((sum, plant) => sum + plant.qty, 0);
}

export function plantGuide(blockId) {
  return plants.filter(plant => [plant.id, plant.counterId, plant.area.blockId, plant.blockCode].includes(blockId));
}

export function targetRange(plant) {
  return plant.phMin.toFixed(1) + '–' + plant.phMax.toFixed(1);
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
  const correction = high ? 'TOO HIGH — APPLY ELEMENTAL SULFUR' : 'TOO LOW — APPLY AG LIME';
  const container = plant.zoneId === 'GH_30X84';
  const check = container ? 'Test media and irrigation alkalinity first. Use a container-specific rate.'
    : 'Confirm with a lab soil test and use its rate. Retest before repeating.';
  return { ph, inRange: false, message: '🔴 ' + correction + ' only if recommended. ' + check };
}

function season(plant, month) {
  if (plant.zoneId === 'GH_30X84' && (month <= 3 || month >= 11)) return 'winter';
  if (month <= 2 || month >= 11) return 'winter';
  if (month <= 4) return 'spring';
  if (plant.harvestMonths?.length && month > Math.max(...plant.harvestMonths)) return 'recovery';
  if (month >= 9 && !plant.harvestMonths?.length) return 'recovery';
  if (month === 5 && !plant.harvestMonths?.includes(month)) return 'active';
  return 'fill';
}

export function programFor(plant, id) {
  return plant.weeklyFertilityPlan.find(stage => stage.id === id);
}

export function weekTask(plant, day, history) {
  const active = programFor(plant, 'active');
  const week = weekOf(day);
  const month = Number(day.slice(5, 7));
  const reviews = active.reviewDates.map(date => day.slice(0, 5) + date);
  const due = reviews.find(date => date >= week.start && date <= week.end);
  const applied = history.find(log => log.type === 'feed' && log.date >= week.start && log.date <= week.end);
  const stage = season(plant, month);
  const closed = stage === 'winter' || day.slice(5) >= programFor(plant, 'cutoff').date;
  const task = plant.harvestMonths?.includes(month) ? 'Harvest window · ' + plant.processSteps[5].task
    : programFor(plant, stage).task;
  let action = 'No feed scheduled. Check moisture and emitter flow.';
  if (due && !closed) action = `Review ${due} · ${active.npk}. ${active.task}`;
  if (closed) action = 'Hold nitrogen. Check root-zone moisture.';
  if (applied) action = `Applied ${applied.date} · ${applied.product} · ${applied.rate}. Check before repeating.`;
  const programs = new Set([stage]);
  if (closed) programs.add('cutoff');
  else if (due) programs.add('active');
  return { programs, action, task, due: Boolean(due && !closed && !applied) };
}

export function plantReport(plant, logs, day) {
  const history = historyFor(logs, plant.id);
  const latest = history.find(row => row.type === 'ph');
  const planted = history.find(row => row.type === 'plant')?.date;
  const ph = latest && phStatus(plant, latest.ph);
  return { history, planted, ph, week: weekTask(plant, day, history) };
}

export function calendarWeeks(plant, month, history, current = today()) {
  const start = dateValue(month + '-01');
  const weeks = [];
  for (let date = start; iso(date).startsWith(month);) {
    const day = iso(date);
    const { start: monday, end } = weekOf(day);
    const isCurrent = current >= day && current <= end && current.startsWith(month);
    const action = weekTask(plant, isCurrent ? current : day, history);
    weeks.push({ monday, end, isCurrent, ...action });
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
  const plant = plantById(input.id);
  if (!plant) throw Error('Choose a catalog plant.');
  const date = iso(dateValue(input.date));
  if (date > today() || date < '1900-01-01') throw Error('Choose a date between 1900 and today.');
  const base = { id: plant.id, type: input.type, date, user: textField(user, 'a family member', 80) };
  if (input.type === 'plant') return base;
  if (input.type === 'ph') return { ...base, ph: phStatus(plant, input.ph).ph };
  if (input.type === 'feed') {
    return {
      ...base, member: textField(input.member ?? user, 'the family member who applied it', 80),
      product: textField(input.product, 'product / N-P-K', 80), rate: textField(input.rate, 'rate and units', 60)
    };
  }
  if (input.type !== 'step' || !Number.isInteger(input.step) || !plant.processSteps[input.step]) {
    throw Error('Choose a valid process step.');
  }
  if (typeof input.done !== 'boolean') throw Error('Invalid process status.');
  return { ...base, step: input.step, done: input.done };
}

// Preserve retired grouping IDs in Sheets without attributing a zone-wide log to a new lot.
const retired = new Set(['TREES_N', 'TREES_S', 'ORNAMENTAL', 'TROPICAL', 'POLLINATOR']);
for (const plant of plants) {
  if (!byId.has(plant.counterId)) retired.add(plant.counterId);
}

export function retiredPlantId(id) {
  return retired.has(id);
}

export function readLogs(snapshot) {
  const raw = snapshot.App_Settings.find(setting => setting.key === key)?.value;
  if (raw == null || raw === '') return [];
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error('Invalid agronomy log. Check Sheets before recording.');
  return rows.map(row => retiredPlantId(row.id) ? row : entry(row, row.user));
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
  if (next.type === 'feed' && !snapshot.Family_Users.some(person => person.username === next.member)) {
    throw Error('Choose the family member who applied this feed.');
  }
  const logs = readLogs(snapshot);
  const matches = row => row.id === next.id && row.type === next.type && row.step === next.step;
  const replace = ['plant', 'step'].includes(next.type);
  const value = JSON.stringify([next, ...logs.filter(row => !replace || !matches(row))]);
  if (value.length > 49000) throw Error('Agronomy log nearly fills the Sheets cell. Archive it before adding more.');
  upsertRow('App_Settings', { key, value });
}
