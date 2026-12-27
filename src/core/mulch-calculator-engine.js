import { logPlantPickup, logPlantsPlanted, waitingToPlant } from '../engine/dynamic-cutting-engine.js';
import { state } from './state.js';
import { containers, harvestEstimate, readPlantTags, tagStatuses, tagTier } from './plant-tag-registry.js';
import { plantGuide, today } from '../engine/agronomy-lifecycle-engine.js';

export const rejectedWoods = [
  'Black Walnut — juglone toxicity',
  'Dyed Pallet/Scrap',
  'Fine Sawdust/Shavings',
  'Fresh Green Cedar on Young Liners'
];

const isTree = row => row.staggerWave === 'CONIFER' || /^(2[7-9]|3[01])\.CT-/.test(row.blockCode);
const discArea = width => Math.PI * (width / 2) ** 2;

export function mulchProfile(blockCode, row = plantGuide(blockCode)[0]) {
  if (row?.isPottedContainerCrop || !row?.mulchDepthIn) return null;
  const mode = row.mulchMode === 'ring' ? 'ring' : 'strip';
  let guide = 'Keep mulch clear of stems and crowns. Pin inline drip on top.';
  if (isTree(row)) guide = 'Compare a 3′ strip with individual 3.5′ rings.';
  if (blockCode === '27.BR-BLU') guide = 'Acidic mulch pH 4.0–4.5. NEVER use hardwood mulch on blueberries.';
  if (mode === 'ring' && !isTree(row)) guide = 'Keep mulch clear of the trunk flare and graft.';
  return { wood: row.mulchWoodType, depthIn: row.mulchDepthIn, guide, spacingFt: row.inRowSpacingFt,
    mode, gapIn: row.trunkGapIn, widthFt: row.mulchStripWidthFt || 3, diameterFt: row.mulchRingDiamFt || 3.5 };
}

function plantArea(row) {
  if (row.mulchMode === 'bed') {
    // Each bed is shared. Use its full catalog population even when viewing a single cultivar.
    const total = row.bedGoalQty ?? plantGuide(row.blockCode).reduce((n, card) => n + card.maxGoalQty, 0);
    return row.bedLengthFt * row.bedWidthFt / (total || row.maxGoalQty || 1);
  }
  if (row.mulchMode === 'ring' || isTree(row)) return discArea(row.mulchRingDiamFt);
  return row.mulchStripWidthFt * row.inRowSpacingFt;
}

function volumePairs(feet) {
  const result = {};
  for (const [key, value] of Object.entries(feet)) {
    const volume = key.endsWith('Potting') ? Number(value.toFixed(2)) : value;
    result[key + 'CuFt'] = volume;
    result[key + 'CuYd'] = volume / 27;
  }
  return { ...result, pottingMediaCuFt: result.maxGoalPottingCuFt, pottingMediaCuYd: result.maxGoalPottingCuYd };
}

const perPlant = row => !row.isPottedContainerCrop && row.mulchDepthIn ? plantArea(row) * row.mulchDepthIn / 12 : 0;

function cardFeet(row, ring) {
  const strip = !row.isPottedContainerCrop && isTree(row) ? row.mulchStripWidthFt * row.inRowSpacingFt * row.mulchDepthIn / 12 : ring;
  const media = row.isPottedContainerCrop ? row.pottingMediaPerPotCuFt : 0;
  const picked = row.pickedUpQty ?? 0;
  const waiting = waitingToPlant(row);
  const goal = row.maxGoalQty ?? 0;
  return {
    onSitePotting: picked * media, waitingPotting: waiting * media, maxGoalPotting: goal * media,
    pickedUp: picked * ring, waiting: waiting * ring, maxGoal: goal * ring,
    ring: goal * ring, strip: goal * strip, pickedUpRing: picked * ring, pickedUpStrip: picked * strip,
    waitingRing: waiting * ring, waitingStrip: waiting * strip
  };
}

export function computeCardMulchVolume(row) {
  const perPlantCuFt = perPlant(row);
  return { perPlantCuFt, ...volumePairs(cardFeet(row, perPlantCuFt)) };
}

function accumulate(groups, key, feet) {
  const totals = groups[key] ??= {};
  for (const [name, amount] of Object.entries(feet)) totals[name] = (totals[name] ?? 0) + amount;
}

function volumes(groups) {
  return Object.fromEntries(Object.entries(groups).map(([key, feet]) => [key, volumePairs(feet)]));
}

