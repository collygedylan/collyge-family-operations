export function catalogChecks(device) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const click = selector => get(selector).click();
  const count = () => root.querySelectorAll('.sr-product').length;
  const verify = (ok, label) => {
    if (!ok) throw Error('Inventory ' + device + ' ' + label);
  };
  const columns = getComputedStyle(get('.sr-grid')).gridTemplateColumns.split(' ').length;
  verify(columns === (device === 'phone' ? 1 : 2), 'card columns');
  verify(!document.querySelector('#command-rail').offsetWidth && !document.querySelector('#mobile-nav').offsetWidth, 'shell overlap');
  verify(get('.sr-bottom').children.length === 5 && get('.sr-bottom').offsetHeight > 0, 'bottom navigation');
  verify(get('.sr-pills').scrollWidth <= get('.sr-pills').clientWidth + 1, 'clipped top pills');
  click('[data-page=HOLIDAY_DECOR]');
  verify(get('.sr-totals').textContent.includes('606.8 ft') && get('.sr-totals').textContent.includes('50 ft'), 'footage');
  click('[data-page=TOOLS]');
  get('input[type=search]').value = 'Avanti';
  get('input[type=search]').dispatchEvent(new Event('input'));
  verify(count() === 1, 'instant search');
  const id = get('[data-edit]').dataset.edit;
  click('[data-page=SUPPLIES]');
  click('[data-dept^="Paint"]');
  const chip = [...root.querySelectorAll('[data-aisle]')].find(node => node.textContent.includes('Paint Guns'));
  chip.click();
  verify(count() === 1 && get('[data-edit]').dataset.edit === id && get('.sr-cross').textContent.includes('Tools'), 'cross listing');
  click('[data-intake]');
  let mode;
  root.addEventListener('inventory:intake', event => {
    event.preventDefault();
    mode = event.detail.mode;
  }, { once: true });
  click('dialog [data-mode=rapid]');
  verify(mode === 'rapid' && !get('dialog').open, 'camera hook');
  click('[data-new-aisle]');
  get('[name=subcategory]').value = 'Shelf ' + device;
  get('form').requestSubmit();
  verify(get('[data-aisle][aria-pressed=true]').textContent.includes(device), 'new aisle');
  click('[data-options]');
  click('.sr-options [data-mode=manual]');
  get('[name=name]').value = 'Sealant ' + device;
  get('[name=qty_on_hand]').value = 4;
  get('form').requestSubmit();
  verify(count() === 1 && get('.sr-step b').textContent === '4', 'manual entry');
  click('[data-edit]');
  get('[name=storage_location]').value = 'Paint Shelf';
  get('[name=notes]').value = 'Waterproof';
  get('form').requestSubmit();
  verify(get('.sr-location').textContent.includes('Paint Shelf'), 'drawer save');
}

export function projectChecks(device) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const click = selector => get(selector).click();
  const verify = (ok, label) => {
    if (!ok) throw Error('Project ' + device + ' ' + label);
  };
  const item = get('[data-edit]').dataset.edit;
  click('[data-page=PROJECTS]');
  click('[data-project]');
  get('[name=title]').value = 'Test shelf ' + device;
  get('form').requestSubmit();
  const project = [...root.querySelectorAll('.sr-project')].find(row => row.querySelector('h3').textContent.endsWith(device));
  const id = project.querySelector('[data-require]').dataset.require;
  click('[data-require="' + id + '"]');
  const select = get('[name=inventory_item_id]');
  select.value = item;
  select.dispatchEvent(new Event('change'));
  verify(get('[name=is_consumable]').checked, 'supply default');
  get('[name=required_qty]').value = 5;
  get('form').requestSubmit();
  verify(!get('[data-start]') && get('progress').value === 0, 'incomplete BOM');
  click('[data-page=SUPPLIES]');
  const card = '[data-id="' + item + '"]';
  click(card + ' [data-delta="1"]');
  verify(get('.sr-banner b')?.textContent.endsWith(device), 'missing banner');
  const tabs = get('.sr-pills');
  verify(tabs.scrollWidth <= tabs.clientWidth + 1, 'ready count clips navigation');
  for (const button of tabs.children) {
    verify(button.scrollWidth <= button.clientWidth + 1, 'clipped tab ' + button.dataset.page);
  }
  verify(get('.sr-banner>div').getBoundingClientRect().bottom <= get('.sr-bottom').getBoundingClientRect().top, 'overlapping banner');
  click(card + ' [data-delta="-1"]');
  verify(!get('[data-start]'), 'missing demotion');
  click(card + ' [data-delta="1"]');
  click('.sr-banner [data-start]');
  verify(get(card + ' b').textContent === '0' && !get('[data-start]'), 'stock deduction');
  click('[data-page=PROJECTS]');
  click('[data-complete="' + id + '"]');
  verify(!get('[data-complete]'), 'completion');
  click('[data-page=SUPPLIES]');
  verify(get(card + ' b').textContent === '0', 'completion balance');
  return item;
}

export function restoredItem(id) {
  const root = document.querySelector('.stockroom');
  root.querySelector('[data-page=SUPPLIES]').click();
  const row = root.querySelector('[data-id="' + id + '"]');
  if (row?.querySelector('.sr-step b').textContent !== '0') throw Error('Stock did not survive remount');
  row.querySelector('[data-edit]').click();
  if (root.querySelector('[name=notes]').value !== 'Waterproof') throw Error('Lost item specs');
  root.querySelector('[data-close]').click();
}
