import { setTimeout as wait } from 'node:timers/promises';

async function moveAndSplit() {
  const { syncNow } = await import('./src/core/cfo-data-client.js');
  const { savedLogin } = await import('./src/core/family-auth.js');
  const get = selector => document.querySelector('.stockroom ' + selector);
  const click = selector => get(selector).click();
  const search = value => {
    const field = get('[type=search]');
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  search('S-80-2-NC');
  click('.sr-location');
  click('[data-operation=transfer]');
  get('[name=to]').value = 'Well House';
  click('[data-part="1"]');
  if (get('[name=amount]').value !== '18') throw Error('All amount');
  click('[data-part="2"]');
  if (get('[name=amount]').value !== '9') throw Error('Half amount');
  get('dialog form').requestSubmit();
  await syncNow();
  click('[data-building="Well House"]');
  click('.sr-location');
  if (get('[name=to]').value !== 'Well House') throw Error('Wrong target building');
  get('[name=delta]').value = '8';
  get('dialog form').requestSubmit();
  await syncNow();
  click('[data-building="Wood Shop"]');
  search('DSVT3R770');
  click('[data-delta="1"]');
  await syncNow();
  if (get('.sr-step b')?.textContent !== '2' || get('[type=search]').value !== 'DSVT3R770') {
    throw Error('Increment lost the filtered card');
  }
  click('.sr-location');
  click('[data-move="Pool House"]');
  await syncNow();
  if (!get('.sr-location strong')?.textContent.includes('0 in Wood Shop') ||
      !get('[data-building="Wood Shop"][aria-pressed=true]') || get('[type=search]').value !== 'DSVT3R770') {
    throw Error('Card vanished after moving out of filtered building');
  }
  const { data } = window.stockUpgrade;
  const pick = code => JSON.parse(data.App_Settings.find(row => row.value.includes(code)).value);
  const split = pick('S-80-2-NC');
  const moved = pick('DSVT3R770');
  if (moved.quantity !== 2 || moved.location !== 'Pool House' || split.quantity !== 26 || split.location_balances['Well House'] !== 17 ||
      split.location_balances['Wood Shop'] !== 9) throw Error('Unexpected Sheets balances');
  sessionStorage.setItem('legacy-stock:' + savedLogin().username, JSON.stringify(data));
  return performance.timeOrigin;
}

async function checkReload() {
  const { syncNow } = await import('./src/core/cfo-data-client.js');
  await syncNow();
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const pill = name => get('[data-building="' + name + '"]');
  const counts = { '': 111, 'Wood Shop': 84, 'Pool House': 1, 'Well House': 1, Barn: 16 };
  for (const [name, count] of Object.entries(counts)) {
    if (pill(name)?.querySelector('span').textContent !== String(count)) throw Error('Wrong SKU count in ' + name);
  }
  if (window.stockUpgrade.writes.length) throw Error('Replayed stock change');
  if (get('[type=search]').value !== 'DSVT3R770' || !get('.sr-location') ||
      pill('Wood Shop').getAttribute('aria-pressed') !== 'true') throw Error('Reload lost search or location');
  get('[type=search]').value = '';
  get('[type=search]').dispatchEvent(new Event('input'));
  pill('Pool House').click();
  if (root.querySelectorAll('.sr-product').length !== 1 || get('.sr-location span').textContent !== 'Pool House' ||
      !get('.sr-product').textContent.includes('DSVT3R770')) throw Error('Pool House move failed');
  pill('Well House').click();
  if (root.querySelectorAll('.sr-product').length !== 1 ||
      get('.sr-location span').textContent !== 'Wood Shop (9) · Well House (17)' ||
      get('.sr-location strong').textContent !== '17 in Well House · 26 total') throw Error('Split badge after reload');
  get('[type=search]').value = 'S-80-2-NC';
  get('[type=search]').dispatchEvent(new Event('input'));
  pill('Wood Shop').click();
  if (get('.sr-location strong')?.textContent !== '9 in Wood Shop · 26 total') throw Error('Wood Shop split');
  if (root.scrollWidth > root.clientWidth + 1) throw Error('Stock Room overflow');
  get('[data-clear]').click();
}

async function checkBreakdown() {
  const { syncNow } = await import('./src/core/cfo-data-client.js');
  const get = selector => document.querySelector('.stockroom ' + selector);
  const click = selector => get(selector).click();
  click('[data-building="Well House"]');
  click('.sr-location');
  click('[data-operation=decrease]');
  const delta = get('[name=delta]');
  delta.value = '17.5';
  delta.dispatchEvent(new Event('input'));
  if (delta.checkValidity()) throw Error('Allowed overdraft');
  delta.value = '8.5';
  delta.dispatchEvent(new Event('input'));
  delta.form.requestSubmit();
  await syncNow();
  if (get('.sr-location strong')?.textContent !== '8.5 in Well House · 17.5 total') throw Error('Bulk decrease');
  click('.sr-location');
  click('[data-operation=breakdown]');
  const fields = document.querySelectorAll('.sr-adjust input');
  if (fields.length !== 4) throw Error('Missing building');
  const count = window.stockUpgrade.writes.length;
  fields.forEach((field, i) => { field.value = [2, 4, 0, 3.5][i]; });
  fields[0].form.requestSubmit();
  await syncNow();
  if (window.stockUpgrade.writes.length !== count + 1 ||
      get('.sr-location span')?.textContent !== 'Wood Shop (2) · Pool House (4) · Barn (3.5)' ||
      get('.sr-location strong')?.textContent !== '0 in Well House · 9.5 total') throw Error('Breakdown not saved once');
  click('[data-clear]');
}

export async function checkBuildings(send, run) {
  const prior = await run(moveAndSplit);
  await send('Page.reload', {});
  for (let n = 0; n < 120; n++) {
    await wait(50);
    const ready = await run(old => performance.timeOrigin !== old && window.stockUpgrade?.reads.length > 0 &&
      !!document.querySelector('.stockroom [data-building]'), prior);
    if (!ready) continue;
    await run(checkReload);
    return run(checkBreakdown);
  }
  throw Error('Stock Room did not reload persisted inventory');
}
