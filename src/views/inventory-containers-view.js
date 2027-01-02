import { icon, keyButton } from '../ui/icons.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { nextValue } from '../ui/fast-keypad.js';
import {
  cropChoices, harvestCounts, linerCounts, moveLiners, parReport, picking, pipeline,
  saveField, savePicking, shoppingList, today
} from '../engine/inventory-par-engine.js';
import { mountView as mountPar, patchPar } from './container-par-card.js';

const tabs = ['Field Picking & Stand', '30x84 GH Propagation', 'Containers & Supplies Par'];
const css = `
.cfo-stock input:user-invalid{border-color:var(--crimson-glow)}
.cfo-stock nav{margin-bottom:12px}
.cfo-stock :is([data-tracker],[data-par]){display:grid;gap:12px;min-width:0}
.cfo-stock [data-tracker]{grid-template-columns:minmax(0,1fr);align-items:start}
@media(min-width:769px){.cfo-stock [data-tracker]{grid-template-columns:minmax(0,1.35fr) minmax(280px,1fr)}}
.cfo-stock [data-tracker] article{width:100%}
.cfo-stock [data-tracker] p{grid-column:1/-1;line-height:1.5}
.cfo-stock [data-caption]{color:#fdb5b5}
.cfo-stock [data-metrics]{margin:0;grid-template-columns:repeat(2,minmax(0,1fr))}
.cfo-stock .iv-grid{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
.cfo-stock [data-metrics] button{padding:10px}
.cfo-stock [data-metrics] b{font-size:24px;overflow-wrap:anywhere}
.cfo-stock [data-metrics] button:last-child:nth-child(odd){grid-column:1/-1}
.cfo-stock .iv-pad{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.cfo-stock .iv-pad button{font-size:18px;min-height:50px;touch-action:manipulation}
.cfo-stock [data-value]{font-size:26px;font-weight:700;text-align:right;padding:10px}
@media(max-width:420px){.cfo-stock [data-supply] .iv-grid{grid-template-columns:1fr}}
.cfo-stock article[data-status=REORDER]{border-top:3px solid var(--crimson-primary)}
.cfo-stock [data-status=UNSET] [data-badge]{color:#b3bed1;background:var(--slate)}
.cfo-stock article.iv-budget{border-left:4px solid var(--crimson-primary)}
`;

function tracker(greenhouse) {
  const fields = greenhouse ? pipeline : picking;
  const help = greenhouse
    ? 'Start liners in Mist, then move them one stage at a time. Moving into #1 or #3 uses one pot per liner.'
    : 'Set each count separately. Picked, Sold/U-Pick and Cull reset daily in Central time. Field and stand stock carry over.';
  return `<article class="cfo-card">
      <label class="cfo-field">Crop block<select></select></label>
      <p data-caption></p>
      <div class="cfo-metric-grid" data-metrics>
        ${fields.map((field, i) => `<button data-index="${i}"><span>${field}</span><b></b></button>`).join('')}
      </div>
      <p>${help}</p>
    </article>
    <article class="cfo-card">
      <h3 data-operation></h3>
      <input type="text" inputmode="numeric" autocomplete="off" aria-label="Count" data-value placeholder="Enter count">
      <div class="iv-pad">
        ${[1,2,3,4,5,6,7,8,9,'Clear',0,'⌫'].map(keyButton).join('')}
      </div>
      ${greenhouse ? '' : '<div class="iv-grid"><button data-step="-1">−1</button><button data-step="1">+1</button></div>'}
      <button class="cfo-btn-primary" data-save></button>
    </article>`;
}

