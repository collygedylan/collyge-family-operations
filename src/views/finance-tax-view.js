import { getSnapshot } from '../core/cfo-data-client.js';
import {
  businessRate, cashFields, cashGuard, cpaCsv, farm, lines, money, personal, prepareExpense, projects,
  reviewNote, saveCash, saveExpense, savePhase, taxReport, today, tracks
} from '../engine/finance-tax-engine.js';
import { beginCapture, capturePhoto, clearPhoto, uploadReceipt } from '../services/receipt-photo-service.js';
import { mountRecords, notice, runCommand } from './labor-view.js';

function cashLayout() {
  return `<article>
    <h2>Cash guard</h2>
    <div class="log-hero">Safe Spendable Buffer<strong data-buffer></strong><small data-room></small></div>
    <form data-cash>
      ${Object.entries(cashFields).map(([key, label]) => `<label>${label}
        <input type="text" inputmode="decimal" name="${key}" placeholder="Unset"></label>`).join('')}
      <p>Enter balances in USD. The buffer uses the recorded balance less the floor. Expense logs do not move cash.</p>
      <button class="primary">Save cash settings</button>
    </form>
  </article>
  <article>
    <h2>Phase funding</h2>
    <div data-phases></div>
    <form data-phase>
      <input name="key" type="hidden">
      <label>Phase name<input name="phaseName" maxlength="80" required></label>
      <div class="log-pair">
        <label>Goal · USD<input name="goal" inputmode="decimal" required></label>
        <label>Funded · USD<input name="funded" inputmode="decimal" required></label>
      </div>
      <div class="log-pair"><button class="primary">Save phase</button><button type="reset">Clear form</button></div>
    </form>
  </article>`;
}

function farmInputs() {
  const codes = Object.keys(lines).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  return `<div class="log-stack" data-farm>
    <label>Schedule F line<select name="line" required><option value="">Choose a line</option>
      ${codes.map(code => `<option value="${code}">${code} · ${lines[code]}</option>`).join('')}
    </select></label>
    <label class="log-toggle" data-trip hidden><input name="mileage" type="checkbox">Log business mileage</label>
    <div class="log-stack" data-miles hidden>
      <div class="log-pair">
        <label>Farm miles<input name="miles" type="number" step="any" min="0" inputmode="decimal"></label>
        <label>IRS cents / mile<input name="rate" type="number" step="any" min="0" inputmode="decimal"></label>
      </div>
      <p data-estimate></p>
      <p>Confirm the <a href="https://www.irs.gov/tax-professionals/standard-mileage-rates" target="_blank" rel="noopener">IRS business rate</a>
        for the trip date. Enter a rate when blank. Record the route and purpose below.</p>
    </div>
    <div data-safe>
      <label class="log-toggle"><input name="review" type="checkbox">Review tangible property for the $2,500 de minimis safe harbor</label>
      <p>Per invoice or documented item without an applicable financial statement. Ask your CPA about the election and accounting policy.
        <a href="https://www.irs.gov/businesses/small-businesses-self-employed/tangible-property-final-regulations" target="_blank" rel="noopener">IRS guidance</a></p>
    </div>
  </div>`;
}

function entryLayout() {
  return `<article>
    <h2>Receipt vault</h2>
    <form data-entry><fieldset>
      <label>Track<select name="bucket" required><option value="">Choose a track</option>
        ${Object.entries(tracks).map(([key, name]) => `<option value="${key}">${name}</option>`).join('')}
      </select></label>
      <label>Expense or trip date<input name="date" type="date" required></label>
      ${farmInputs()}
      <div class="log-stack" data-personal hidden>
        <p class="warning">Personal only. Excluded from business totals and CPA files.</p>
        <label>Project<select name="project">${projects.map(name => `<option>${name}</option>`).join('')}</select></label>
      </div>
      <label data-amount>Amount · USD<input name="amount" inputmode="decimal"></label>
      <label>Vendor, item or trip purpose<input name="detail" required maxlength="320"></label>
      <div class="log-pair">
        <button data-camera type="button">📷 Take receipt</button><button data-pick type="button">Choose photo</button>
      </div>
      <input data-file hidden type="file" accept="image/*">
      <div class="log-stack" data-preview hidden>
        <strong data-badge></strong>
        <img style="max-width:100%;max-height:260px;object-fit:contain" alt="Receipt preview">
        <button type="button" data-clear>Remove receipt</button>
      </div>
      <button class="primary" data-submit>Save entry</button>
    </fieldset></form>
  </article>`;
}

function layout() {
  return `<div class="log-grid">
    <div class="log-stack">${cashLayout()}</div>
    <div class="log-stack">${entryLayout()}</div>
    <article>
      <h2>Tax year</h2>
      <label>Report year<input data-year type="number" inputmode="numeric" min="1900" max="9999" step="1"></label>
      <div class="log-hero">
        Schedule F expenses<strong data-total></strong>
        Wood shop COGS<strong data-shop></strong>
      </div>
      <p data-support></p>
      <button data-export class="primary">📥 Export CPA Schedule F &amp; Wood Shop Tax CSV</button>
      <p>Only classified business entries and paid farm hours are exported. Line 22 hours are supporting records, with no dollar value.</p>
      <p data-skipped class="warning" hidden></p>
      <details open><summary>Business records</summary><div data-business></div></details>
      <details><summary>Personal homestead · excluded</summary><div data-household></div></details>
    </article>
  </div>`;
}

