import { chromeLabel } from '../ui/icons.js';
import { selfFundingPlan } from '../engine/self-funding-phase-engine.js';
import { getSnapshot } from '../core/cfo-data-client.js';
import { baseline, fillEstimate, itemIds, phases, readProgress, saveProgress, slope } from '../core/pool-hangout-plan.js';

const format = value => value.toLocaleString('en-US', { maximumFractionDigits: 1 });

function phaseCard(phase, index) {
  const checks = Object.entries(phase.items).map(([id, title]) =>
    `<label><input type="checkbox" data-check="${id}"><span>${title}</span></label>`);
  return `<details class="take-phase" ${index ? '' : 'open'}>
    <summary><b>${phase.code}</b><output data-score></output><span>${phase.title}</span></summary>
    <label><input type="checkbox" data-check="${phase.code}"><strong>Entire phase complete</strong></label>
    ${checks.join('')}
  </details>`;
}

function calculator() {
  return `<section class="take-calc">
    <h3>Pad lift &amp; fill dirt</h3>
    <label>Average lift <output data-feet></output><input type="range" min="1" max="5" step=".1" data-lift></label>
    <div class="take-ends"><span>1 ft</span><button type="button" data-reset>Use ${baseline} ft baseline</button><span>5 ft</span></div>
    <dl class="cfo-kpi-strip" data-fill></dl>
    <p data-select></p><p data-cap></p><small data-balance></small>
    <small>Loose volume includes 25% extra. Cap stays fixed across the footprint. Confirm actual truck limits and site quantities before ordering.</small>
    <button data-apply class="cfo-btn-primary">Save planned lift</button>
  </section>`;
}

function levels() {
  return `<section class="take-calc"><h3>Laser level · slope</h3>
    <p>Use the same laser height at both ends. A larger end reading indicates a drop toward the south outlet.</p>
    <form data-laser>
      <label>Start rod · ft<input name="start" type="number" min="0" step="any" inputmode="decimal" required></label>
      <label>End rod · ft<input name="end" type="number" min="0" step="any" inputmode="decimal" required></label>
      <label>Run · ft<input name="run" type="number" min=".01" step="any" inputmode="decimal" required></label>
      <output data-grade></output><button class="cfo-btn-primary">Save readings</button>
    </form>
    <b>Sightline target</b>
    <p>Finished pad 3.0–3.5 ft (36–42″) below upper pool coping. Six 7″ rises span 42″. Confirm uniform rise and 11″ treads against the measured drop. Check the planned +7″ to +9″ seated eye clearance against actual water level.</p>
  </section>`;
}

function layout() {
  return `<div class="take-head"><b>27.PH-POOL · 64′ × 32′</b><output data-total></output></div>
    <div data-funding style="overflow-wrap:anywhere"></div>
    <progress max="${itemIds.length}" value="0" aria-label="Build completion"></progress>
    <div role="status" aria-live="polite" data-receipt></div>
    <p><strong>122 LF pressure-treated 6×6 retaining wall</strong> · Centered 6 ft lumber stairs with six steps.</p>
    <p>Planning quantities only. Confirm loads, elevations and details with a site engineer before ordering or building.</p>
    <div class="cfo-grid-2">${calculator()}${levels()}</div>
    <h3>Materials &amp; construction</h3>${phases.map(phaseCard).join('')}`;
}

function showFill(root) {
  const lift = root.querySelector('[data-lift]').valueAsNumber;
  const q = fillEstimate(lift);
  root.querySelector('[data-feet]').textContent = lift.toFixed(1) + ' ft';
  const values = [['Pad · ft²', q.area], ['Compacted · ft³', q.compacted], ['Loose · ft³', q.loose], ['Total · yd³', q.yards]];
  root.querySelector('[data-fill]').innerHTML = values.map(([name, value]) => `<div><dt>${name}</dt><dd>${format(value)}</dd></div>`).join('');
  root.querySelector('[data-select]').textContent = `Select clay/chert · ${format(q.select)} ft³ / ${format(q.selectYards)} yd³ · ~${q.loads} tandem loads at 15 yd³ each.`;
  root.querySelector('[data-cap]').textContent = `¾″ crusher-run limestone cap · ${format(q.cap)} ft³ / ~${q.tons} tons.`;
  root.querySelector('[data-balance]').textContent = `Unassigned in the supplied split · ${q.reserve} ft³ (${format(q.reserve / 27)} yd³).`;
}