function layout() {
  return `<style>${css}</style>
    <dl class="cfo-kpi-strip" aria-label="Container and supply levels">
      <div class="cfo-kpi-tile"><dt>Hold</dt><dd data-level="HOLD"></dd></div>
      <div class="cfo-kpi-tile"><dt>Watch</dt><dd data-level="WATCH"></dd></div>
      <div class="cfo-kpi-tile"><dt>Reorder</dt><dd data-level="REORDER"></dd></div>
      <div class="cfo-kpi-tile"><dt>Unset</dt><dd data-level="UNSET"></dd></div>
    </dl>
    <nav class="cfo-tab-bar" aria-label="Inventory views">${tabs.map((name, i) => `<button data-tab="${i}">${icon(['basket', 'leaf', 'box'][i])} ${name}</button>`).join('')}</nav>
    <div role="status"></div>
    <div data-tracker></div>
    <div data-tracker hidden></div>
    <div data-par hidden></div>`;
}

function feedback(root, text, error = false) {
  const status = root.querySelector('[role=status]');
  status.dataset.error = String(error);
  status.textContent = text;
}

function initTracker(panel, snapshot, greenhouse) {
  panel.innerHTML = tracker(greenhouse);
  panel.dataset.index = '0';
  const select = panel.querySelector('select');
  for (const row of cropChoices(snapshot, greenhouse)) {
    select.add(new Option(row.crop + ' · ' + row.variety, row.id));
  }
}

function showPipeline(panel, snapshot, id, index) {
  const pots = ['POT_1', 'POT_3'].map(key => snapshot.Containers_Supplies.find(row => row.id === key));
  const levels = pots.map(pot => String(pot?.quantity ?? '').trim() || 'unset');
  panel.querySelector('[data-caption]').textContent = `Empty pots · #1 ${levels[0]} · #3 ${levels[1]}`;
  const action = index ? pipeline[index - 1] + ' → ' + pipeline[index] : 'Start in Mist';
  panel.querySelector('[data-operation]').textContent = action;
  panel.querySelector('[data-save]').textContent = index ? 'Move liners' : 'Add liners';
  return linerCounts(snapshot, id);
}

function showHarvest(panel, snapshot, id, index) {
  const block = snapshot.Crop_Blocks.find(row => row.id === id);
  const date = today();
  const values = harvestCounts(block, date);
  panel.querySelector('[data-caption]').textContent = 'Westville · ' + date + ' · ' + block.variety;
  panel.querySelector('[data-operation]').textContent = picking[index];
  panel.querySelector('[data-save]').textContent = 'Set total';
  const output = panel.querySelector('[data-value]');
  if (!output.dataset.editing) output.value = values[index];
  return values;
}

function patchTracker(panel, snapshot, greenhouse) {
  const id = panel.querySelector('select').value;
  if (!id) throw Error('No crop blocks available.');
  const index = Number(panel.dataset.index);
  const values = greenhouse ? showPipeline(panel, snapshot, id, index) : showHarvest(panel, snapshot, id, index);
  for (const [i, button] of panel.querySelectorAll('button[data-index]').entries()) {
    button.setAttribute('aria-pressed', String(i === index));
    button.querySelector('b').textContent = values[i];
  }
}

function refresh(state) {
  const snapshot = getSnapshot();
  if (!snapshot) return;
  const panel = state.panels[state.tab];
  try {
    const report = parReport(snapshot);
    for (const tile of state.root.querySelectorAll('[data-level]')) {
      tile.textContent = report.items.filter(item => item.status === tile.dataset.level).length;
    }
    if (state.tab === 2) {
      if (panel.firstChild) patchPar(panel, report);
      else mountPar(panel, report);
    } else {
      if (!panel.firstChild) initTracker(panel, snapshot, state.tab === 1);
      patchTracker(panel, snapshot, state.tab === 1);
    }
  } catch (error) {
    feedback(state.root, error.message, true);
  }
}

function selectTab(state, index) {
  state.tab = index;
  feedback(state.root, '');
  for (const [i, button] of state.root.querySelectorAll('[data-tab]').entries()) {
    button.setAttribute('aria-pressed', String(i === index));
    state.panels[i].hidden = i !== index;
  }
  refresh(state);
}

