import { canopyHistory, fieldRecords, labSamples, predictBlockHoldAndYieldRisk, scoreLine } from './plant-vision-ml-engine.js';
import { shearJobs, shearLine } from './shear-state-engine.js';
import { shoppingList } from '../core/homestead-master-bom.js';
import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';
import { canAccess, isManager, savedLogin, validateEndpoint } from '../core/family-auth.js';
import { monthlyRoadmap, roadmapDone } from '../core/monthly-ops-roadmap.js';
import { summarizeMulchByBlockAndPhase } from '../core/mulch-calculator-engine.js';
import { listCanonicalFarmRows } from './canonical-farm-row.js';
import { computeGddGrowthVelocity, fieldDate } from './gdd-growth-disease-engine.js';
import { profitSnapshot } from './plant-profitability-engine.js';
import { selfFundingPlan } from './self-funding-phase-engine.js';

const memoryKey = 'cfo_farm_brain_memory_json';
const privateTerms = /household|\bbank(?:ing)?\b|account number|routing number|catchup|pass(?:word|phrase|code)|api[_ ]?key|vault pin/i;
const avg = values => values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const fmt = n => number.format(n);
const words = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function farmTables(state, financial) {
  const source = state.snapshot ?? (state.App_Settings || state.Crop_Blocks ? state : getSnapshot());
  if (!source) throw Error('Open a farm session first.');
  const data = { Crop_Blocks: source.Crop_Blocks ?? [], App_Settings: source.App_Settings ?? [] };
  if (financial) {
    data.Finance_Ledger = source.Finance_Ledger ?? [];
    data.Store_Orders = source.Store_Orders ?? [];
  }
  return data;
}

function observations(records) {
  const readings = new Map();
  for (const record of records) {
    const key = JSON.stringify([record.itemCode, record.tagId || '']);
    if (!readings.has(key)) readings.set(key, []);
    readings.get(key).push(record);
  }
  const speeds = [];
  for (const series of readings.values()) {
    const ordered = series.sort((a, b) => a.date.localeCompare(b.date));
    speeds.push(...computeGddGrowthVelocity(ordered).filter(r => Number.isFinite(r.inchesPer100Gdd)));
  }
  return speeds.sort((a, b) => a.date.localeCompare(b.date));
}

function growthCurves(rows, records) {
  const speeds = observations(records);
  const curves = rows.map(({ itemCode, cropGroup, name }) => {
    const values = speeds.filter(r => r.itemCode === itemCode).map(r => r.inchesPer100Gdd);
    return { itemCode, cropGroup, name, intervals: values.length, avgInchesPer100Gdd: avg(values), latest: values.at(-1) };
  }).filter(r => r.intervals);
  const groups = [...new Set(curves.map(r => r.cropGroup))].map(cropGroup => {
    const members = curves.filter(r => r.cropGroup === cropGroup);
    return { cropGroup, avgInchesPer100Gdd: avg(members.map(r => r.avgInchesPer100Gdd)) };
  });
  for (const curve of curves) {
    const peers = curves.filter(c => c.cropGroup === curve.cropGroup && c !== curve);
    const prior = speeds.filter(r => r.itemCode === curve.itemCode).slice(0, -1);
    curve.baseline = peers.length ? avg(peers.map(c => c.avgInchesPer100Gdd)) : avg(prior.map(r => r.inchesPer100Gdd));
    curve.basis = peers.length ? 'peer average' : 'prior average';
    const current = peers.length ? curve.avgInchesPer100Gdd : curve.latest;
    curve.slow = curve.baseline > 0 && current < curve.baseline * 0.7;
  }
  return { curves, groups, pending: records.filter(r => r.cumulativeGdd == null).length };
}

function cultivar(row) {
  const { itemCode, name, blockCode, cropGroup, phaseStage, plantingType, pickedUpQty, plantedQty, maxGoalQty } = row;
  const { cuttingsToHarvest, linersToStick, waitingToPlant, buyBalance, remainingForMax } = row.progressPlan;
  const status = !remainingForMax ? 'COMPLETE_FULL_QTY' : buyBalance ? 'BUY_REMAINING_BALANCE' : 'PROPAGATE';
  return { itemCode, name, blockCode, cropGroup, phaseStage, plantingType, pickedUpQty, plantedQty, maxGoalQty,
    cuttingsToHarvest, linersToStick, waitingToPlant, buyBalance, status, mulch: row.mulchVol,
    trellis: row.trellisSpec || row.hedgeSpec, poly: row.polyLateralSize, emitter: row.emitterSpec, ph: row.soilPh };
}