function readings(form) {
  return Object.fromEntries(['start', 'end', 'run'].map(name => [name, form.elements[name].valueAsNumber]));
}

function showGrade(form) {
  const output = form.querySelector('output');
  if (!form.matches(':valid') || !Object.values(readings(form)).every(Number.isFinite)) {
    output.textContent = 'Enter all three measurements.';
    return;
  }
  const { drop, percent } = slope(readings(form));
  output.textContent = `Drop ${drop.toFixed(3)} ft · grade ${percent.toFixed(2)}%`;
}

function showChecks(root, done) {
  root.querySelector('progress').value = done.length;
  root.querySelector('[data-total]').textContent = done.length + ' / ' + itemIds.length + ' complete';
  for (const [i, group] of root.querySelectorAll('.take-phase').entries()) {
    const [all, ...boxes] = group.querySelectorAll('input');
    for (const input of boxes) input.checked = done.includes(input.dataset.check);
    const count = Object.keys(phases[i].items).filter(id => done.includes(id)).length;
    all.indeterminate = count > 0 && count < boxes.length;
    all.checked = count === boxes.length;
    group.querySelector('output').textContent = count + ' / ' + boxes.length;
  }
}

function funding(root, snapshot) {
  const plan = selfFundingPlan(snapshot);
  const stage = plan.stages[4];
  const status = root.querySelector('[data-funding]');
  status.textContent = plan.warning || 'Stage 4 · 64×32 lumber terrace, stairs & pavilion · ' + chromeLabel(stage.badge);
  status.style.color = stage.status === 'FUNDED_READY' ? '#99efda' : '#ffd49a';
  if (stage.status !== 'FUNDED_READY') {
    for (const input of root.querySelectorAll('[data-check]:not(:checked)')) input.disabled = true;
  }
}

function paint(view) {
  if (view.busy) return;
  const { root, status, form, slider } = view;
  const snapshot = getSnapshot();
  try {
    const data = readProgress(snapshot);
    showChecks(root, data.done);
    if (!slider.dataset.draft) slider.value = data.lift;
    if (!form.dataset.draft) {
      for (const input of form.querySelectorAll('input')) input.value = data.laser?.[input.name] ?? '';
    }
    showFill(root);
    showGrade(form);
    if (!snapshot) status.textContent = 'Preview calculations here. Open a family session to save.';
    for (const node of root.querySelectorAll('input, button')) node.disabled = !snapshot && !node.matches('[data-lift],[data-reset],[type=number]');
    funding(root, snapshot);
  } catch (error) {
    status.textContent = 'Saved data unavailable. ' + error.message;
    for (const node of root.querySelectorAll('input,button')) node.disabled = true;
  }
}

async function commit(view, change, field) {
  if (view.busy) return;
  if (change.checked && selfFundingPlan(getSnapshot()).stages[4].status !== 'FUNDED_READY') return paint(view);
  view.busy = true;
  view.status.textContent = 'Saving…';
  for (const node of view.root.querySelectorAll('input,button')) node.disabled = true;
  try {
    view.status.textContent = await saveProgress(change);
    if (field) delete field.dataset.draft;
  } catch (error) {
    view.status.textContent = 'Could not save. ' + error.message;
  } finally {
    view.busy = false;
    paint(view);
  }
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'pool-takeoff';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const slider = root.querySelector('[data-lift]');
  const form = root.querySelector('form');
  const view = { root, slider, form, busy: false, status: root.querySelector('[data-receipt]') };
  root.onchange = ({ target }) => {
    if (target.dataset.check) commit(view, { id: target.dataset.check, checked: target.checked });
  };
  slider.oninput = () => {
    slider.dataset.draft = 'yes';
    showFill(root);
  };
  root.querySelector('[data-reset]').onclick = () => {
    slider.value = baseline;
    slider.oninput();
  };
  root.querySelector('[data-apply]').onclick = () => commit(view, { lift: slider.valueAsNumber }, slider);
  form.oninput = () => {
    form.dataset.draft = 'yes';
    showGrade(form);
  };
  form.onsubmit = event => {
    event.preventDefault();
    commit(view, { laser: readings(form) }, form);
  };
  paint(view);
  return () => paint(view);
}
