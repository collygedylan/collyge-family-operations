export async function measureKeypad(drive) {
  const list = document.querySelector(drive ? '.op-list' : '.sr-results');
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const root = list.closest('.field-workspace');
  const toolbar = root.querySelector('[type=search]');
  const top = toolbar.getBoundingClientRect().top;
  list.scrollTop = list.scrollHeight;
  await frame();
  if (!list.scrollTop || toolbar.getBoundingClientRect().top !== top) throw Error('Search did not stay pinned');
  const cards = [...list.querySelectorAll(drive ? '.funnel-card' : '.sr-product')];
  const target = cards.at(-1);
  for (const row of cards) {
    if (row.offsetHeight < 76 || row.offsetHeight > 84) throw Error('Card height ' + row.offsetHeight);
    const photo = row.querySelector('.sr-photo');
    if (photo && (photo.offsetWidth !== 56 || photo.offsetHeight !== 56)) throw Error('Thumbnail size');
  }
  const position = () => [scrollY, list.scrollTop, target.getBoundingClientRect().y,
    visualViewport.height, visualViewport.offsetTop, toolbar.getBoundingClientRect().top].join();
  const initial = position();
  target.querySelector(drive ? '[data-field="0"]' : '[data-increase]').click();
  await frame();
  const pad = document.querySelector('.field-keypad[open]');
  if (pad.scrollWidth > pad.clientWidth || initial !== position()) throw Error('Keypad jumped on open');
  const inputs = [...pad.querySelectorAll('input')];
  if (inputs.some(el => !el.readOnly || el.inputMode !== 'none')) throw Error('Native keypad enabled');
  const labels = inputs.map(input => input.previousElementSibling.textContent);
  const expected = drive ? 'Bought,On hand,Planted' : 'Wood Shop,Well House,Barn,Green House';
  if (labels.join() !== expected) throw Error('Counter order ' + labels);
  const timings = [];
  for (const input of inputs) {
    if (!input.parentElement.matches('[aria-selected=true]')) throw Error('Wrong field');
    const next = pad.querySelector('[data-advance]');
    const started = performance.now();
    next.click();
    timings.push(performance.now() - started);
    await frame();
    if (initial !== position()) throw Error('Scroll jumped during advance');
  }
  if (!pad.querySelector('[data-commit].is-ready')) throw Error('Final action not selected');
  const max = Math.max(...timings);
  if (max >= 8) throw Error('Keypad took ' + max + ' ms');
  pad.querySelector('[data-dismiss]').click();
  await frame();
  if (initial !== position()) throw Error('Keypad jumped on close');
  list.scrollTop = 0;
  return max.toFixed(2);
}

export async function driveEntry() {
  const find = selector => document.querySelector(selector);
  const click = selector => find(selector).click();
  const key = name => click('.field-keypad[open] [data-key="' + name + '"]');
  const start = '.funnel-card [data-field="0"]';
  const baseline = Number(find(start).querySelector('b').textContent);
  click(start);
  key('+10');
  click('[data-advance]');
  key('+5');
  click('[data-advance]');
  key('+1');
  click('.field-keypad[open] [data-commit]');
  const match = find('.field-keypad[open] [data-index="3"]');
  if (!match || find('.funnel-card').row.completedLock.locked) throw Error('Expected match confirmation');
  key('1');
  key('0');
  key('0');
  click('.field-keypad[open] [data-commit]');
  const row = find('.funnel-card').row;
  if (row.funnel.bought !== baseline + 15 || !row.completedLock.locked) throw Error('Drive commit failed');
  const lock = find('.funnel-card [data-unlock]');
  if (!lock.textContent.includes('COMPLETED') || !find(start).disabled) throw Error('Missing completed lock');
  lock.click();
  if (find(start).disabled || find('.funnel-card').row.completedLock.locked) throw Error('Unlock failed');
  await new Promise(resolve => requestAnimationFrame(resolve));
  click(start);
  key('Clear');
  click('.field-keypad[open] [data-index="2"]');
  key('Clear');
  key('Save');
  if (find('.funnel-card').row.funnel.bought !== baseline) throw Error('Drive correction failed');
}

export async function stockEntry() {
  const get = selector => document.querySelector('.stockroom ' + selector);
  get('[data-building="Green House"]').click();
  if (get('select[name=location]').value !== 'Green House') throw Error('Green House filter');
  get('[data-low]').click();
  if (get('[data-low]').getAttribute('aria-pressed') !== 'true') throw Error('Low stock filter');
  if (Number(get('.sr-heading span').textContent.split(' ')[0]) !== Number(get('[data-low] span').textContent)) {
    throw Error('Low stock count');
  }
  get('[data-building=""]').click();
  const { syncNow } = await import('./src/core/cfo-data-client.js');
  const { writes } = window.stockUpgrade;
  const id = get('.sr-product').dataset.id;
  const card = () => get('.sr-product[data-id="' + id + '"]');
  const baseline = Number(card().querySelector('.sr-step b').textContent);
  const before = writes.length;
  card().querySelector('[data-increase]').click();
  const pad = document.querySelector('.field-keypad[open]');
  const press = selector => pad.querySelector(selector).click();
  press('[data-advance]');
  press('[data-advance]');
  press('[data-advance]');
  press('[data-key="+5"]');
  press('[data-commit]');
  if (Number(card().querySelector('.sr-step b').textContent) !== baseline + 5) throw Error('Delayed quantity update');
  await syncNow();
  if (writes.length !== before + 1 || writes.at(-1).length !== 1) throw Error('Expected a single breakdown write');
  card().querySelector('.sr-open').click();
  if (card().querySelector('[data-field="3"] b').textContent !== '5') throw Error('Missing saved Green House count');
  card().querySelector('[data-field="3"]').click();
  const correction = document.querySelector('.field-keypad[open]');
  correction.querySelector('[data-key="Clear"]').click();
  correction.querySelector('[data-commit]').click();
  await syncNow();
  if (Number(card().querySelector('.sr-step b').textContent) !== baseline) throw Error('Stock correction failed');
  card().querySelector('.sr-open').click();
}