function phaseNode(phase, form) {
  const node = document.createElement('div');
  node.className = 'log-row';
  node.innerHTML = '<b></b><progress></progress><p></p><button type="button">Update phase</button>';
  node.querySelector('b').textContent = phase.name;
  const bar = node.querySelector('progress');
  bar.setAttribute('aria-label', phase.name);
  bar.max = phase.goal;
  bar.value = phase.funded;
  node.querySelector('p').textContent = money(phase.funded) + ' of ' + money(phase.goal);
  node.querySelector('button').onclick = () => {
    form.elements.key.value = phase.key;
    form.elements.phaseName.value = phase.name;
    form.elements.goal.value = (phase.goal / 100).toFixed(2);
    form.elements.funded.value = (phase.funded / 100).toFixed(2);
    form.elements.funded.focus();
  };
  return node;
}

function showCash(root, settings) {
  const { room, buffer, phases, values } = cashGuard(settings);
  const form = root.querySelector('[data-cash]');
  if (!form.dataset.editing) {
    for (const key of Object.keys(cashFields)) form.elements[key].value = values[key] ?? '';
  }
  root.querySelector('[data-buffer]').textContent = money(buffer);
  const message = room < 0 ? 'Below floor by ' + money(-room) : 'Balance at or above floor';
  root.querySelector('[data-room]').textContent = room === null ? 'Set balance and minimum floor' : message;
  const edit = root.querySelector('[data-phase]');
  root.querySelector('[data-phases]').replaceChildren(...phases.map(phase => phaseNode(phase, edit)));
}

function bindCash(root) {
  const form = root.querySelector('[data-cash]');
  const phase = root.querySelector('[data-phase]');
  phase.onreset = () => { phase.elements.key.value = ''; };
  form.oninput = () => { form.dataset.editing = 'yes'; };
  form.onsubmit = event => {
    event.preventDefault();
    runCommand(root, () => {
      saveCash(Object.fromEntries(new FormData(form)));
      delete form.dataset.editing;
    });
  };
  phase.onsubmit = event => {
    event.preventDefault();
    runCommand(root, () => {
      const input = Object.fromEntries(new FormData(phase));
      savePhase({ ...input, name: input.phaseName });
      phase.reset();
    });
  };
}

function recordNode(entry) {
  const node = document.createElement('div');
  node.className = 'log-row';
  const info = [entry.date, tracks[entry.bucket], entry.line && 'Line ' + entry.line, entry.project];
  const amount = document.createElement('b');
  amount.textContent = money(entry.amount) + ' · ' + entry.detail;
  if (entry.miles) info.push(entry.miles + ' mi');
  node.append(amount, [...info, reviewNote(entry)].filter(Boolean).join(' · '));
  if (entry.receipt_drive_url) {
    const link = document.createElement('a');
    link.href = entry.receipt_drive_url;
    link.textContent = ' Open receipt';
    link.target = '_blank';
    link.rel = 'noopener';
    node.append(link);
  }
  return node;
}

function reportYear(root) {
  const value = root.querySelector('[data-year]').value;
  if (!/^\d{4}$/.test(value)) throw Error('Enter a four-digit report year.');
  return value;
}

function showReport(root, data) {
  const report = taxReport(data, reportYear(root));
  root.querySelector('[data-total]').textContent = money(report.farmCents);
  root.querySelector('[data-shop]').textContent = money(report.shopCents);
  const hours = report.wages.reduce((sum, row) => sum + Number(row.hours), 0);
  root.querySelector('[data-support]').textContent = hours.toFixed(2) + ' paid farm hours · Line 22 support';
  const skipped = root.querySelector('[data-skipped]');
  skipped.hidden = !report.excluded;
  skipped.textContent = report.excluded + ' unverified entries excluded. Check the ledger before filing.';
  for (const key of ['business', 'household']) {
    const records = report[key].sort((a, b) => b.date.localeCompare(a.date));
    root.querySelector(`[data-${key}]`).replaceChildren(...records.map(recordNode));
  }
}

