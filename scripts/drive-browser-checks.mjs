import { driveEntry, measureKeypad } from './field-keypad-browser-checks.mjs';
import assert from 'node:assert/strict';

function inspectCards() {
  const cards = [...document.querySelectorAll('.drive .farm-card')];
  for (const card of cards) {
    const build = [...card.querySelectorAll('.build-pills,.build-parts,.stake-strip')];
    const height = card.offsetHeight - build.reduce((n, el) => n + el.offsetHeight, 0);
    if (height >= 115) throw Error('Core card height ' + height);
    if (build.some(el => el.scrollWidth > el.clientWidth + 1)) throw Error('Card parts overflow');
  }
  const duke = document.querySelector('.drive [data-item=BLUE_DUKE]');
  const pills = duke.querySelector('.build-pills');
  if (!pills.textContent.includes("514.0'") || !pills.textContent.includes("509.8'")) throw Error('Duke split');
  const drawer = duke.querySelector('details');
  if (drawer.open) throw Error('All Zones drawer should start closed');
  drawer.querySelector('summary').click();
  if (!drawer.open || drawer.querySelectorAll('tbody tr').length !== 4) throw Error('Duke details');
  if (document.querySelector('dialog[open]') || drawer.scrollWidth > drawer.clientWidth + 1) throw Error('Drawer layout');
  drawer.querySelector('summary').click();
  document.querySelector('.drive [data-quick=week]').click();
  document.querySelector('.build-banner button').click();
  const dialog = document.querySelector('.cut-sheet[open]');
  if (dialog.querySelector('select').value !== 'B1') throw Error('Week 1 print default');
  return [...dialog.querySelector('select').options].map(option => option.value);
}

function inspectSheet(id, count) {
  const dialog = document.querySelector('.cut-sheet');
  const picker = dialog.querySelector('select');
  picker.value = id;
  picker.dispatchEvent(new Event('change'));
  if (dialog.querySelectorAll('tbody input').length !== count) throw Error(id + ' checkboxes');
  if (dialog.scrollWidth > dialog.clientWidth + 1) throw Error(id + ' cut sheet overflow');
  if (!dialog.querySelector('footer').innerText.includes('Step D')) throw Error('Staking notes');
}

async function inspectAvailability() {
  const { farmCards } = await import('./src/views/drive-av-view.js');
  const { getSnapshot } = await import('./src/core/cfo-data-client.js');
  const snapshot = getSnapshot();
  const duke = document.querySelector('.drive [data-item=BLUE_DUKE]').row;
  const view = { av: true, cards: [], filters: { zone: 'B3C' }, ctx: { state: { preview: true } } };
  const card = farmCards([duke], snapshot, view)[0].build();
  if (!card.querySelector('.build-pills').textContent.includes('61 bushes')) throw Error('AV pills');
  if (!card.querySelector('.build-parts[open]')?.textContent.includes('B3-R26')) throw Error('AV parts');
  if (card.querySelector('.log-plant')) throw Error('AV log control');
}

export async function verifyDriveGeometry(run, send, cards, label) {
  assert(cards.length && Math.max(...cards) < 265, label + ' build card height ' + Math.max(...cards));
  await run(inspectAvailability);
  const ms = await run(measureKeypad, true);
  console.log(label + ' | Drive max advance ' + ms + ' ms, 0px shift');
  await run(driveEntry);
  const ids = await run(inspectCards);
  const counts = { B1: 10, B2: 24, B3A: 14, B3B: 11, B3C: 10, B3D: 12, beds: 3 };
  assert.deepEqual(ids, Object.keys(counts));
  for (const id of ids) {
    await run(inspectSheet, id, counts[id]);
    const { data } = await send('Page.printToPDF', { preferCSSPageSize: true });
    const pdf = Buffer.from(data, 'base64').toString('latin1');
    assert.equal(pdf.match(/\/Type\s*\/Page\b/g)?.length, 1, label + ' ' + id + ' pages');
    assert.match(pdf, /\/MediaBox\s*\[0 0 792 612\]/, label + ' ' + id + ' Letter landscape');
  }
  await run(() => {
    document.querySelector('.cut-sheet [data-close]').click();
    document.querySelector('.drive [data-plant-type=PRODUCTION]').click();
  });
}

export async function checkDrive() {
  const find = selector => document.querySelector('.drive ' + selector);
  const click = selector => find(selector).click();
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  click('.zone-drawer summary');
  const map = find('svg [data-zone=B1]');
  map.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await frame();
  const panel = find('[data-layout]');
  if (!panel.textContent.includes('125.5 ft') || panel.querySelectorAll('.field-row').length !== 10) throw Error('B1 diagram');
  if (!panel.textContent.includes('26.7 PSI') || !panel.textContent.includes('84") clear lane')) throw Error('B1 pressure or lane');
  const duke = find('[data-item=BLUE_DUKE]');
  if (!duke || duke.querySelector('dd').textContent !== '62') throw Error('B1 variety allocation');
  if (!duke.querySelector('.stake-strip').textContent.includes('32" outside')) throw Error('Missing board widths');
  if (!duke.querySelector('details').open || duke.querySelectorAll('tbody tr').length !== 2) throw Error('Scoped parts');
  if (!find('.build-banner').textContent.includes('174 wall + 13 splice')) throw Error('Budget');
  duke.querySelector('.log-plant').click();
  click('.plant-log [data-amount="10"]');
  click('.plant-log [data-step="-1"]');
  if (find('.plant-log input').value !== '9') throw Error('Log stepper');
  click('.plant-log button[type=submit]');
  await frame();
  if (!panel.textContent.includes('9/320')) throw Error('Zone progress after log');
  click('[data-quick=ready]');
  await frame();
  if (!find('[data-summary]').textContent.startsWith('1 of')) throw Error('On-hand filter');
  click('[data-item=BLUE_DUKE] .log-plant');
  find('.plant-log input').value = '-9';
  click('.plant-log button[type=submit]');
  await frame();
  if (!panel.textContent.includes('0/320')) throw Error('Correction did not restore zone');
  click('button[data-zone=SE]');
  await frame();
  if (panel.querySelectorAll('.tier').length !== 3 || !panel.textContent.includes('Z16')) throw Error('SE tiers');
  const bed = find('.funnel-card');
  if (bed.querySelectorAll('.build-pills span').length !== 3 || !bed.querySelector('details').open) throw Error('Bed parts');
  if (bed.offsetHeight >= 420 || bed.scrollWidth > bed.clientWidth + 1) throw Error('Landscape parts geometry');
  if (!find('.build-banner').textContent.includes('1233')) throw Error('SE goal');
  click('[data-plant-type=PRODUCTION]');
  click('[data-quick="week"]');
  await frame();
  if (find('[data-summary]').textContent.split(' ')[0] !== '69') throw Error('Week 1 priority');
  click('[data-plant-type=PRODUCTION]');
  await frame();
  if (!find('[data-summary]').textContent.startsWith('40 of')) throw Error('Production filter');
}
