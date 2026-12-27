import * as cfoDataClient from './cfo-data-client.js';
import { canEditRow } from './family-auth.js';
import { plantById, today } from '../engine/agronomy-lifecycle-engine.js';
import { resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';

export const plantTagKey = 'cfo_plant_tags_json';
export const tagStatuses = ['ALIVE', 'REPLANTED', 'HARVESTED'];
const offsets = { 'Plug/Liner': 6, 'Bare Root': 0, '#1 Gal': 0, '#3 Gal': -6, '#5 Gal': -12,
  '#7 Gal': -18, '#15 Gal': -24, '#20 Gal': -24 };
export const containers = Object.keys(offsets);
const pageSize = 60;

export function tagTier(blockCode) {
  if (/^27\.BR-(?:BLK|BLU|RSP)$|^(?:2[7-9]|3[01])\.CT-/.test(blockCode)) return 'TIER_2_THERMAL_POLY_WRAP';
  if (/^28\.OR-|^27\.(?:CH-Z2|CIT-GH|BR-(?:GRP|ELD|FIG))$/.test(blockCode)) return 'TIER_1_ALUMINUM_AND_RESIN';
  throw Error('Choose a production block.');
}

export function generatePlantTagId(blockCode, cultivarCode, seq) {
  if (!/^\d\d\.[A-Z0-9]+-[A-Z0-9]+$/.test(blockCode) || !/^[A-Z0-9]+$/.test(cultivarCode)) throw Error('Invalid tag prefix.');
  if (!Number.isInteger(seq) || seq < 1 || seq > 999) throw Error('Tag number must be 1–999.');
  return blockCode + '-' + cultivarCode + '-' + String(seq).padStart(3, '0');
}

function cultivarCode(plant) {
  const known = { APPLE_ARKANSAS: 'AB', BLACK_SWEET_ARK: 'PON' };
  const suffix = plant.id.split('_').at(-1);
  const conifers = { MURRAY: 'ML', SAPPHIRE: 'CS', PINE: 'VP' };
  if (plant.staggerWave === 'CONIFER') return conifers[suffix];
  return known[plant.id] ?? plant.id.replace(/^[A-Z]+_/, '').replaceAll('_', '');
}

export function estimateMonthsToHarvest(baseMonths, containerSize) {
  if (!Number.isInteger(baseMonths) || baseMonths < 1) throw Error('Missing harvest timeline.');
  if (!Object.hasOwn(offsets, containerSize)) throw Error('Choose a container size.');
  return Math.max(6, baseMonths + offsets[containerSize]);
}

function production(row) {
  const plant = plantById(row.itemCode ?? row.id);
  if (plant?.plantingType !== 'PRODUCTION' || plant.blockCode !== row.blockCode) throw Error('Choose a production cultivar.');
  return plant;
}

export function harvestEstimate(row, containerSize, plantedDate) {
  const date = new Date(plantedDate + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== plantedDate || plantedDate < '1900-01-01') {
    throw Error('Enter a valid planting date.');
  }
  const estMonthsToHarvest = estimateMonthsToHarvest(production(row).monthsToFirstHarvest, containerSize);
  const estHarvestYear = date.getUTCFullYear() + Math.floor((date.getUTCMonth() + estMonthsToHarvest) / 12);
  return { estMonthsToHarvest, estHarvestYear };
}

function amount(value, name) {
  const n = Number(value);
  if (!String(value ?? '').trim() || !Number.isFinite(n) || n < 0 || n > 9999999) throw Error('Check ' + name + '.');
  return Math.round(n * 100) / 100;
}

function normalize(plant, input, tagId) {
  const { plantedDate, containerSize, status = 'ALIVE' } = input;
  const estimate = harvestEstimate(plant, containerSize, plantedDate);
  if (plantedDate > today()) throw Error('Planting date cannot be in the future.');
  if (!tagStatuses.includes(status)) throw Error('Check plant status.');
  const plantedHeightIn = amount(input.plantedHeightIn, 'planted height');
  const notes = String(input.notes ?? '').trim();
  if (notes.length > 180) throw Error('Limit notes to 180 characters.');
  return {
    tagId, stampedAt: input.stampedAt ?? new Date().toISOString(), itemCode: plant.id, blockCode: plant.blockCode, cultivarName: plant.name, plantedDate, plantedHeightIn,
    currentHeightIn: amount(input.currentHeightIn ?? plantedHeightIn, 'current height'), containerSize,
    plantUnitCost: amount(input.plantUnitCost, 'plant cost'), tagCost: amount(input.tagCost ?? 0, 'tag cost'),
    ...estimate, harvestTotalLbs: amount(input.harvestTotalLbs ?? 0, 'yield'),
    harvestRevenue: amount(input.harvestRevenue ?? 0, 'harvest revenue'), status, notes
  };
}

const pageKey = index => index ? plantTagKey + '_' + (index + 1) : plantTagKey;

// Fixed page positions keep a single height or yield edit local to one Sheets cell.
export function readPlantTags(state = cfoDataClient.getSnapshot()) {
  const settings = (state?.tables ?? state)?.App_Settings ?? [];
  const pages = settings.filter(row => /^cfo_plant_tags_json(?:_\d+)?$/.test(row.key));
  const ordered = new Map(pages.map(row => [row.key, row.value]));
  const tags = [];
  const ids = new Set();
  for (let i = 0; i < pages.length; i++) {
    const values = JSON.parse(ordered.get(pageKey(i)) ?? 'null');
    if (!Array.isArray(values) || values.length > pageSize || (i < pages.length - 1 && values.length !== pageSize)) {
      throw Error('Incomplete plant tag registry. Sync before editing.');
    }
    for (const tag of values) {
      if (!tag?.tagId || ids.has(tag.tagId)) throw Error('Invalid or duplicate plant tag.');
      ids.add(tag.tagId);
      tags.push(tag);
    }
  }
  return tags;
}

export function tagSummaries(state) {
  const result = new Map();
  for (const tag of readPlantTags(state)) {
    const entry = result.get(tag.itemCode) ?? { count: 0, height: 0 };
    entry.count++;
    entry.height += tag.currentHeightIn;
    result.set(tag.itemCode, entry);
  }
  return result;
}

function persist(tags, first, last) {
  const changes = [];
  for (let page = Math.floor(first / pageSize); page <= Math.floor(last / pageSize); page++) {
    const start = page * pageSize;
    const value = JSON.stringify(tags.slice(start, start + pageSize));
    if (value.length > 49000) throw Error('Tag page is full. Shorten the notes.');
    changes.push({ key: pageKey(page), value });
  }
  if (changes.length === 1) cfoDataClient.upsertRow('App_Settings', changes[0]);
  else cfoDataClient.batchUpsert('App_Settings', changes);
}

function nextNumber(tags, plant) {
  let seq = 0;
  for (const tag of tags) {
    if (tag.itemCode === plant.id) seq = Math.max(seq, Number(tag.tagId.slice(-3)));
  }
  return seq + 1;
}

export function batchCreateTagsForCultivar(cultivarRow, count, defaults, state = cfoDataClient.getSnapshot()) {
  const plant = production(cultivarRow);
  const tags = readPlantTags(state);
  const first = tags.length;
  const seq = nextNumber(tags, plant);
  if (!Number.isInteger(count) || count < 1 || seq + count - 1 > plant.qty) {
    throw Error('Enter 1–' + (plant.qty - seq + 1) + ' tags within the cultivar target.');
  }
  const code = cultivarCode(plant);
  const ids = new Set(tags.map(tag => tag.tagId));
  const template = normalize(plant, defaults, generatePlantTagId(plant.blockCode, code, seq));
  for (let i = 0; i < count; i++) {
    const tagId = generatePlantTagId(plant.blockCode, code, seq + i);
    if (ids.has(tagId)) throw Error('Tag ID already in use.');
    tags.push({ ...template, tagId });
  }
  persist(tags, first, tags.length - 1);
  return tags.slice(first);
}

export function upsertPlantTag(tagRecord, state = cfoDataClient.getSnapshot()) {
  const plant = production(tagRecord);
  const tags = readPlantTags(state);
  const index = tags.findIndex(tag => tag.tagId === tagRecord.tagId);
  if (index < 0) {
    const next = generatePlantTagId(plant.blockCode, cultivarCode(plant), nextNumber(tags, plant));
    if (tagRecord.tagId && tagRecord.tagId !== next) throw Error('Use next tag ' + next + '.');
    return batchCreateTagsForCultivar(plant, 1, tagRecord, state)[0];
  }
  if (tags[index].itemCode !== plant.id) throw Error('This tag belongs to another cultivar.');
  tags[index] = normalize(plant, { ...tags[index], ...tagRecord }, tagRecord.tagId);
  persist(tags, index, index);
  return tags[index];
}

export function savePlantTags(row, actor, input, count, original, harvest) {
  const state = cfoDataClient.getSnapshot();
  const current = resolveCanonicalFarmRow(row, state);
  if (!current || current.completedLock.locked || !actor || !canEditRow(current, actor)) throw Error('This row is read-only.');
  if (!original) return batchCreateTagsForCultivar(current, count, input, state);
  const existing = readPlantTags(state).find(tag => tag.tagId === original.tagId);
  if (existing?.itemCode !== current.itemCode || JSON.stringify(existing) !== JSON.stringify(original)) {
    throw Error('This tag changed. Reopen it before editing.');
  }
  const changes = harvest ? {
    harvestTotalLbs: existing.harvestTotalLbs + amount(input.addYield, 'yield'),
    harvestRevenue: existing.harvestRevenue + amount(input.addRevenue, 'revenue')
  } : input;
  if (harvest && changes.harvestTotalLbs <= existing.harvestTotalLbs) throw Error('Enter a positive harvest.');
  return [upsertPlantTag({ ...existing, ...changes, tagId: existing.tagId, itemCode: current.itemCode, blockCode: current.blockCode }, state)];
}