function exportReport(root) {
  try {
    const year = reportYear(root);
    const csv = cpaCsv(getSnapshot(), year);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `CPA-${year}-Schedule-F-Wood-Shop.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    notice(root, 'Business CSV prepared for ' + year + '.');
  } catch (error) {
    notice(root, error.message, true);
  }
}

function configure(form) {
  const { bucket, line, mileage, amount, review, miles, rate, date } = form.elements;
  const farming = bucket.value === farm;
  const vehicle = farming && line.value === '10';
  const trip = vehicle && mileage.checked;
  form.querySelector('[data-farm]').hidden = !farming;
  form.querySelector('[data-personal]').hidden = bucket.value !== personal;
  form.elements.project.disabled = bucket.value !== personal;
  form.querySelector('[data-trip]').hidden = !vehicle;
  form.querySelector('[data-miles]').hidden = !trip;
  form.querySelector('[data-amount]').hidden = trip;
  form.querySelector('[data-safe]').hidden = trip;
  line.disabled = !farming;
  mileage.disabled = !vehicle;
  review.disabled = !farming || trip;
  amount.disabled = trip;
  amount.required = !trip;
  miles.required = rate.required = trip;
  miles.disabled = rate.disabled = !trip;
  if (trip) rate.value = businessRate(date.value);
  form.querySelector('[data-estimate]').textContent = '';
}

function resetPhoto(state) {
  clearPhoto(state);
  state.form.querySelector('[data-file]').value = '';
  state.form.querySelector('img').removeAttribute('src');
  state.form.querySelector('[data-preview]').hidden = true;
  state.form.querySelector('[data-submit]').disabled = false;
}

async function receive(state, file) {
  const { form, root } = state;
  if (!file) return resetPhoto(state);
  const badge = form.querySelector('[data-badge]');
  try {
    const elapsed = await capturePhoto(state, file, url => {
      form.querySelector('img').src = url;
      form.querySelector('[data-preview]').hidden = false;
      form.querySelector('[data-submit]').disabled = true;
      badge.textContent = '0 ms preview delay · Compressing…';
    });
    if (elapsed === null) return;
    badge.textContent = `Preview · 0 ms wait · JPEG ${elapsed} ms · ${Math.ceil(state.jpeg.size / 1024)} KB`;
    form.querySelector('[data-submit]').disabled = false;
  } catch (error) {
    resetPhoto(state);
    notice(root, error.message, true);
  }
}

function bindCamera(state) {
  const { form, root } = state;
  const file = form.querySelector('[data-file]');
  for (const button of form.querySelectorAll('[data-camera],[data-pick]')) {
    button.onclick = () => {
      if (!form.elements.bucket.value) return notice(root, 'Choose the receipt track first.', true);
      if (state.cameraCaptureInFlight) return;
      beginCapture(state);
      file.value = '';
      if ('camera' in button.dataset) file.setAttribute('capture', 'environment');
      else file.removeAttribute('capture');
      file.click();
    };
  }
  file.oncancel = () => { state.cameraCaptureInFlight = false; };
  file.onchange = () => receive(state, file.files[0]);
  form.querySelector('[data-clear]').onclick = () => resetPhoto(state);
}

async function submitEntry(state) {
  const { root, form } = state;
  if (state.saving || state.cameraCaptureInFlight) return;
  state.saving = true;
  const lock = form.querySelector('fieldset');
  try {
    const expense = prepareExpense(Object.fromEntries(new FormData(form)));
    lock.disabled = true;
    if (state.jpeg) notice(root, 'Uploading receipt to Drive…');
    const receipt = await uploadReceipt(state, expense.row.category, expense.row.date);
    if (state.disposed) return;
    saveExpense(expense, receipt);
    root.querySelector('[data-year]').value = expense.row.date.slice(0, 4);
    resetPhoto(state);
    form.reset();
    form.elements.date.value = today();
    configure(form);
    showReport(root, getSnapshot());
    notice(root, receipt ? 'Drive receipt confirmed. Entry recorded locally.' : 'Entry recorded on this device.');
  } catch (error) {
    notice(root, error.message, true);
  } finally {
    lock.disabled = false;
    state.saving = false;
  }
}

function setup(root) {
  const form = root.querySelector('[data-entry]');
  const state = { root, form, cameraCaptureInFlight: false, saving: false };
  const year = root.querySelector('[data-year]');
  year.required = true;
  const { bucket, date, line, mileage, rate, miles } = form.elements;
  date.value = today();
  year.value = date.value.slice(0, 4);
  configure(form);
  bindCash(root);
  bindCamera(state);
  bucket.onchange = () => {
    resetPhoto(state);
    const current = bucket.value;
    form.reset();
    bucket.value = current;
    date.value = today();
    configure(form);
  };
  date.onchange = line.onchange = mileage.onchange = () => configure(form);
  rate.oninput = miles.oninput = () => {
    form.querySelector('[data-estimate]').textContent = 'Mileage estimate · ' + money(Math.round(rate.value * miles.value));
  };
  form.onsubmit = event => {
    event.preventDefault();
    submitEntry(state);
  };
  year.onchange = () => {
    if (year.reportValidity() && year.value) showReport(root, getSnapshot());
  };
  root.querySelector('[data-export]').onclick = () => exportReport(root);
  return {
    render(data) {
      showCash(root, data.App_Settings);
      showReport(root, data);
    },
    close() {
      state.disposed = true;
      clearPhoto(state);
    }
  };
}

export function mountView(container, ctx) {
  return mountRecords(container, ctx, layout(), setup);
}