function selectMetric(state, index) {
  const panel = state.panels[state.tab];
  panel.dataset.index = index;
  const output = panel.querySelector('[data-value]');
  delete output.dataset.editing;
  output.value = '';
  feedback(state.root, '');
  refresh(state);
}

function typeKey(panel, key) {
  const output = panel.querySelector('[data-value]');
  const prior = output.dataset.editing || key === '⌫' ? output.value : '';
  output.value = key === 'Clear' ? '' : nextValue(prior, key);
  output.dataset.editing = 'yes';
}

function record(state, step) {
  const panel = state.panels[state.tab];
  const index = Number(panel.dataset.index);
  const id = panel.querySelector('select').value;
  const output = panel.querySelector('[data-value]');
  if (state.tab === 1) moveLiners(id, index, output.value);
  else {
    const row = getSnapshot().Crop_Blocks.find(item => item.id === id);
    const value = step ? harvestCounts(row)[index] + step : output.value;
    savePicking(id, index, value);
  }
  selectMetric(state, index);
  feedback(state.root, 'Recorded on this device.');
}

async function copyOrders(state) {
  const panel = state.panels[2];
  const invalid = panel.querySelector('input:invalid');
  if (invalid) {
    invalid.reportValidity();
    return;
  }
  const list = shoppingList(parReport(getSnapshot()));
  if (!list) return feedback(state.root, 'No red items to copy.');
  try {
    await navigator.clipboard.writeText(list);
    feedback(state.root, 'Lean shopping list copied.');
  } catch (error) {
    const text = panel.querySelector('textarea');
    text.value = list;
    text.hidden = false;
    text.select();
    feedback(state.root, 'Copy the selected list manually. ' + error.message, true);
  }
}

function handleClick(state, event) {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  try {
    if ('tab' in data) selectTab(state, Number(data.tab));
    if ('index' in data) selectMetric(state, data.index);
    if ('key' in data) typeKey(state.panels[state.tab], data.key);
    if ('step' in data || 'save' in data) record(state, Number(data.step));
    if ('copy' in data) return copyOrders(state).catch(error => feedback(state.root, error.message, true));
  } catch (error) {
    feedback(state.root, error.message, true);
  }
}

function commitField(state, input) {
  if (input.matches('select')) return selectMetric(state, '0');
  if (!input.name) return;
  try {
    const id = input.closest('[data-supply]')?.dataset.supply;
    saveField(id, input.name, input.value);
    delete input.dataset.editing;
    feedback(state.root, 'Recorded on this device.');
  } catch (error) {
    input.setCustomValidity(error.message);
    feedback(state.root, error.message, true);
  }
}

function observe(state, signal) {
  const resume = () => refresh(state);
  const unsubscribe = subscribe(() => {
    if (getSnapshot()) refresh(state);
    else dispose();
  });
  const observer = new MutationObserver(() => {
    if (!state.root.isConnected) dispose();
  });
  function dispose() {
    observer.disconnect();
    unsubscribe();
    window.removeEventListener('focus', resume);
    signal?.removeEventListener('abort', dispose);
  }
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('focus', resume);
  signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page cfo-stock';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const state = { root, panels: root.querySelectorAll('[data-tracker],[data-par]'), tab: 0 };
  root.onclick = event => handleClick(state, event);
  root.onchange = event => commitField(state, event.target);
  root.oninput = event => {
    if (!event.target.matches('input')) return;
    event.target.setCustomValidity('');
    event.target.dataset.editing = 'yes';
  };
  root.onkeydown = event => {
    if (event.key !== 'Enter' || !event.target.matches('input')) return;
    if (event.target.name) event.target.blur();
    else handleClick(state, { target: state.panels[state.tab].querySelector('[data-save]') });
  };
  selectTab(state, 0);
  return observe(state, ctx?.signal);
}
