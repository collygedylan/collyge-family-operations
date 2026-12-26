import { getSnapshot } from '../core/cfo-data-client.js';
import { plantGuide, targetRange, timeline } from '../engine/agronomy-lifecycle-engine.js';
import { nextValue } from '../ui/fast-keypad.js';
import { areas, counts, setCount, stages } from './property-plan-svg.js';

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
.zone-sheet output{font-size:22px;font-weight:bold;min-width:3ch;text-align:center;flex:1;color:#ff8585}
`;

function drawer() {
  return `<style>${css}</style>
    <div class="zone-heading"><strong id="field-title"></strong><button class="cfo-btn-secondary" data-close>✕ Close</button></div>
    <p data-info></p>
    <div class="cfo-card" data-log>
      <label class="cfo-field">Crop block<select></select></label><p data-variety></p>
      <progress class="cfo-progress-bar" aria-label="Planted / Target"></progress>
      <div data-guide></div>
      <div class="cfo-metric-grid" data-stages>${stages.map(stage => `<button data-stage="${stage}"><span>${stage}</span><b>0</b></button>`).join('')}</div>
      <div class="field-line">
        <button data-step="-1">−1</button><output aria-label="New total"></output><button data-step="1">+1</button>
      </div>
      <div data-keys>${[1,2,3,4,5,6,7,8,9,'Clear',0,'⌫'].map(key => `<button data-key="${key}">${key}</button>`).join('')}</div>
      <button class="cfo-btn-primary" data-save>Set total</button>
      <span role="status"></span>
    </div>`;
}

function currentBlock(dialog, rows) {
  const id = dialog.querySelector('select').value;
  return rows.find(row => row.id === id);
}

function showGuide(node, id) {
  if (node.dataset.block === id) return;
  node.dataset.block = id;
  const sections = plantGuide(id).map(plant => {
    const section = document.createElement('section');
    const title = document.createElement('b');
    title.textContent = `${plant.name} · ${plant.qty.toLocaleString('en-US')}`;
    const text = document.createElement('p');
    text.textContent = `Target pH ${targetRange(plant)} · ${timeline(plant)}`;
    const link = document.createElement('a');
    link.className = 'cfo-btn-primary';
    link.href = '#agronomy/' + plant.id;
    link.textContent = '🌱 Open Full Plant SOP';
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

function resetInput(dialog, stage) {
  delete dialog.dataset.editing;
  dialog.dataset.stage = stage;
  dialog.querySelector('[role=status]').textContent = '';
  showGuide(dialog.querySelector('[data-guide]'), dialog.querySelector('select').value);
  patchDrawer(dialog, getSnapshot().Crop_Blocks);
}

function openArea(dialog, id) {
  const { Zones, Crop_Blocks } = getSnapshot();
  const zone = Zones.find(item => item.id === id);
  const area = areas.find(item => item.id === id);
  const rows = Crop_Blocks.filter(row => row.zone_id === id && id !== 'DAD_EXCLUSION');
  dialog.querySelector('strong').textContent = zone?.name || area.label;
  const description = zone?.description ?? '';
  const text = description.split(' · ')[1] || description || 'Building · no planting';
  const deck = area.slope === 'east' ? ' BigDog decks · 42″ / 60″ / 72″' : '';
  dialog.querySelector('[data-info]').textContent = text + deck;
  dialog.querySelector('[data-log]').hidden = !rows.length;
  const select = dialog.querySelector('select');
  select.replaceChildren(...rows.map(row => new Option(row.crop + ' · ' + row.variety, row.id)));
  resetInput(dialog, stages[0]);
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

function bindDrawer(dialog) {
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
  bindDrawer(dialog);
  container.append(dialog);
  return {
    open(id) {
      if (getSnapshot()) openArea(dialog, id);
      else ctx.message.textContent = 'Open a family session to view zone details.';
    },
    refresh(rows) {
      if (dialog.open) patchDrawer(dialog, rows);
    },
    close: () => dialog.close()
  };
}
