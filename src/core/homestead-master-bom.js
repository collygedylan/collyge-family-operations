import { getSnapshot, upsertRow } from './cfo-data-client.js';
import { state } from './state.js';
import { holidayDecor } from './holiday-decor-catalog.js';
import { productionSpecs } from './production-cultivar-specs.js';

export const progressKey = 'master_bom_progress_json';
export const systems = {
  FENCE_GATE: ['Fence & 24′ Gate', '1,520 LF · S 4725 Rd', '630 LF North Wedge + 230 LF Dad’s 472648 frontage + 660 LF SE Wave-2 pasture. Four matte-black rails on both sides of the gate.'],
  SOLAR_LIGHTING: ['Solar & Lights', '11 panels · 5 micro-stations', '2,000 W lighting array plus the 50 W gate panel. Six 12.8V batteries store 7.68 kWh nominal.'],
  YARD_IRRIGATION: ['Yard Irrigation', '46 core heads · 58 with Dad’s', 'Well House · 10–12 GPM. Run sequential zones with four rotors each. Quantities include the optional 472648 extension.'],
  WHITE_BLACK_EXTERIORS: ['White/Black Roofs', 'Six buildings & greenhouse', 'Quote each exterior package against field measurements. Greenhouse film is separate.'],
  TRELLIS_SYSTEM: ['Trellis system', 'Stage 1 · Brambles and vines', 'Use the crop card for wire heights, cross-arms and training layout.'],
  FIELD_POLY_AND_MULCH_GEAR: ['Pots, field poly & mulch gear', 'Stages 0–2 · Citrus, production and beds', 'Conifer tubing is per 800-tree wave. Price field gear and landscape service separately.'],
  TAG_PRINTING: ['Plant tag printing', 'Stage 0–1 · Home nursery', 'Choose thermal transfer with full resin or laser-rated polyester. Test one strip at actual size before printing a batch.'],
  HOLIDAYS: ['All-8-Holidays', 'Eight holiday sets', '1,520 LF frontage · 196 posts · 49 stations at every fourth post · 24 ft gate · 430 LF drive.']
};

function section(system, phaseStage, rows) {
  return rows.map(([id, name, qtyNeeded, unit, specNote, includedIn]) => Object.freeze({
    id, system, phaseStage, name, qtyNeeded, unit, estUnitCost: includedIn ? 0 : null, specNote, includedIn
  }));
}

const buildings = [
  ['house', '472620 Farmhouse & Carport'], ['pool', 'Pool House'], ['shop', '32×30 Wood Shop'],
  ['well', 'Well House'], ['shed', '3-Bay Implement Shed'], ['pavilion', '42×16 Pool Pavilion']
];

function exterior([id, name]) {
  return section('WHITE_BLACK_EXTERIORS', name, [
    [id + '-paint', 'White exterior finish', 1, 'package', 'Crisp white siding / exterior brick paint'],
    [id + '-roof', 'Matte-black metal roof', 1, 'package', '26-ga roofing']
  ]);
}

function citrusSupplies() {
  const { varieties, phaseStage } = productionSpecs.find(block => block.blockCode === '27.CIT-GH');
  const pots = varieties.reduce((sum, [, , qty]) => sum + qty, 0);
  const mix = varieties.reduce((sum, [, , qty, , , spec]) => sum + qty * spec.pottingMediaPerPotCuFt, 0);
  return section('FIELD_POLY_AND_MULCH_GEAR', phaseStage, [
    ['citrus-pots', '25-Gallon (#25) Heavy-Duty Citrus Containers w/ Handles', pots, 'pots', 'Black nursery pots · one per citrus plant'],
    ['citrus-mix', 'Citrus Bark/Peat/Perlite Potting Mix', Math.ceil(mix), 'cu ft', (mix / 27).toFixed(1) + ' cu yd bulk order · well-drained mix']
  ]);
}