export function summarizeMulchByBlockAndPhase(rows) {
  const blocks = Object.create(null);
  const phases = Object.create(null);
  for (const row of rows) {
    if (row.plantingType === 'WOODSHOP') continue;
    const feet = cardFeet(row, perPlant(row));
    accumulate(blocks, row.blockCode, feet);
    accumulate(phases, row.plantingType + ':' + row.phaseStage, feet);
  }
  return { byBlock: volumes(blocks), byPhase: volumes(phases) };
}

function measure(value, label, zero = false) {
  const n = Number(value);
  if (!String(value ?? '').trim() || !Number.isFinite(n) || n < 0 || (!zero && !n)) {
    throw Error('Check ' + label + '.');
  }
  return n;
}

export function mulchEstimate(areaSqFt, depthIn, pricePerYard = 0) {
  const cubicYards = measure(areaSqFt, 'area') * measure(depthIn, 'depth') / 324;
  const cost = cubicYards * measure(pricePerYard, 'price per yard', true);
  if (!Number.isFinite(cost)) throw Error('Estimate too large.');
  return { areaSqFt, cubicYards, tandemLoads: Math.ceil(cubicYards / 15),
    semiLoads: Math.ceil(cubicYards / 80), bulkCost: Math.round(cost * 100) / 100 };
}

export function calculateMulch({ count, mode, spacingFt, widthFt = 3, diameterFt = 3.5, gapIn = 0, depthIn, pricePerYard }) {
  const plants = measure(count, 'plant count');
  if (!Number.isSafeInteger(plants)) throw Error('Enter a whole plant count.');
  const gap = measure(gapIn, 'bare gap', true) / 12;
  let area;
  if (mode === 'strip') {
    const width = measure(widthFt, 'strip width');
    const length = measure(spacingFt, 'in-row spacing');
    if (gap * 2 >= Math.min(width, length)) throw Error('Bare gaps must fit inside the strip.');
    area = width * length;
  } else if (mode === 'ring') {
    const diameter = measure(diameterFt, 'ring diameter');
    if (gap * 2 >= diameter) throw Error('Bare gap must fit inside the ring.');
    area = discArea(diameter);
  } else throw Error('Choose strip or ring.');
  return mulchEstimate(plants * (area - Math.PI * gap ** 2), depthIn, pricePerYard);
}

const panelCss = `
.item-sheet:has(.plant-panel > details[open]) > .line:first-of-type { position:sticky; top:-14px; background:#26090d; z-index:2; }
.plant-panel details { scroll-margin-top:64px; }
.item-sheet:has(.plant-panel > details[open]) { grid-template-rows:auto minmax(0,1fr); }
.item-sheet .plant-panel:has(> details[open]) ~ * { display:none; }
.plant-panel { display:grid; gap:6px; min-width:0; align-content:start; }
.plant-panel > details { min-width:0; border:1px solid #56333b; border-radius:11px; background:#171219; padding:10px; }
.plant-panel summary { cursor:pointer; font-weight:700; font-size:14px; color:#ffccd5; }
.plant-panel form, .plant-panel .pair { display:grid; gap:8px; margin-top:9px; }
.plant-panel .pair { grid-template-columns:repeat(2,minmax(0,1fr)); }
.plant-panel :is(input,select,label,button) { min-width:0; width:100%; }
.plant-panel :is(output,p,li) { font-size:13px; line-height:1.5; }
.plant-panel output { white-space:pre-line; display:block; color:#ffdda4; }
.plant-panel .record { margin-top:8px; border-top:1px solid #50323a; padding-top:9px; }
.plant-panel .record summary { font-size:13px; overflow-wrap:anywhere; }
.plant-panel .record p { white-space:pre-wrap; overflow-wrap:anywhere; }
.plant-panel .record form { grid-template-columns:1fr 1fr; align-items:end; }
.plant-panel [role=alert] { color:#ffadbb; }
`;

function field(label, name, value = '', step = '0.01', required = true) {
  const min = step === '1' ? 1 : 0;
  return `<label>${label}<input name="${name}" type="number" inputmode="decimal" min="${min}" step="${step}"
    value="${value}" ${required ? 'required' : ''}></label>`;
}

function choices(label, name, options) {
  return `<label>${label}<select name="${name}">${options.map(s => '<option>' + s + '</option>').join('')}</select></label>`;
}

