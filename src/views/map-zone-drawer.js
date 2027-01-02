import { icon, iconLabel, keyButton } from '../ui/icons.js';
import { farmPhotos } from '../core/farm-photos-catalog.js';
import { placePhoto } from './property-media-hub.js';
import { mountView as mountPool } from './pool-hangout-panel.js';
import { getSnapshot } from '../core/cfo-data-client.js';
import { plantGuide, targetRange, timeline } from '../engine/agronomy-lifecycle-engine.js';
import { nextValue } from '../ui/fast-keypad.js';
import { areaNotes, capacityNote, resolveZone } from '../core/zone-code-registry.js';
import { counts, setCount, stages } from './property-plan-svg.js';

const css = `
.field-map .zone-sheet{padding-top:0;background:var(--bg-obsidian);overscroll-behavior:contain}
.zone-sheet .zone-heading{position:sticky;top:0;z-index:1;background:var(--bg-obsidian);
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--edge)}
.zone-sheet [data-log]{margin-top:12px;padding:12px}
.zone-sheet [data-save]{width:100%}
.zone-sheet [data-guide] a{display:flex;margin-top:10px}
.zone-sheet [data-guide]{max-height:240px;overflow:auto;background:var(--slate);border-radius:12px;padding:0 12px}
.zone-sheet [data-guide] section{padding:12px 0;border-bottom:1px solid var(--edge)}
.zone-sheet p{margin:6px 0}
.zone-sheet [data-keys]{display:grid;gap:6px;margin:10px 0;grid-template-columns:repeat(3,minmax(0,1fr))}
.zone-sheet [data-stages] button{display:grid;justify-content:stretch;gap:2px;font-size:13px;padding:10px 4px}
.zone-sheet [data-stages] b{font-size:18px}
.zone-sheet [data-log] output{font-size:22px;font-weight:bold;min-width:3ch;text-align:center;flex:1;color:#ff8585}
`;

function drawer() {
  return `<style>${css}</style>
    <div class="zone-heading"><strong id="field-title"></strong><button class="cfo-btn-secondary" data-close>${icon('close')} Close</button></div>
    <div data-placed hidden></div><small data-photo-note></small>
    <p data-info></p><p data-capacity style="color:#ffb987"></p><button data-focus-block>Zoom to block</button>
    <button class="cfo-btn-primary" data-build hidden>${icon('waves')} Open 27.PH-POOL Build Plan &amp; Takeoff</button>
    <div data-takeoff hidden></div>
    <div class="cfo-card" data-log>
      <label class="cfo-field">Crop block<select></select></label><p data-variety></p>
      <progress class="cfo-progress-bar" aria-label="Planted / Target"></progress>
      <div data-guide></div>
      <div class="cfo-metric-grid" data-stages>${stages.map(stage => `<button data-stage="${stage}"><span>${stage}</span><b>0</b></button>`).join('')}</div>
      <div class="field-line">
        <button data-step="-1">−1</button><output aria-label="New total"></output><button data-step="1">+1</button>
      </div>
      <div data-keys>${[1,2,3,4,5,6,7,8,9,'Clear',0,'⌫'].map(keyButton).join('')}</div>
      <button class="cfo-btn-primary" data-save>Set total</button>
      <span role="status"></span>
    </div>`;
}

function currentBlock(dialog, rows) {
  const id = dialog.querySelector('select').value;
  return rows.find(row => row.id === id);
}

function showGuide(node, id, area) {
  const key = area.id + '/' + id;
  if (node.dataset.block === key) return;
  node.dataset.block = key;
  const plants = plantGuide(id).filter(plant => plant.area.id === area.id);
  const sections = plants.map(plant => {
    const section = document.createElement('section');
    const title = document.createElement('b');
    title.textContent = plant.badge + ' · ' + plant.name;
    const text = document.createElement('p');
    text.textContent = `Target pH ${targetRange(plant)} · ${timeline(plant)}`;
    const link = document.createElement('a');
    link.className = 'cfo-btn-primary';
    link.href = '#agronomy/' + plant.id;
    iconLabel(link, 'leaf', 'Open Full Plant SOP');
    link.setAttribute('aria-label', 'Open Full Plant SOP for ' + plant.name);
    section.append(title, text, link);
    return section;
  });
  node.hidden = !sections.length;
  node.replaceChildren(...sections);
  node.scrollTop = 0;
}

export function patchDrawer(dialog, rows) {
  if (dialog.querySelector('[data-log]').hidden) return;
  const block = currentBlock(dialog, rows);
  if (!block) return;
  const values = counts(block);
  const buttons = dialog.querySelectorAll('[data-stage]');
  for (const [i, button] of buttons.entries()) {
    const active = stages[i] === dialog.dataset.stage;
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('b').textContent = values[i];
    if (active && !dialog.dataset.editing) dialog.querySelector('output').value = values[i];
  }
  const planted = values[stages.indexOf('Planted')];
  const progress = dialog.querySelector('progress');
  progress.max = block.quantity;
  progress.value = planted;
  dialog.querySelector('[data-variety]').textContent = `${block.variety} · Planted / Target · ${planted} / ${block.quantity}`;
}

