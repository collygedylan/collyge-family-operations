import assert from 'node:assert/strict';

async function identity(username) {
  const { signIn } = await import('./src/core/cfo-data-client.js');
  await signIn({ username, passcode: crypto.randomUUID() });
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

async function checkLauncher(authorized) {
  const { getSnapshot } = await import('./src/core/cfo-data-client.js');
  const track = document.querySelector('#home-modules');
  const pages = document.querySelector('#home-pages');
  const href = '[href="#boston-tracker"]';
  for (const region of ['#workspaces', '#menu-links']) {
    if (Boolean(document.querySelector(region + ' ' + href)) !== authorized) throw Error('Private link visibility ' + region);
  }
  const expected = authorized ? '6,6,6,6,3' : '6,6,6,6';
  if ([...track.children].map(page => page.childElementCount).join() !== expected) throw Error('Unexpected grid');
  if (pages.childElementCount !== track.childElementCount) throw Error('Pager mismatch');
  const marker = 'Fixture only contact';
  if (JSON.stringify(getSnapshot()).includes(marker) || document.querySelector('#view-home').textContent.includes(marker)) {
    throw Error('Private data reached public snapshot');
  }
  if (!authorized) return;
  pages.lastElementChild.click();
  for (let i = 0; i < 120; i++) {
    const delta = track.lastElementChild.getBoundingClientRect().left - track.getBoundingClientRect().left;
    if (Math.abs(delta) < 1 && pages.lastElementChild.hasAttribute('aria-current') && !track.lastElementChild.inert) return;
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  throw Error('Last page not reachable.');
}

async function unlock(secret) {
  const form = document.querySelector('[data-form=unlock]');
  if (form.elements.setup) {
    const contacts = ['FATHER', 'CHILD', 'MOTHER', 'STEPMOTHER'].map((role, i) => ({
      role, name: 'Fixture only contact ' + i, numbers: ['212555010' + i]
    }));
    const { central } = await import('./src/core/boston-dates.js');
    const seed = { contacts, date: central().slice(0, 10), time: '21:00', title: 'Fixture withdrawal', summary: 'Fixture only contact' };
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(seed)], 'tracker.json', { type: 'application/json' }));
    form.elements.setup.files = transfer.files;
    form.elements.again.value = secret;
  }
  form.elements.secret.value = secret;
  form.requestSubmit();
  for (let i = 0; i < 200; i++) {
    if (document.querySelector('.bt-calendar')) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw Error('Private unlock failed ' + form.querySelector('[role=alert]').textContent);
}

async function recordDay() {
  document.querySelector('.bt-calendar [aria-current=date]').click();
  const form = document.querySelector('[data-form=days]');
  form.querySelector('[data-act=preset]').click();
  form.requestSubmit();
  for (let i = 0; i < 150; i++) {
    if (!form.isConnected && document.querySelector('.bt-calendar [aria-current=date]').innerText.includes('No Mom Call')) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw Error('Day save failed');
}

async function checkImport() {
  const root = document.querySelector('.bt');
  root.querySelector('[data-act=import]').click();
  const form = root.querySelector('[data-form=preview]');
  form.elements.line.value = 'CHILD';
  // Each device exercises a distinct minute in the same encrypted browser profile.
  const times = { phone: '11:01', tablet: '11:02', laptop: '11:03' };
  const time = times[document.documentElement.dataset.device];
  form.elements.table.value = 'Date,Time,Number,Direction,Type,Minutes\n12/01/2026,' + time + ',2125550102,Incoming,Call,0';
  form.requestSubmit();
  for (let i = 0; i < 100 && !root.querySelector('[data-form=confirm]'); i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  const confirm = root.querySelector('[data-form=confirm]');
  if (!confirm || confirm.querySelector('select').value !== 'MISSED') throw Error('Incorrect preview');
  confirm.querySelector('select').value = 'DECLINED_OR_BLOCKED';
  confirm.requestSubmit();
  for (let i = 0; i < 100 && confirm.isConnected; i++) await new Promise(resolve => setTimeout(resolve, 20));
  if (confirm.isConnected) throw Error('Import did not finish.');
  root.querySelector('[data-act=import]').click();
  const repeat = root.querySelector('[data-form=preview]');
  repeat.elements.line.value = 'CHILD';
  repeat.elements.table.value = form.elements.table.value;
  repeat.requestSubmit();
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (!root.querySelector('[data-review]').textContent.includes('1 duplicates')) throw Error('Import was not deduplicated');
  root.querySelector('[data-act=close]').click();
}

async function checkVault() {
  const root = document.querySelector('.bt');
  root.querySelector('[data-act=order]').click();
  const form = root.querySelector('[data-form=order]');
  const unique = crypto.randomUUID();
  form.elements.title.value = 'Fixture decree';
  form.elements.document_text.value = unique;
  const files = new DataTransfer();
  files.items.add(new File(['%PDF-1.4'], 'test.pdf', { type: 'application/pdf' }));
  form.elements.file.files = files.files;
  form.requestSubmit();
  for (let i = 0; i < 150 && form.isConnected; i++) await new Promise(resolve => setTimeout(resolve, 20));
  const search = root.querySelector('input[type=search]');
  search.value = unique;
  search.dispatchEvent(new Event('input', { bubbles: true }));
  const matches = root.querySelectorAll('[data-order]:not([hidden])');
  if (matches.length !== 1 || !matches[0].innerText.includes('View test.pdf')) throw Error('Private vault search failed');
  if (JSON.stringify(localStorage).includes(unique)) throw Error('Unencrypted private text in shared storage');
}

function visit(index) {
  document.querySelectorAll('.bt [data-act=tab]')[index].click();
  const root = document.querySelector('.bt');
  if (Number(root.querySelector('nav [aria-pressed=true]').dataset.value) !== index) throw Error('Tab did not activate ' + index);
  if (root.scrollWidth > root.clientWidth + 1) throw Error('Tracker tab overflow ' + index);
  if (index === 1 && !root.innerText.includes('9:00 PM')) throw Error('Seeded text not shown');
  if (index === 2 && !root.innerText.includes('Category subtotals')) throw Error('Missing subtotals');
  if (index === 3 && !root.innerText.includes('Attach Screenshot')) throw Error('Missing linked incident');
  if (index === 4 && !root.querySelector('input[type=search]')) throw Error('Missing private clause search');
  return true;
}

export async function checkTracker(run, openRoute, secret) {
  await run(unlock, secret);
  await run(recordDay);
  for (const i of [1, 2, 3, 4, 0]) {
    assert(await run(visit, i));
    if (i === 1) await run(checkImport);
    if (i === 4) await run(checkVault);
  }
  await run(openRoute, 'home');
  await run(checkLauncher, true);
  await run(identity, 'clarissa_collyge');
  await run(checkLauncher, true);
  await run(openRoute, 'boston-tracker');
  await run(unlock, secret);
  assert(await run(visit, 1));
  await run(identity, 'jeff_collyge');
  assert(await run(() => !document.querySelector('.bt') && location.hash === '#home'));
  await run(identity, 'dylan_collyge');
}

export async function denyTracker(run, openRoute) {
  await run(openRoute, 'boston-tracker', true);
  await run(checkLauncher, false);
  assert(await run(() => !document.querySelector('.bt') && !document.body.textContent.includes('Fixture only contact')));
}
