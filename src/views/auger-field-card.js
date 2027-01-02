import { icon } from '../ui/icons.js';
export const protocol = [
  '30 HP Tractor Rock Auger Bit Checked',
  'Hole Clay Sides Scarified w/ Spud Bar (No Glazed Bathtub)',
  'Graft Union 2"–3" Above Grade (or 12"H Pine-Bark/Peat/Sulfur Berm for Blueberries)',
  '3-Ft Frameless Pine-Bark Mulch Strip + Chert Rock Collar Set (Zero Wood Row Frames)',
  '5-GPH Downward Micro-Sprayer Stake Tested'
];

function checklist() {
  return `<details class="sf-protocol">
    <summary>Rocky-Soil Auger Checklist <span data-score></span></summary>
    <div class="sf-steps">${protocol.map((text, i) => `
      <label><input type="checkbox" data-step="${i}"><span>${text}</span></label>`).join('')}
    </div>
  </details>`;
}

function cuttingForm() {
  return `<form class="sf-batch">
    <label class="cfo-field">Cuttings started
      <input type="text" name="amount" maxlength="7" inputmode="numeric" pattern="[0-9]+" required>
    </label>
    <button type="submit" class="cfo-btn-primary">Save count</button>
  </form>`;
}

function structure(propagation) {
  return `<div class="sf-top">
      <span data-block></span><span data-month></span><span data-zone></span><b data-state></b>
    </div>
    <div class="sf-body">
      <h3></h3><p data-guide></p>
      <a class="cfo-btn-secondary" data-map>${icon('pin')} Show on Satellite Map</a>
      <ul class="sf-crops"></ul>
      ${propagation ? cuttingForm() : ''}
      <p data-note></p>
      ${checklist()}
      <button type="button" class="sf-action"></button>
      <div class="sf-paper"><div data-checkmarks></div>Staked _______ &nbsp; Augered _______ &nbsp; Planted _______</div>
    </div>`;
}

function patchChecks(card, task, done) {
  const marked = task.checks.filter(Boolean).length;
  card.querySelector('[data-score]').textContent = marked + '/' + protocol.length;
  for (const input of card.querySelectorAll('[data-step]')) {
    input.checked = task.checks[Number(input.dataset.step)];
    input.disabled = done;
  }
  const marks = task.checks.map((checked, i) => (i + 1) + (checked ? ' [x]' : ' [  ]'));
  card.querySelector('[data-checkmarks]').textContent = 'Rocky-ground checks   ' + marks.join('    ');
}

function patchCuttings(card, task, done) {
  const form = card.querySelector('form');
  const input = form.elements.amount;
  if (!input.dataset.draft || done) input.value = task.cuttings;
  input.disabled = done;
  form.querySelector('button').disabled = done;
  const count = task.cuttings === '' ? 'No count recorded' : task.cuttings + ' cuttings recorded';
  card.querySelector('[data-note]').textContent = count;
}

function cropSummary(card, task) {
  const list = card.querySelector('ul');
  const quantities = task.crops.map(({ name, count, spacing, position }) => {
    const stake = `${task.blockCode} · ${count.toLocaleString('en-US')} · ${name} · ${spacing}`;
    return task.crops.length > 1 ? stake + ' · ' + position : stake;
  });
  if (list.textContent === quantities.join('')) return;
  const items = quantities.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  });
  list.replaceChildren(...items);
}

export function patchCard(card, task) {
  const done = task.status === 'Done';
  card.dataset.state = task.status;
  card.querySelector('[data-month]').textContent = task.month + ' ' + task.year;
  card.querySelector('[data-zone]').textContent = task.zoneName;
  card.querySelector('[data-state]').textContent = task.status;
  card.querySelector('h3').textContent = task.title;
  card.querySelector('[data-guide]').textContent = task.guide;
  card.querySelector('[data-block]').textContent = task.badge;
  card.querySelector('[data-map]').href = '#map-zones/' + task.blockCode;
  cropSummary(card, task);
  patchChecks(card, task, done);
  if (task.propagation) patchCuttings(card, task, done);
  const button = card.querySelector('.sf-action');
  button.className = done ? 'sf-action cfo-btn-secondary' : 'sf-action cfo-btn-primary';
  button.dataset.action = done ? 'reopen' : 'done';
  button.textContent = done ? 'Reopen job' : 'MARK DONE';
  button.setAttribute('aria-label', button.textContent + ' · ' + task.title);
}

export function mountView(container, ctx) {
  const card = document.createElement('article');
  card.className = 'cfo-card';
  card.dataset.job = ctx.row.id;
  card.innerHTML = structure(ctx.propagation);
  patchCard(card, ctx);
  container.append(card);
  return card;
}