export const items = Object.freeze([
  ...section('FENCE_GATE', 'Road frontage & backyard', [
    ['posts', '6×6 × 8′ PT fence posts', 208, 'posts', '8 ft O.C. · 30″–36″ deep'],
    ['pool-posts', '6×6 × 8′ PT pool posts', 20, 'posts', 'Backyard extension'],
    ['rails', '2×6 × 16′ PT rails', 412, 'rails', 'Four rails · S 4725 Rd'],
    ['pool-rails', '2×6 × 16′ PT pool rails', 38, 'rails', 'Backyard extension'],
    ['screws', 'Coated structural screws', 3000, 'screws', '3½″ · rails to posts'],
    ['gravel', '#57 gravel', 200, 'bags', 'Post bases'],
    ['concrete', 'Concrete', 40, 'bags', '80 lb bags'],
    ['stain', 'Matte-black penetrating oil stain', 60, 'gal', '1,520 LF road + 270 LF backyard']
  ]),
  ...section('FENCE_GATE', '24 ft dual entrance', [
    ['hinges', 'Gate hinge posts', 2, 'posts', 'Heavy 6×6 × 10′ or 4″ × 4″ steel · 42″–48″ concrete set'],
    ['gate', 'Estate swing gate', 1, 'set', 'Two 12 ft leaves · black powder coat'],
    ['opener', 'Dual-arm solar opener', 1, 'kit', '50 W panel · 50 Ah 12V battery · gooseneck keypad and exit wand']
  ]),
  ...section('SOLAR_LIGHTING', 'Off-grid 12V power', [
    ['array', '200 W monocrystalline panels', 10, 'panels', 'Two per station · 2,000 W total'],
    ['gate-panel', '50 W gate panel', 1, 'panel', 'Included in the dual-arm opener kit', 'opener'],
    ['battery', 'Low-temperature LiFePO4 batteries', 6, 'batteries', '12.8V · 100 Ah each'],
    ['mppt', 'MPPT dusk-timer controllers', 5, 'units', 'NEMA-4X · one per station'],
    ['cable', 'Burial low-voltage wire', 2500, 'LF', '12/2 cable']
  ]),
  ...section('SOLAR_LIGHTING', 'Year-round & Christmas lighting', [
    ['caps', 'Solar LED post caps', 196, 'lights', 'Matte-black · 6×6 posts'],
    ['bollards', 'Matte-black bollards', 44, 'lights', '12V · 3 W · both sides of 430 LF S-curve'],
    ['uplights', 'Gate uplights', 4, 'lights', '12V · dual gate'],
    ['rgbw', 'Smart RGBW under-eave track', 450, 'LF', '12V / 24V · House 210′ · Shop 120′ · Pavilion / Pool House 120′'],
    ['bistro', 'S14 bistro strings', 4, 'strings', '12V · 48 ft each · pool'],
    ['torches', 'Matte-black tiki torches', 10, 'torches', 'Pool terrace · same set as the pool takeoff'],
    ['waterfall', 'Waterfall lights', 3, 'lights', 'Pool terrace']
  ]),
  ...section('YARD_IRRIGATION', 'Heads & connections', [
    ['rotors', '4″ gear-drive rotors', 36, 'heads', '472620 + driveway / shop · 9 zones'],
    ['dad', 'Optional 4″ gear-drive rotors', 12, 'heads', 'Dad’s 472648 · 3 zones'],
    ['sprays', '4″ MP Rotator sprays', 10, 'heads', 'Core spray zone'],
    ['joints', 'Swing joints', 58, 'joints', '½″ · one per head']
  ]),
  ...section('YARD_IRRIGATION', 'Distribution & controls', [
    ['main', 'Schedule 40 PVC mainline', 950, 'LF', '1¼″ · from Well House'],
    ['laterals', 'PVC laterals', 2370, 'LF', '1″ / ¾″ · 1,850 ft core + 520 ft Dad’s'],
    ['drip', 'Pressure-compensating drip tubing', 2800, 'LF', '½″ · 0.9 GPH emitters at 12″ · 2,800 LF beds'],
    ['valves', '1″ solenoid valves', 16, 'valves', '13 turf + 3 drip with 25 PSI regulators'],
    ['boxes', 'Jumbo valve boxes', 4, 'boxes', 'Valve manifolds'],
    ['wire', 'Valve wire', 1200, 'LF', '18/7 control wire'],
    ['wifi', 'Smart Wi-Fi controller', 1, 'unit', '16 zones'],
    ['blowout', 'Air blowout port', 1, 'port', 'Winter service']
  ]),
  ...buildings.flatMap(exterior),
  ...section('WHITE_BLACK_EXTERIORS', 'Gothic greenhouse', [
    ['film', 'UV poly film re-skin', 1, 'package', '6-mil film · existing Gothic steel frame']
  ]),
  ...section('TAG_PRINTING', 0, [
    ['tag-printer', '4″ thermal transfer printer', 1, 'printer', 'TSC TE200/TE210 or Zebra ZD421t · match ribbon length, core and ink side to printer'],
    ['tag-stand', 'External 8″ roll unwinder stand', 1, 'stand', 'For large nursery tag rolls'],
    ['tag-ribbon', 'Full resin ribbons', 4, 'ribbons', '110 mm × 300 m · UV and rain rated · verify printer capacity'],
    ['tag-rolls', '1″ × 10″ poly wrap-around tags', 6, 'rolls', '7–10 mil thermal transfer stock · 1,000 tags per roll · 6,000 total'],
    ['tag-laser', '8.5″ × 11″ laser polyester wrap sheets', 1, 'pack', 'Optional fast start · 8 mil · 125 sheets × 8 strips · 1,000 tags'],
  ]),
  ...section('TAG_PRINTING', 1, [
    ['tag-plates', '2″ × 4″ stamped aluminum row-head plates', 150, 'plates', 'With stainless steel wire']
  ]),
  ...section('TRELLIS_SYSTEM', 1, [
    ['trellis-wire', '12.5-ga high-tensile wire', 3, 'rolls', '4,000 ft per roll · 12,000 ft total'],
    ['trellis-steel', '7-ft steel T-posts', 204, 'posts', 'Line supports'],
    ['trellis-brace', 'PT end and H-brace posts', 116, 'posts', '4″–5″ diameter × 8 ft'],
    ['trellis-strainers', 'Wire strainers', 68, 'strainers', 'High-tensile wire tensioning'],
    ['trellis-arms', 'Raspberry T-bar cross-arms', 45, 'arms', '24″ cross-arms for removable catch wires']
  ]),
  ...citrusSupplies(),
  ...section('FIELD_POLY_AND_MULCH_GEAR', 1, [
    ['field-poly', 'Non-conifer ½″ poly and inline drip', 15750, 'LF', 'Use solid poly or 17 mm PC inline drip per card'],
    ['wave-poly', 'Conifer ½″ solid poly', 4800, 'LF/wave', '800 trees × 6 ft per wave'],
    ['field-filter', '120-mesh filters and 25/30 PSI regulators', 1, 'package', 'Confirm quantities and pressure by active irrigation zone'],
    ['field-sprayers', 'Low-angle micro-sprayer stakes', 400, 'stakes', '10–12 GPH for figs and orchard trees'],
    ['row-mulcher', 'Tow-behind side-discharge row mulcher', 1, 'machine', 'One-person operation · Millcreek 3104/3204 class']
  ]),
  ...section('FIELD_POLY_AND_MULCH_GEAR', 2, [
    ['bed-drip', 'Landscape drip', 5400, 'LF', '17 mm PC inline drip on top of mulch'],
    ['bed-blower', 'Landscape mulch blower truck service', 161, 'cu yd', 'Dark shredded bark · 3″ across all eight beds']
  ]),
  ...holidayDecor
]);