function healthMemory(data, catalog) {
  return fieldRecords(data, 'cfo_disease_scout_json').map(report => {
    const { itemCode, date, issueType, severity, closed, treatmentCost } = report;
    const name = catalog.find(r => r.itemCode === itemCode)?.name ?? itemCode;
    return { name, itemCode, date, issueType, severity, closed, treatmentCost };
  });
}

function recurringIssues(reports) {
  const groups = new Map();
  for (const { name, itemCode, issueType, closed, treatmentCost } of reports) {
    const key = JSON.stringify([itemCode, issueType]);
    const summary = groups.get(key) ?? { itemCode, name, issueType, reports: 0, closed: 0, cost: 0 };
    summary.reports++;
    if (closed) summary.closed++;
    summary.cost += Number(treatmentCost) || 0;
    groups.set(key, summary);
  }
  return [...groups.values()].filter(r => r.reports > 1).sort((a, b) => b.reports - a.reports);
}

export function patternLine(r) {
  return r.name + ' · ' + r.issueType + ' · ' + r.reports + ' reports, ' + r.closed + ' closed · $' + fmt(r.cost) + ' spent';
}

function hardware(data) {
  return shoppingList(data).rows.filter(row => row.system === 'TRELLIS_SYSTEM')
    .map(({ name, qtyBought, qtyNeeded, unit, remaining }) => ({ name, qtyBought, qtyNeeded, unit, remaining }));
}

export function buildFarmBrainSnapshot(state = {}) {
  const financial = Boolean(state.username && canAccess(state.username, 'view_tax_vault'));
  const data = farmTables(state, financial);
  const rows = listCanonicalFarmRows(data).filter(row => row.plantingType !== 'WOODSHOP');
  const catalog = rows.map(cultivar);
  const readings = fieldRecords(data, 'cfo_quarterly_growth_json');
  const growth = growthCurves(rows, readings);
  const health = healthMemory(data, catalog);
  const done = roadmapDone(data);
  const { byPhase, byBlock } = summarizeMulchByBlockAndPhase(rows);
  const ranking = financial ? profitSnapshot(data).groups.filter(g => Number.isFinite(g.profitPerLaborHour))
    .sort((a, b) => b.profitPerLaborHour - a.profitPerLaborHour) : [];
  return {
    labs: labSamples(data), shears: shearJobs(data), vision: visionMemory(data, rows, readings),
    catalog, growth, done, byPhase, byBlock, hardware: hardware(data), health, ranking, financial,
    cuttings: catalog.filter(c => c.cuttingsToHarvest > 0),
    complete: catalog.filter(c => c.status === 'COMPLETE_FULL_QTY'),
    buy: catalog.filter(c => c.buyBalance > 0),
    patterns: recurringIssues(health), alerts: health.filter(r => r.severity === 'ACTION' && !r.closed),
    resolved: health.filter(r => r.closed),
    lessons: fieldRecords(data, memoryKey).filter(r => r?.lesson && !privateTerms.test(r.lesson)),
    stages: financial ? selfFundingPlan(data).stages : []
  };
}

function matchPlant(query, catalog) {
  const contains = word => (' ' + query + ' ').includes(' ' + word + ' ');
  const exact = catalog.find(c => contains(words(c.name)) || contains(words(c.itemCode)));
  if (exact) return exact;
  const partial = catalog.filter(c => {
    const short = words(c.name).replace(words(c.cropGroup), '').trim().replace(/ (apple|bush|tree|pear|grape)$/, '');
    return short.length >= 3 && contains(short);
  });
  return partial.length === 1 ? partial[0] : null;
}

function volume(total, key) {
  return fmt(total[key + 'CuFt']) + ' cu ft / ' + fmt(total[key + 'CuYd']) + ' cu yd';
}

function mulchLines(label, total) {
  if (total.ringCuFt === total.stripCuFt) {
    return [label + ' · On site ' + volume(total, 'pickedUp') + ' · Full ' + volume(total, 'maxGoal')];
  }
  return ['Ring', 'Strip'].map(key => label + (key === 'Ring' ? ' · 3.5′ rings' : ' · 3′ strips')
    + ' · On site ' + volume(total, 'pickedUp' + key) + ' · Full ' + volume(total, key.toLowerCase()));
}