function renderEstimate(form, row) {
  const output = form.querySelector('output');
  try {
    const values = Object.fromEntries(new FormData(form));
    const result = harvestEstimate(row, values.containerSize, values.plantedDate);
    const years = result.estMonthsToHarvest / 12;
    output.textContent = 'Est. years to harvest · ' + years + ' (' + result.estMonthsToHarvest + ' months) · ' + result.estHarvestYear;
    const batch = form.querySelector('[data-batch]');
    if (batch) batch.textContent = '+ Batch Stamp ' + (values.count || 'N') + (values.count === '1' ? ' Tag' : ' Tags');
  } catch (error) {
    output.textContent = error.message;
  }
}

function inputForm(row, editable, original) {
  const form = document.createElement('form');
  const edit = Boolean(original);
  const more = edit ? `
    ${field('Current height (in)', 'currentHeightIn')}${choices('Status', 'status', tagStatuses)}
    ${field('Total harvest (lbs / units)', 'harvestTotalLbs')}${field('Total revenue ($)', 'harvestRevenue')}` :
    field('Batch count', 'count', 1, '1', false);
  form.innerHTML = `<div class="pair">
    ${field('Planted height (in)', 'plantedHeightIn')}${choices('Container size', 'containerSize', containers)}
    ${field('Plant unit cost ($)', 'plantUnitCost')}${field('Tag cost ($)', 'tagCost', 0)}
    <label>Plant date<input type="date" name="plantedDate" max="${today()}" value="${today()}" required></label>${more}</div>
    <label>Notes<input name="notes" maxlength="180"></label><output aria-live="polite"></output>
    <button class="cfo-btn-primary">${edit ? 'Save tag changes' : '+ Log Individual Plant Tag'}</button>
    ${edit ? '' : '<button data-batch></button>'}<div role="alert"></div>`;
  if (edit) {
    for (const control of form.elements) {
      if (Object.hasOwn(original, control.name)) control.value = original[control.name];
    }
  }
  for (const button of form.querySelectorAll('button')) button.disabled = !editable;
  form.oninput = () => renderEstimate(form, row);
  renderEstimate(form, row);
  return form;
}

function harvestForm() {
  const form = document.createElement('form');
  form.innerHTML = field('Add lbs / units', 'addYield') + field('Add revenue ($)', 'addRevenue', 0)
    + '<button>+ Harvest lbs</button><div role="alert"></div>';
  form.elements.addYield.min = '0.01';
  return form;
}

function bindSave(form, panel, original, harvest = false) {
  form.onsubmit = event => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(form));
    const count = event.submitter?.hasAttribute('data-batch') ? Number(input.count) : 1;
    try {
      const saved = panel.save(input, count, original, harvest);
      const action = original ? 'Updated ' : 'Logged ' + saved.length + ' · ';
      renderTags(panel, action + saved[0].tagId + (saved.length > 1 ? ' – ' + saved.at(-1).tagId : ''));
    } catch (error) {
      form.querySelector('[role=alert]').textContent = error.message;
    }
  };
}

function individual(tag, panel) {
  const entry = document.createElement('details');
  entry.className = 'record';
  entry.dataset.tagId = tag.tagId;
  const summary = document.createElement('summary');
  summary.textContent = tag.tagId + ' · ' + tag.currentHeightIn + '″ · ' + tag.harvestTotalLbs + ' lbs / units';
  entry.append(summary);
  entry.ontoggle = () => {
    if (!entry.open || entry.childElementCount > 1) return;
    const info = document.createElement('p');
    info.textContent = [tag.status, tag.plantedDate, tag.containerSize, 'Planted ' + tag.plantedHeightIn + '″',
      'Harvest ' + tag.estHarvestYear, '$' + tag.harvestRevenue.toFixed(2) + ' earned', tag.notes].filter(Boolean).join(' · ');
    entry.append(info);
    if (!panel.editable) return;
    const quick = harvestForm();
    const edit = document.createElement('details');
    edit.innerHTML = '<summary>Edit planting, height, yield or status</summary>';
    const form = inputForm(panel.row, true, tag);
    bindSave(quick, panel, tag, true);
    bindSave(form, panel, tag);
    edit.append(form);
    entry.append(quick, edit);
  };
  return entry;
}

