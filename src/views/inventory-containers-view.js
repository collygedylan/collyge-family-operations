import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { nextValue } from '../ui/fast-keypad.js';
import {
  cropChoices, harvestCounts, linerCounts, moveLiners, parReport, picking, pipeline,
  saveField, savePicking, shoppingList, today
} from '../engine/inventory-par-engine.js';
import { mountView as mountPar, patchPar } from './container-par-card.js';

const tabs = ['🍒 Field Picking & Stand', '🌱 30x84 GH Propagation', '📦 Containers & Supplies Par'];
const css = `
.cfo-stock{--pine:#174539;--line:#d1dcd3;background:#f4f6f0;color:#17332c;line-height:1.4;
  border-radius:16px;padding:clamp(9px,2vw,22px);text-align:left}
.cfo-stock *{box-sizing:border-box}
.cfo-stock [hidden],.cfo-stock [role=status]:empty{display:none!important}
.cfo-stock h3,.cfo-stock p{margin:0;color:inherit}
.cfo-stock :is(button,select,input,textarea){background:white;border:1px solid #b6c7bc;padding:9px;
  border-radius:10px;color:inherit;font:inherit;font-size:16px;min-width:0;min-height:46px}
.cfo-stock :is(input,select,textarea){width:100%}
.cfo-stock input{font-variant-numeric:tabular-nums}
.cfo-stock input:invalid{border:2px solid #a01836}
.cfo-stock button{cursor:pointer;touch-action:manipulation;font-weight:650}
.cfo-stock button:is([aria-pressed=true],.iv-primary){background:var(--pine);border-color:var(--pine);color:white}
.cfo-stock button:disabled{opacity:.6;cursor:default}
.cfo-stock button:active{filter:brightness(.88)}
.cfo-stock :focus-visible{outline:3px solid #dd892f;outline-offset:2px}
.cfo-stock nav{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.cfo-stock nav button{flex:1 1 160px;font-size:14px}
.cfo-stock [role=status]{position:sticky;top:0;z-index:2;background:#173c33;color:white;padding:10px;border-radius:9px}
.cfo-stock [role=status][data-error=true]{background:#912136}
.cfo-stock :is(article,[data-tracker],[data-par]){display:grid;gap:12px;min-width:0}
.cfo-stock article{background:#fff;border:1px solid var(--line);border-radius:14px;padding:15px;align-content:start}
.cfo-stock label{font-size:14px;font-weight:650;min-width:0}
.cfo-stock label :is(input,select){display:block;margin-top:4px}
.cfo-stock [data-tracker]{grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))}
.cfo-stock .iv-grid{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
.cfo-stock [data-metrics] button{display:grid;gap:5px;text-align:left;font-size:14px}
.cfo-stock [data-metrics] b{font-size:24px;overflow-wrap:anywhere}
.cfo-stock [data-metrics] button:last-child{grid-column:1/-1}
.cfo-stock .iv-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.cfo-stock .iv-pad button{font-size:18px}
.cfo-stock [data-value]{font-size:26px;font-weight:700;text-align:right;padding:10px}
.cfo-stock [data-supplies]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
.cfo-stock [data-supply]{border-top:5px solid #adb5b1}
.cfo-stock [data-status=HOLD]{border-top-color:#16824b}
.cfo-stock [data-status=WATCH]{border-top-color:#d99108}
.cfo-stock [data-status=REORDER]{border-top-color:#b32235}
.cfo-stock [data-status=REORDER] [data-badge]{color:#a61c32}
.cfo-stock .iv-budget{border-left:6px solid var(--pine)}
.cfo-stock p{font-size:14px}
`;

function tracker(greenhouse) {
  const fields = greenhouse ? pipeline : picking;
  const help = greenhouse
    ? 'Start liners in Mist, then move them one stage at a time. Moving into #1 or #3 uses one pot per liner.'
    : 'Set each count separately. Picked, Sold/U-Pick and Cull reset daily in Central time. Field and stand stock carry over.';
  return `<article>
      <label>Crop block<select></select></label>
      <p data-caption></p>
      <div class="iv-grid" data-metrics>
        ${fields.map((field, i) => `<button data-index="${i}">${field}<b></b></button>`).join('')}
      </div>
      <p>${help}</p>
    </article>
    <article>
      <h3 data-operation></h3>
      <input type="text" inputmode="numeric" autocomplete="off" aria-label="Count" data-value placeholder="Enter count">
      <div class="iv-pad">
        ${[1,2,3,4,5,6,7,8,9,'Clear',0,'⌫'].map(key => `<button data-key="${key}">${key}</button>`).join('')}
      </div>
      ${greenhouse ? '' : '<div class="iv-grid"><button data-step="-1">−1</button><button data-step="1">+1</button></div>'}
      <button class="iv-primary" data-save></button>
    </article>`;
}

function layout() {
  return `<style>${css}</style>
    <nav aria-label="Inventory views">${tabs.map((name, i) => `<button data-tab="${i}">${name}</button>`).join('')}</nav>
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
    if (state.tab === 2) {
      const report = parReport(snapshot);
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
  root.className = 'cfo-stock';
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