function mulchQuery(q, data, plant) {
  if (plant) return mulchLines(plant.name, plant.mulch);
  const wave = /wave (one|two|three|four|five|[1-5])\b/.exec(q)?.[1];
  const n = Number(wave) || ['','one','two','three','four','five'].indexOf(wave);
  if (n === 1 && !/conifer|christmas|nw1/.test(q)) return mulchLines('Wave 1 · Production', data.byPhase['PRODUCTION:1']);
  if (n > 0) {
    const blocks = Object.keys(data.byBlock).filter(key => key.startsWith(26 + n + '.CT-'));
    return blocks.flatMap(key => mulchLines(key, data.byBlock[key]));
  }
  const stage = /phase ([0-4])/.exec(q)?.[1];
  return Object.entries(data.byPhase).filter(([key]) => !stage || key.endsWith(':' + stage))
    .flatMap(([key, total]) => mulchLines(key.replace(':', ' · Phase '), total));
}

function gap(c) {
  if (c.buyBalance) return c.name + ' · Buy ' + c.buyBalance + ' remaining. Purchase only.';
  if (!c.cuttingsToHarvest) return c.name + ' · Full quantity received. No cuttings needed.';
  return c.name + ' · ' + c.cuttingsToHarvest + ' cuttings (1.10×) · Stick ' + c.linersToStick + ' (1.05×)';
}

function healthLine(report) {
  const cost = report.treatmentCost ? ' · $' + fmt(report.treatmentCost) + ' treatment' : '';
  return report.name + ' · ' + report.issueType + ' · ' + (report.closed ? 'Closed ' + report.closed : report.severity) + cost;
}

export function growthLine(curve) {
  const rate = fmt(curve.avgInchesPer100Gdd) + ' in / 100 GDD · Latest ' + fmt(curve.latest);
  const basis = curve.baseline == null ? 'awaiting baseline' : curve.basis + ' ' + fmt(curve.baseline);
  return curve.name + ' · ' + rate + ' · ' + basis + (curve.slow ? ' · Below 70%. Check pH, drip and fertility.' : '');
}

function monthPlan(q, done) {
  const today = fieldDate();
  const year = q.match(/\b(202[789]|203[01])\b/)?.[1] ?? Math.max(2027, Math.min(2031, Number(today.slice(0, 4))));
  const index = monthlyRoadmap[year].findIndex(m => q.split(' ').some(w => w.length >= 3 && m.name.toLowerCase().startsWith(w)));
  const fallback = today < '2027' ? 0 : Number(today.slice(5, 7)) - 1;
  const month = monthlyRoadmap[year][index < 0 ? fallback : index];
  const tasks = month.groups.flatMap(group => group.tasks).filter(t => !done[t.id]);
  return [month.name + ' ' + year + ' · ' + tasks.length + ' open · ' + month.title, ...tasks.map(t => t.text)];
}

function dollars(q, data, plant) {
  if (!data.financial) return ['Sign in with farm finance access to see these figures.'];
  if (/fund|stage|surplus/.test(q)) return data.stages.map(s => 'Stage ' + s.index + ' · ' + s.title + ' · ' + s.badge);
  const rows = plant ? data.ranking.filter(r => r.itemCode === plant.itemCode) : data.ranking.slice(0, 8);
  return rows.length ? rows.map(r => r.name + ' · $' + fmt(r.profitPerLaborHour) + ' per labor hour') : ['Log work minutes to rank profit per hour.'];
}

function visionMemory(data, rows, readings) {
  return canopyHistory(data).map(record => {
    const row = rows.find(item => item.itemCode === record.itemCode && item.blockCode === record.blockCode);
    const weather = { gdd: record.gdd, hot: record.hot };
    const risk = predictBlockHoldAndYieldRisk({ ...row, ...record }, weather, readings);
    return { ...record, risk };
  });
}