function showPlacement(dialog) {
  const note = dialog.querySelector('[data-photo-note]');
  let photos = [];
  try {
    photos = farmPhotos(getSnapshot());
    note.textContent = '';
  } catch (error) {
    note.textContent = 'Photos unavailable. ' + error.message;
  }
  const pool = dialog.dataset.area === '27.PH-POOL';
  placePhoto(dialog.querySelector('[data-placed]'), photos, pool ? 'POOL_BUILD' : dialog.dataset.focus);
}

function resetInput(dialog, stage) {
  delete dialog.dataset.editing;
  dialog.dataset.stage = stage;
  dialog.querySelector('[role=status]').textContent = '';
  const area = resolveZone(dialog.dataset.area).areas[0];
  const id = dialog.querySelector('select').value;
  const lot = area.lots.find(item => item.id === id);
  dialog.dataset.focus = lot?.code ?? area.code;
  showPlacement(dialog);
  showGuide(dialog.querySelector('[data-guide]'), id, area);
  patchDrawer(dialog, getSnapshot().Crop_Blocks);
}

function blockLabel(area, row) {
  const lot = area.lots.find(item => item.id === row.id);
  const prefix = lot ? lot.code + ' · ' + lot.quantity : 'Shared zone total · ' + row.quantity.toLocaleString('en-US');
  return prefix + ' · ' + row.crop + ' · ' + row.variety;
}

function openArea(dialog, id, selected) {
  const area = resolveZone(id).areas[0];
  const rows = (getSnapshot()?.Crop_Blocks ?? []).filter(row => area.quantity && row.zone_id === area.zoneId);
  dialog.dataset.area = area.id;
  dialog.querySelector('[data-build]').hidden = area.code !== '27.PH-POOL';
  dialog.querySelector('[data-takeoff]').hidden = true;
  dialog.querySelector('strong').textContent = area.label;
  dialog.querySelector('[data-info]').textContent = area.code === '27.PH-POOL'
    ? '472620 farmhouse · oval pool, sunken terrace, waterfall and pavilion' : areaNotes(area);
  dialog.querySelector('[data-capacity]').textContent = capacityNote(area, getSnapshot());
  dialog.dataset.focus = area.code;
  dialog.querySelector('[data-log]').hidden = !rows.length;
  const select = dialog.querySelector('select');
  select.replaceChildren(...rows.map(row => new Option(blockLabel(area, row), row.id)));
  if (rows.some(row => row.id === selected)) select.value = selected;
  if (rows.length) resetInput(dialog, stages[0]);
  else showPlacement(dialog);
  dialog.showModal();
  dialog.scrollTop = 0;
}

function commitCount(dialog, step) {
  const row = currentBlock(dialog, getSnapshot().Crop_Blocks);
  const stage = dialog.dataset.stage;
  const message = dialog.querySelector('[role=status]');
  const draft = dialog.querySelector('output').value;
  if (!step && !draft) {
    message.textContent = 'Enter a total, including 0 to reset.';
    return;
  }
  try {
    const value = step ? counts(row)[stages.indexOf(stage)] + step : Number(draft);
    setCount(row.id, stage, value);
    resetInput(dialog, stage);
    message.textContent = stage + ' recorded on this device.';
  } catch (error) {
    message.textContent = error.message;
  }
}

function bindDrawer(dialog, focus) {
  dialog.querySelector('[data-focus-block]').onclick = () => {
    dialog.close();
    focus(dialog.dataset.focus);
  };
  dialog.querySelector('select').onchange = () => resetInput(dialog, dialog.dataset.stage);
  dialog.onclick = event => {
    const data = event.target.closest('button')?.dataset;
    if (!data) return;
    if ('close' in data) dialog.close();
    if (data.stage) resetInput(dialog, data.stage);
    if (data.step || 'save' in data) commitCount(dialog, Number(data.step));
    if (!data.key) return;
    const output = dialog.querySelector('output');
    const prior = dialog.dataset.editing || data.key === '⌫' ? output.value : '';
    output.value = data.key === 'Clear' ? '' : nextValue(prior, data.key).slice(0, 6);
    dialog.dataset.editing = 'yes';
    dialog.querySelector('[role=status]').textContent = 'Set total to record this count.';
  };
}

export function mountView(container, ctx) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cfo-modal-dark zone-sheet';
  dialog.setAttribute('aria-labelledby', 'field-title');
  dialog.innerHTML = drawer();
  const panel = dialog.querySelector('[data-takeoff]');
  let refreshPool;
  dialog.querySelector('[data-build]').onclick = event => {
    event.currentTarget.hidden = true;
    panel.hidden = false;
    if (refreshPool) refreshPool();
    else refreshPool = mountPool(panel, ctx);
  };
  bindDrawer(dialog, ctx.focus);
  container.append(dialog);
  return {
    open(id, selected) {
      if (getSnapshot() || id === '27.PH-POOL') openArea(dialog, id, selected);
      else ctx.message.textContent = 'Open a family session to view zone details.';
    },
    refresh(rows) {
      if (dialog.open && !panel.hidden) refreshPool();
      if (!dialog.open) return;
      showPlacement(dialog);
      patchDrawer(dialog, rows);
    },
    close: () => dialog.close()
  };
}
