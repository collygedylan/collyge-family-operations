import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';
import { readFarmSetting } from '../core/block-owner-resolver.js';
import { canEditRow } from '../core/family-auth.js';
import { plants } from './agronomy-lifecycle-engine.js';
import { fieldDate, plantHistory, saveScout } from './gdd-growth-disease-engine.js';

const samplesKey = 'cfo_lab_samples_json';
const visionKey = 'cfo_canopy_scores_json';
const round = n => Math.round(n * 10) / 10;
const score = n => Math.max(0, Math.min(100, Math.round(n)));

export function fieldRecords(data, key) {
  const rows = readFarmSetting(data, key, []);
  if (!Array.isArray(rows)) throw Error('Check the farm log format for ' + key);
  return rows;
}

export function writeFieldRecords(ctx, key, records) {
  ctx.signal?.throwIfAborted();
  const user = ctx.state.username;
  if (!user || ctx.state.preview || !canEditRow(user, ctx.row.ownerUsername)) throw Error('Sign in with row edit access.');
  const value = JSON.stringify(records);
  if (value.length > 49000) throw Error('Archive older field records before adding more.');
  upsertRow('App_Settings', { key, value });
}

function imagePixels(image) {
  const canvas = document.createElement('canvas');
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw Error('Wait for the image to load.');
  const scale = Math.min(1, 192 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

// Hue in degrees, saturation as chroma / value. Reject shadows and neutral backgrounds.
function segment(r, g, b) {
  const value = Math.max(r, g, b);
  const chroma = value - Math.min(r, g, b);
  if (value < 32 || chroma < value * .17) return 0;
  const sector = value === r ? (g - b) / chroma : value === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
  const hue = (60 * sector + 360) % 360;
  if (hue >= 75 && hue <= 165) return 1;
  if (hue >= 41 && hue < 75 && value >= 100) return 2;
  if ((hue < 41 || hue >= 350) && r > g && g >= b * .85) return 3;
  return 0;
}

function contextPenalty(row, weather) {
  const crop = plants.find(plant => plant.id === row.itemCode) || plants.find(plant => plant.cropGroup === row.cropGroup);
  const ph = Number(row.soilPh);
  const distance = crop && ph > 0 ? Math.max(0, crop.phMin - ph, ph - crop.phMax) : 0;
  const gdd = weather.forecast?.at(-1)?.cumulative ?? weather.gdd ?? 0;
  const hot = weather.hot || weather.forecast?.some(day => day.high >= 92) || weather.high >= 92;
  return { phStress: Math.min(16, Math.round(distance * 10)), gdd: round(gdd), hot: Boolean(hot) };
}

export function weightedScore(colors, row, weather) {
  const context = contextPenalty(row, weather);
  const evergreen = /conifer|holly|juniper/i.test(row.cropGroup || '');
  const weight = evergreen ? .95 : .72;
  const heat = context.hot ? 6 : 0;
  const load = Math.min(6, Math.max(0, context.gdd) / 40);
  const loss = colors.chlorosisYellowPct * weight + colors.necrosisBrownRustPct * 1.3;
  return { ...colors, ...context, canopyVigorScore: score(100 - loss - context.phStress - heat - load) };
}

export function analyzePlantCanopyPixels(pixelDataOrImage, row = {}, weather = {}) {
  const source = pixelDataOrImage?.data ?? pixelDataOrImage;
  const pixels = ArrayBuffer.isView(source) || Array.isArray(source) ? source : imagePixels(source).data;
  if (!pixels.length || pixels.length % 4) throw Error('Expected RGBA pixels.');
  const counts = [0, 0, 0, 0];
  const stride = 4 * Math.max(1, Math.ceil(pixels.length / (4 * 40000)));
  for (let i = 0; i < pixels.length; i += stride) {
    if (pixels[i + 3] < 128) continue;
    counts[segment(pixels[i], pixels[i + 1], pixels[i + 2])]++;
  }
  const sampled = counts[1] + counts[2] + counts[3];
  if (!sampled || sampled < counts[0] * .04) throw Error('Too little visible foliage. Try a closer, well-lit photo.');
  return weightedScore({
    chlorosisYellowPct: round(100 * counts[2] / sampled),
    necrosisBrownRustPct: round(100 * counts[3] / sampled),
    sampledPixels: sampled
  }, row, weather);
}

export async function analyzeScoutPhoto(file, row, weather) {
  const image = await createImageBitmap(file);
  try {
    const { canvas, data } = imagePixels(image);
    const scores = analyzePlantCanopyPixels(data, row, weather);
    return { scores, jpeg: canvas.toDataURL('image/jpeg', .84).split(',')[1] };
  } finally {
    image.close();
  }
}

export function scoreLine(result) {
  return 'Yellow ' + result.chlorosisYellowPct + '% · Brown/rust ' + result.necrosisBrownRustPct
    + '% · Vigor ' + result.canopyVigorScore + '/100';
}

export function canopyHistory(data = getSnapshot()) {
  return fieldRecords(data, visionKey);
}

export function saveScoredScout(ctx, input, scores) {
  const known = new Set(plantHistory(ctx.row).scouts.map(item => item.id));
  saveScout(ctx, input);
  if (!scores) return;
  const scout = plantHistory(ctx.row).scouts.find(item => !known.has(item.id));
  try {
    recordCanopy(ctx, scout, scores);
  } catch (error) {
    return 'Scout saved. Score unavailable · ' + error.message;
  }
}

function recordCanopy(ctx, scout, scores) {
  const { itemCode, blockCode } = ctx.row;
  if (!scout || scout.itemCode !== itemCode) throw Error('Save the scout report before linking a score.');
  const record = { itemCode, blockCode, scoutId: scout.id, photoId: scout.photoId, date: scout.date,
    severity: scout.severity, soilPh: scout.soilPhObserved || ctx.row.soilPh, ...scores };
  const previous = canopyHistory().filter(item => item.scoutId !== scout.id);
  writeFieldRecords(ctx, visionKey, [record, ...previous]);
}

export function predictBlockHoldAndYieldRisk(row, weather = {}, growthLogs = []) {
  const input = { ...row, soilPh: row.vision?.soilPh ?? row.soilPh };
  const { phStress, hot, gdd } = contextPenalty(input, weather);
  const readings = growthLogs.filter(log => !log.itemCode || log.itemCode === row.itemCode);
  const latest = readings.filter(log => !log.tagId).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const last = latest.at(-1), prior = latest.at(-2);
  const stalled = last && prior && last.cumulativeGdd - prior.cumulativeGdd >= 100 && last.heightIn <= prior.heightIn;
  const vigor = row.canopyVigorScore ?? row.vision?.canopyVigorScore;
  const stress = Number.isFinite(vigor) ? 100 - vigor : 0;
  const action = row.severity === 'ACTION';
  const scoutRisk = action ? 50 : row.severity === 'WATCH' ? 15 : 0;
  const holdRisk = score(stress * .8 + phStress + scoutRisk + (hot ? 20 : 0));
  const yieldRisk = score(stress * .65 + phStress + (stalled ? 25 : 0) + (hot ? 15 : 0) + Math.min(gdd / 20, 10));
  const review = action || holdRisk >= 50 || yieldRisk >= 50;
  return { holdRisk, yieldRisk, review, stalled: Boolean(stalled), label: review ? 'Review for hold' : 'Monitor' };
}

export function labSamples(data = getSnapshot()) {
  return fieldRecords(data, samplesKey);
}

function nextSampleId(samples, row) {
  const year = /^([0-9]{2})\./.exec(row.blockCode)?.[1] || fieldDate().slice(2, 4);
  const prefix = 'CFO-LAB-' + year + '-';
  const numbers = samples.filter(item => item.id.startsWith(prefix)).map(item => Number(item.id.slice(-4)));
  const next = Math.max(0, ...numbers) + 1;
  if (!Number.isInteger(next) || next > 9999) throw Error('Check the sample sequence.');
  return prefix + String(next).padStart(4, '0');
}

export function createLabSampleTicket(ctx, scoutId) {
  const samples = labSamples();
  const scout = plantHistory(ctx.row).scouts.find(item => item.id === scoutId);
  if (!scout || scout.closed) throw Error('Choose an open disease scout report.');
  const existing = samples.find(item => item.scoutId === scoutId);
  if (existing) return existing;
  const { itemCode, blockCode } = ctx.row;
  const ticket = { id: nextSampleId(samples, ctx.row), scoutId, itemCode, blockCode, issue: scout.issueType,
    status: 'Pending', issued: fieldDate(), user: ctx.state.username };
  writeFieldRecords(ctx, samplesKey, [ticket, ...samples]);
  return ticket;
}

export function recordLabReport(ctx, id, outcome) {
  const samples = labSamples();
  const ticket = samples.find(item => item.id === id && item.itemCode === ctx.row.itemCode && item.blockCode === ctx.row.blockCode);
  if (!ticket || ticket.status !== 'Pending') throw Error('Check the pending lab ID.');
  const report = outcome.trim();
  if (!report || report.length > 300) throw Error('Enter a lab outcome of up to 300 characters.');
  const result = { ...ticket, status: 'Reported', report, reported: fieldDate(), reportedBy: ctx.state.username };
  writeFieldRecords(ctx, samplesKey, samples.map(item => item === ticket ? result : item));
  return result;
}