const byId = new Map(items.map(item => [item.id, item]));

export function headland(lane = 20) {
  if (![16, 20, 24].includes(lane)) throw Error('Select a 16, 20 or 24 ft lane.');
  return { lane, setback: lane + 5, clear: lane - 3.5 };
}

function validate(item, record) {
  const { qtyBought = 0, estUnitCost = item.estUnitCost } = record;
  if (!Number.isInteger(qtyBought) || qtyBought < 0 || qtyBought > item.qtyNeeded) {
    throw Error('Enter a whole quantity from 0 to ' + item.qtyNeeded + '.');
  }
  if (estUnitCost !== null && (!Number.isFinite(estUnitCost) || estUnitCost < 0 || estUnitCost > 9999999 ||
    Number(estUnitCost.toFixed(2)) !== estUnitCost)) throw Error('Enter a nonnegative unit cost in dollars and cents.');
  return { qtyBought, estUnitCost };
}

function progress(snapshot) {
  const value = snapshot?.App_Settings?.find(row => row.key === progressKey)?.value;
  const data = value ? JSON.parse(value) : { lane: 20, entries: {} };
  if (!data?.entries || typeof data.entries !== 'object' || Array.isArray(data.entries)) {
    throw Error('Invalid saved shopping list. Check Sheets before editing.');
  }
  headland(data.lane);
  return data;
}

function hydrate(item, entries) {
  const record = entries[item.includedIn || item.id] ?? {};
  const { qtyBought, estUnitCost } = validate(item, item.includedIn ? { qtyBought: record.qtyBought } : record);
  const remaining = item.qtyNeeded - qtyBought;
  const cents = estUnitCost === null ? null : remaining * Math.round(estUnitCost * 100);
  return { ...item, estUnitCost, qtyBought, remaining, cents };
}

export function shoppingList(snapshot) {
  const { lane, entries } = progress(snapshot);
  const rows = items.map(item => hydrate(item, entries));
  const open = rows.filter(row => row.remaining && !row.includedIn);
  return {
    rows, headland: headland(lane), purchased: rows.filter(row => !row.remaining).length,
    unpriced: open.filter(row => row.cents === null).length,
    cents: open.reduce((sum, row) => sum + (row.cents ?? 0), 0)
  };
}

export function savePurchase(owner, change) {
  const snapshot = getSnapshot();
  if (!snapshot || state.username !== owner) throw Error('Session changed. Reopen Materials.');
  const data = progress(snapshot);
  if (change.lane !== undefined) data.lane = headland(change.lane).lane;
  else {
    const item = byId.get(change.id);
    if (!item || !['qtyBought', 'estUnitCost'].includes(change.field)) throw Error('Unknown purchase.');
    const key = item.includedIn || item.id;
    const next = { ...data.entries[key], [change.field]: change.value };
    data.entries[key] = validate(byId.get(key), next);
  }
  upsertRow('App_Settings', { key: progressKey, value: JSON.stringify(data) });
}

function csvRow(fields) {
  return fields.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',');
}

export function shoppingCsv(snapshot) {
  const rows = shoppingList(snapshot).rows.filter(row => row.remaining && !row.includedIn);
  const header = ['System', 'Phase', 'Item', 'Needed', 'Bought', 'To buy', 'Unit', 'USD per unit', 'Remaining USD', 'Specification'];
  const lines = rows.map(row => csvRow([systems[row.system][0], row.phaseStage, row.name, row.qtyNeeded,
    row.qtyBought, row.remaining, row.unit, row.estUnitCost, row.cents === null ? '' : (row.cents / 100).toFixed(2), row.specNote]));
  return [csvRow(header), ...lines].join('\r\n');
}