function renderTags(panel, message = '') {
  const { host, row, editable } = panel;
  const tags = readPlantTags().filter(tag => tag.itemCode === row.itemCode);
  const list = document.createElement('div');
  const tier = tagTier(row.blockCode).startsWith('TIER_1') ? 'Tier 1 · Aluminum + resin' : 'Tier 2 · Thermal poly wrap';
  host.innerHTML = `<p>${tier} · ${tags.length} / ${row.targetQty} tagged</p><output aria-live="polite"></output>`;
  host.querySelector('output').textContent = message || (editable ? 'Sync before switching devices.' : 'Read only · Sign in with edit access on an open row.');
  if (tags.length < row.targetQty) {
    const form = inputForm(row, editable);
    bindSave(form, panel);
    host.append(form);
  }
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Find a tag ID';
  search.setAttribute('aria-label', search.placeholder);
  search.oninput = () => {
    const term = search.value.trim().toUpperCase();
    list.replaceChildren(...tags.filter(t => t.tagId.includes(term)).map(tag => individual(tag, panel)));
  };
  if (tags.length) host.append(search, list);
  search.oninput();
  if (message) host.parentElement.scrollIntoView({ block: 'start' });
}

function updateMulch(form, bedArea) {
  const input = Object.fromEntries(new FormData(form));
  const output = form.querySelector('output');
  if (!bedArea) {
    form.querySelector('[data-strip]').hidden = input.mode !== 'strip';
    form.querySelector('[data-ring]').hidden = input.mode !== 'ring';
  }
  try {
    const result = bedArea ? mulchEstimate(bedArea, input.depthIn, input.pricePerYard) : calculateMulch(input);
    const cost = result.bulkCost.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    output.textContent = (result.cubicYards * 27).toFixed(1) + ' cu ft / ' + result.cubicYards.toFixed(1) + ' cu yd · ' + result.tandemLoads + ' tandem (15 yd³) or '
      + result.semiLoads + ' walking-floor semi (80 yd³) · ' + cost;
  } catch (error) {
    output.textContent = error.message;
  }
}

function mulchForm(profile, row) {
  const form = document.createElement('form');
  const bedArea = row.bedLengthFt * row.bedWidthFt;
  const dimensions = bedArea ? `<p>Full shared bed · ${row.bedLengthFt} × ${row.bedWidthFt} ft</p>` :
    `<div class="pair">${field('Plant count', 'count', Number(row.targetQty), '1')}
    <label>Coverage<select name="mode"><option value="strip">Continuous strip</option><option value="ring">Individual rings</option></select></label>
    ${field('Bare gap (in)', 'gapIn', profile.gapIn)}</div>
    <div data-strip><div class="pair">${field('Strip width (ft)', 'widthFt', profile.widthFt)}${field('In-row spacing (ft)', 'spacingFt', profile.spacingFt)}</div></div>
    <div data-ring>${field('Ring diameter (ft)', 'diameterFt', profile.diameterFt, 'any')}</div>`;
  form.innerHTML = `${dimensions}${field('Depth (in)', 'depthIn', profile.depthIn)}
    ${field('Bulk price per cu yd ($)', 'pricePerYard', 0)}<output aria-live="polite"></output>`;
  if (!bedArea) form.elements.mode.value = profile.mode;
  form.oninput = () => updateMulch(form, bedArea);
  form.onsubmit = event => event.preventDefault();
  updateMulch(form, bedArea);
  return form;
}

export function focusPlantTag(dialog, tagId) {
  const target = [...dialog.querySelectorAll('[data-tag-id]')].find(record => record.dataset.tagId === tagId);
  if (!target) return;
  target.closest('[data-tags]').parentElement.open = true;
  target.open = true;
  target.querySelector('summary').focus({ preventScroll: true });
  target.scrollIntoView({ block: 'center' });
}

function nextStep(plan) {
  if (!plan.cuttingsToHarvest || !plan.onSiteQty) return plan.toReachGoalShort;
  return `${plan.toReachGoalShort} cuttings · Stick ${plan.linersToStick} liners · ${plan.cuttingsPerMother} cuttings per mother`;
}

function mulchText(vol, name) {
  return vol[name + 'CuFt'].toFixed(1) + ' cu ft / ' + vol[name + 'CuYd'].toFixed(2) + ' cu yd';
}