function fieldQuestion(q, data, plant) {
  const block = data.catalog.find(item => (' ' + q + ' ').includes(' ' + words(item.blockCode) + ' '))?.blockCode;
  const matches = item => (!plant || plant.itemCode === item.itemCode) && (!block || item.blockCode === block);
  const sample = q.match(/cfo lab [0-9]{2} [0-9]{4}/)?.[0];
  if (/\blab\b|sample|lab report/.test(q)) {
    const labs = data.labs.filter(matches).filter(item => !sample || words(item.id) === sample);
    const lines = labs.map(item => [item.id, item.blockCode, item.issue, item.status, item.report].filter(Boolean).join(' · '));
    return ['Lab samples', lines, '#smart-field'];
  }
  if (/shear|flush/.test(q)) {
    const jobs = data.shears.filter(matches).filter(job => {
      if (/needs shear|pending/.test(q)) return job.status === '#?';
      if (/sheared|flush/.test(q)) return job.status === '#v';
      return true;
    });
    return ['Shear jobs', jobs.map(job => shearLine(job)), '#smart-field'];
  }
  if (/\bml\b|canopy|vigor|vision|yield risk|hold risk|chlorosis|necrosis/.test(q)) {
    const lines = data.vision.filter(matches).map(item => item.blockCode + ' · ' + item.itemCode + ' · ' + item.date
      + ' · ' + scoreLine(item) + ' · Hold ' + item.risk.holdRisk + '/100 · Yield risk ' + item.risk.yieldRisk + '/100');
    return ['Canopy screening estimates', lines, '#smart-field'];
  }
}

function requested(q, data, plant) {
  const chosen = row => !plant || row.itemCode === plant.itemCode;
  if (/mulch|cubic|cu ft|cu yd|bark/.test(q)) return ['Mulch capacity', mulchQuery(q, data, plant), '#profit-mulch'];
  if (/profit|labor|fund|stage|surplus/.test(q)) {
    return ['Farm economics', dollars(q, data, plant), /fund|stage|surplus/.test(q) ? '#finance' : '#profit-mulch'];
  }
  if (/disease|health|pest|rust|blight|treatment|scout/.test(q)) {
    const reports = data.health.filter(chosen).filter(r => !/resolved|closed/.test(q) || r.closed);
    const history = [...data.patterns.filter(chosen).map(patternLine), ...reports.map(healthLine)];
    return ['Health history', history.length ? history : ['No matching scout reports.'], '#drive-mode'];
  }
  if (/gdd|grow|velocity|height/.test(q)) {
    const lines = data.growth.curves.filter(chosen).map(growthLine);
    const group = data.growth.groups.find(g => q.includes(words(g.cropGroup)));
    if (group) lines.unshift(group.cropGroup + ' average · ' + fmt(group.avgInchesPer100Gdd) + ' in / 100 GDD');
    if (!lines.length) lines.push('Log two measurements with increasing GDD for the same plant.');
    return ['Growth history', lines, '#drive-mode'];
  }
  if (/trellis|wire|hardware|hedge/.test(q)) {
    const parts = data.hardware.map(t => t.name + ' · ' + t.qtyBought + '/' + t.qtyNeeded + ' ' + t.unit + ' bought · ' + t.remaining + ' remaining');
    if (plant) parts.unshift(plant.name + ' · ' + (plant.trellis || 'No trellis specified.'));
    return ['Trellis hardware · Farm total', parts, '#materials-bom'];
  }
  if (/poly|irrigat|drip|emitter|water/.test(q)) {
    const lines = data.catalog.filter(chosen).map(c => c.blockCode + ' · ' + c.poly + ' · ' + c.emitter);
    return ['Irrigation', [...new Set(lines)], '#map-zones'];
  }
  if (/month|plan\b|schedule|roadmap|task|\b20(2[789]|3[01])\b/.test(q)) return ['Monthly plan', monthPlan(q, data.done), '#schedule'];
  if (/lesson|remember|taught/.test(q)) return ['Farm lessons', data.lessons.map(r => r.lesson), '#farm-brain'];
  if (plant) return [plant.name, [gap(plant), plant.plantedQty + '/' + plant.pickedUpQty + ' planted · ' + plant.waitingToPlant
    + ' waiting · Goal ' + plant.maxGoalQty, ...mulchLines(plant.blockCode, plant.mulch)], '#drive-mode'];
  if (/cutting|propagat|buy|received|gap|pickup|balance|complete/.test(q)) {
    const list = /buy|balance/.test(q) ? data.buy : /complete|received/.test(q) ? data.complete : data.cuttings;
    return ['Supply gaps · ' + list.length, list.map(gap), '#agronomy'];
  }
  return ['Farm overview', [data.cuttings.length + ' cultivars need cuttings · ' + data.buy.length + ' need purchases',
    data.alerts.length + ' ACTION reports · ' + data.growth.pending + ' readings awaiting GDD',
    'Ask about a cultivar, mulch, irrigation, growth, health, canopy, lab, shear, labor, funding or the monthly plan.'], '#farm-brain'];
}

