export async function checkHub() {
  const root = document.querySelector('.hub');
  root.querySelector('[data-invite]').click();
  const sheet = document.querySelector('#installer[open]');
  if (!sheet?.querySelector('[data-send]')) throw Error('Missing family invite');
  sheet.querySelector('.dismiss').click();
  const cards = root.querySelectorAll('[data-portal]');
  if (cards.length !== 5 || !root.querySelector('[href="#private-finance"]')) throw Error('Hub tiles');
  const original = window.open;
  const launches = [];
  window.open = (...args) => launches.push(args);
  try {
    for (const card of cards) card.click();
    if (launches.length !== 5 || launches.some(args => args[2] !== 'noopener,noreferrer')) throw Error('Portal protections');
    const form = root.querySelector('form');
    form.elements.title.value = 'Browser fixture';
    form.elements.url.value = 'https://docs.google.com/spreadsheets/d/browser-fixture/edit#gid=14';
    form.requestSubmit();
    const note = root.querySelector('.hub-panel [role=status]');
    const waitFor = async message => {
      for (let n = 0; n < 120 && note.textContent !== message; n++) await new Promise(resolve => setTimeout(resolve, 20));
      if (note.textContent !== message) throw Error('Document sync: ' + note.textContent);
    };
    await waitFor('Link pinned.');
    if (!root.querySelector('iframe').src.endsWith('/preview#gid=14')) throw Error('Wrong document preview');
    root.querySelector('[data-open]').click();
    if (!launches.at(-1)[0].endsWith('/browser-fixture/edit#gid=14')) throw Error('Full screen link');
    root.querySelector('[data-unpin]').click();
    await waitFor('Link unpinned.');
    if (root.querySelector('iframe').hasAttribute('src')) throw Error('Stale preview');
  } finally {
    window.open = original;
  }
}

export async function checkPrivateFinance() {
  const get = selector => document.querySelector('.hub-finance ' + selector);
  const submit = value => {
    const form = get('[data-pin]');
    form.elements.pin.value = value;
    if (form.elements.confirm) form.elements.confirm.value = value;
    form.requestSubmit();
  };
  async function waitFor(test) {
    for (let n = 0; n < 250 && !test(); n++) await new Promise(resolve => setTimeout(resolve, 20));
    if (!test()) throw Error('Finance gate stalled: ' + get('[role=status]').textContent);
  }
  const fixture = String(1000 + 10 * 3);
  if (!get('[data-pin]') || get('[data-source]')) throw Error('Expected Admin PIN');
  submit(fixture);
  await waitFor(() => get('[data-sample]'));
  if (get('[data-source]').querySelectorAll('input').length !== 1) throw Error('Private source setup');
  get('[data-sample]').click();
  if (!get('.hub-source')?.textContent.includes('Sample') || !get('article')) throw Error('No sample preview');
  get('[data-lock]').click();
  if (get('article') || get('[data-source]')) throw Error('Private records left visible');
  submit(String(Number(fixture) + 1));
  await waitFor(() => get('[role=status]').textContent.includes('Incorrect'));
  if (!get('[data-pin]') || get('[data-source]')) throw Error('Wrong PIN unlocked Finance');
}