function renderProgress(output, row) {
  const { progressPlan: plan, mulchVol: vol } = row;
  const planted = row.isPottedContainerCrop ? 'In final pots' : 'Planted in ground';
  const lines = [
    `Full production goal · ${plan.fullProdGoalQty} · ${plan.goalPlantedPct}% planted`,
    `Mothers/starters on site · ${plan.onSiteQty} · Waiting in pots · ${plan.waitingQty}`,
    `${planted} · ${plan.stagedRatio} (${plan.stagedPct}% of on-site plants)`, nextStep(plan)
  ];
  if (row.isPottedContainerCrop) lines.push(
    `${row.finalContainerLabel} · ${vol.maxGoalCuFt} cu ft mulch · ${row.pottingMediaPerPotCuFt} cu ft per pot`, row.pottingMediaType,
    'On-site mix · ' + mulchText(vol, 'onSitePotting'), 'Full goal mix · ' + mulchText(vol, 'maxGoalPotting'),
    row.polyLateralSize + ' + ' + row.emitterSpec);
  else lines.push(
    `Gross mulch${isTree(row) ? ' · Rings' : ''} · ${vol.perPlantCuFt.toFixed(2)} cu ft per plant`,
    'Picked up · ' + mulchText(vol, 'pickedUp'), 'Waiting · ' + mulchText(vol, 'waiting'),
    'Full goal · ' + mulchText(vol, 'maxGoal'));
  if (row.mulchMode === 'bed') lines.push('Share of bed by cultivar goal.');
  if (isTree(row)) lines.push('Strips · Picked up · ' + mulchText(vol, 'pickedUpStrip'),
    'Waiting · ' + mulchText(vol, 'waitingStrip'), 'Full goal · ' + mulchText(vol, 'strip'));
  output.textContent = lines.join('\n');
}

function progressForm(host, row, editable) {
  const output = host.querySelector('output');
  renderProgress(output, row);
  if (!editable || row.completedLock.locked) return;
  const owner = state.username;
  const form = document.createElement('form');
  form.innerHTML = `<div class="pair">${field('Plants to add', 'delta', '', '1')}
    <label>Date<input type="date" name="date" value="${today()}" required></label></div>
    ${choices('Pickup source', 'source', ['NURSERY', 'PROPAGATED'])}
    <label>Notes<input name="notes" maxlength="180"></label>
    <div class="pair"><button type="submit" value="pickup">+ Picked up</button>
    <button type="submit" value="plant">+ Planted</button></div><div role="alert"></div>`;
  form.onsubmit = event => {
    event.preventDefault();
    const message = form.querySelector('[role=alert]');
    try {
      if (owner !== state.username) throw Error('Session changed. Reopen the plant card.');
      const { delta, ...meta } = Object.fromEntries(new FormData(form));
      const record = event.submitter?.value === 'plant' ? logPlantsPlanted : logPlantPickup;
      const updated = record(row.itemCode, delta, { ...meta, lotCode: row.lotCode });
      renderProgress(output, updated);
      form.elements.delta.value = '';
      form.elements.notes.value = '';
      message.textContent = 'Recorded. Sync before switching devices.';
    } catch (error) {
      message.textContent = error.message;
    }
  };
  host.append(form);
}

export function mountPlantPanel(root, row, editable, save) {
  const profile = mulchProfile(row.blockCode, row);
  root.hidden = !profile && !row.isPottedContainerCrop;
  if (root.hidden) return;
  root.innerHTML = `<style>${panelCss}</style>
    <details name="plant-tools" data-progress><summary>Picked up, planted &amp; max goal</summary><output aria-live="polite"></output></details>
    <details name="plant-tools"><summary>🏷️ Plant Tag Intake &amp; Individual Plants</summary><div data-tags></div></details>
    ${profile ? `<details name="plant-tools"><summary>Mulch calculator</summary><p><b data-wood></b></p><p>${profile.guide}</p>
      <div data-estimate></div><p><b>Rejected woods · Do not use</b></p>
      <ul>${rejectedWoods.map(item => '<li>' + item + '</li>').join('')}</ul></details>` : ''}`;
  progressForm(root.querySelector('[data-progress]'), row, editable);
  if (profile) {
    root.querySelector('[data-wood]').textContent = profile.wood;
    root.querySelector('[data-estimate]').append(mulchForm(profile, row));
  }
  const host = root.querySelector('[data-tags]');
  host.parentElement.hidden = row.plantingType !== 'PRODUCTION';
  if (host.parentElement.hidden) return;
  try {
    renderTags({ host, row, editable, save });
  } catch (error) {
    host.textContent = 'Tags unavailable · ' + error.message;
  }
}