export function queryFarmBrain(question, state = {}) {
  if (privateTerms.test(question)) return { title: 'Farm questions only', bullets: ['Ask about plants or field work.'], actions: [], private: true };
  const data = state.catalog ? state : buildFarmBrainSnapshot(state);
  const q = words(question.replaceAll('#?', ' needs shear ').replace(/#v\b/gi, ' sheared '));
  const plant = matchPlant(q, data.catalog);
  const [title, lines, href] = fieldQuestion(q, data, plant) || requested(q, data, plant);
  const actions = [{ label: 'Open ' + href.slice(1).replaceAll('-', ' '), href }];
  if (plant) actions.push({ label: 'Map ' + plant.blockCode, href: '#map-zones/' + plant.blockCode });
  const bullets = lines.length ? lines : ['No matching records yet.'];
  const topics = [plant?.name, plant?.cropGroup, ...q.split(' ').filter(t => t.length >= 5)].filter(Boolean);
  const lessons = /lesson|remember|taught/.test(q) ? [] : data.lessons.filter(r =>
    topics.some(topic => words(r.lesson).includes(words(topic)))).slice(0, 2);
  return { title, bullets: [...bullets, ...lessons.map(r => 'Lesson · ' + r.lesson)], actions };
}

export function teachFarmBrain(state, input) {
  const lesson = input.trim();
  if (state.preview || !isManager(state.username)) throw Error('Sign in as a farm manager to teach a lesson.');
  if (!lesson || lesson.length > 360 || privateTerms.test(lesson)) throw Error('Use a short farm observation without private details.');
  const data = farmTables(state, false);
  const lessons = fieldRecords(data, memoryKey);
  if (lessons.some(r => r.lesson === lesson)) throw Error('That lesson is already saved.');
  const value = JSON.stringify([{ date: fieldDate(), lesson }, ...lessons]);
  if (value.length > 49000) throw Error('Archive older lessons before adding more.');
  upsertRow('App_Settings', { key: memoryKey, value });
}

function modelContext(question, data) {
  const q = words(question);
  const plant = matchPlant(q, data.catalog);
  const facts = [
    ...mulchLines('Wave 1', data.byPhase['PRODUCTION:1']),
    data.alerts.length + ' open ACTION alerts',
    data.cuttings.length + ' cultivars need cuttings'
  ];
  if (plant) {
    facts.push(plant.name, gap(plant), plant.blockCode, plant.poly, plant.emitter, plant.trellis,
      plant.plantedQty + ' planted of ' + plant.maxGoalQty, 'Observed pH ' + (plant.ph ?? 'unknown'));
    facts.push(...data.growth.curves.filter(c => c.itemCode === plant.itemCode).map(growthLine));
    facts.push(...data.health.filter(c => c.itemCode === plant.itemCode).slice(0, 4).map(r => r.date + ' ' + r.issueType + ' ' + r.severity));
  }
  return facts.filter(Boolean).join('\n').slice(0, 4000);
}

export async function askGemini({ state, question, base64, signal }) {
  if (!state.username || state.preview || !canAccess(state.username, 'view_agronomy')) throw Error('Sign in to use deep analysis.');
  const login = savedLogin();
  if (login?.username !== state.username) throw Error('Sign in to use deep analysis.');
  const { session_token } = login;
  if (!question.trim() || privateTerms.test(question) || question.includes(session_token)) throw Error('Check your farm question and authentication.');
  const context = modelContext(question, buildFarmBrainSnapshot(state));
  const response = await fetch(validateEndpoint(), {
    method: 'POST', cache: 'no-store', redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'farm_brain_ask_gemini', username: state.username, session_token, question, context, base64 })
  });
  if (!response.ok) throw Error('Deep analysis unavailable.');
  const result = await response.json();
  if (result.error === 'unauthorized') throw Error('Family sign-in was not accepted.');
  return result.ok && typeof result.answer === 'string' ? result.answer : '';
}
