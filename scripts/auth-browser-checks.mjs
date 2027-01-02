import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

function installMock() {
  const native = window.fetch.bind(window);
  if (location.search.includes('restore=1') && localStorage.getItem('cfo.session.v2')) window.cachedBoot = {};
  const moduleNames = ('drive_mode av que smart_field map_zones schedule inventory stockroom woodshop labor finance storefront ' +
    'agronomy ops_equipment materials_bom holiday_decor farm_photos profit_mulch farm_brain comms table_management kitchen wall flash').split(' ');
  const privateKeys = ['user_role_access', 'personal_finance', 'boston_tracker'];
  const tables = new Map();
  const users = ['dylan', 'clarissa', 'jef', 'karen', 'boston'].map((name, i) => ({
    username: name + '_collyge', role: i < 2 ? 'SUPER_ADMIN' : 'FAMILY_OPS'
  }));
  function identity(username, reset) {
    const user = users.find(item => item.username === username);
    const permissions = Object.fromEntries(moduleNames.map(key => [key, 'FULL_EDIT']));
    for (const key of privateKeys) permissions[key] = user.role === 'SUPER_ADMIN' ? 'FULL_EDIT' : 'HIDDEN';
    if (username === 'jef_collyge') permissions.stockroom = 'VIEW_ONLY';
    const session_token = Array.from(crypto.getRandomValues(new Uint8Array(43)), n => String.fromCharCode(65 + n % 26)).join('');
    return { user, permissions, must_reset_password: reset, expires_at: Date.now() + 86400000, session_token };
  }
  if (window.PublicKeyCredential) {
    PublicKeyCredential.parseCreationOptionsFromJSON = value => value;
    PublicKeyCredential.parseRequestOptionsFromJSON = value => value;
    for (const method of ['create', 'get']) {
      navigator.credentials[method] = async () => ({ toJSON: () => ({ type: 'public-key', method }) });
    }
  }
  const send = result => Response.json({ ok: true, ...result });
  let pending;
  window.fetch = async (input, options) => {
    const url = new URL(input.url || input, location.href);
    if (url.hostname === 'api.pwnedpasswords.com') {
      if (!/^\/range\/[A-F0-9]{5}$/.test(url.pathname) || url.search || options.body) throw Error('Range request');
      const body = window.rangeFixture ?? '0'.repeat(35) + ':0';
      return new Response(body);
    }
    if (url.hostname === 'api.open-meteo.com') return Response.json({ current: { temperature_2m: 75 }, daily: {} });
    if (!url.pathname.endsWith('/exec')) return native(input, options);
    const body = JSON.parse(options?.body || '{}');
    if (body.action === 'auth_login') {
      pending = body.username;
      return send(identity(pending, body.password === 'fixture-initial'));
    }
    if (body.action === 'auth_change_password') {
      if (!body.session_token || body.new_password?.length !== 12 || Object.keys(body).length !== 3) throw Error('Reset contract');
      return send(identity(pending, false));
    }
    if (body.action.endsWith('_options')) return send({ options: {} });
    if (body.action === 'auth_passkey_login_verify') return send(identity(body.username, false));
    if (body.action === 'auth_passkey_register_verify') return send({ written: 1 });
    if (!body.session_token && !body.action.startsWith('public_')) throw Error('Missing session');
    if (body.tab === 'pinned_docs') {
      const login = JSON.parse(localStorage.getItem('cfo.session.v2'));
      if (login.session_token !== body.session_token) throw Error('Wrong document session');
      body.username = login.username;
    }
    return send(await fixtureReply(body, users, tables));
  };
}

async function fixtureReply(body, users, tables) {
  const { action, username, tab, rows } = body;
  if (action === 'family_read') return { tables: {}, circles: ['All Family'] };
  if (action === 'watchdog_health') return { backendFingerprint: 'CFO-GAS-COMMS-V6', sheetsOk: true, driveOk: true };
  if (action === 'comms_poll') return { serverTime: new Date().toISOString(), onlineUsers: [username], incomingSignals: [], messages: [] };
  if (action === 'user_role_access_read') return { users, rules: [] };
  if (action === 'user_role_access_write') {
    if (!body.subject || !body.module || !body.access) throw Error('Incomplete rule');
    return { written: 1 };
  }
  if (action === 'private_vault_read') return { rows: JSON.parse(sessionStorage.getItem('mock:' + tab) || '[]') };
  if (action === 'private_vault_write') {
    const records = new Map(JSON.parse(sessionStorage.getItem('mock:' + tab) || '[]').map(row => [row.id, row]));
    for (const row of rows) records.set(row.id, row);
    sessionStorage.setItem('mock:' + tab, JSON.stringify([...records.values()]));
    return { written: rows.length };
  }
  if (action === 'private_vault_upload_file') return { file: { id: 'document.pdf' } };
  if (!tables.has(username)) {
    const { blueprint } = await import(new URL('./src/core/seed-blueprint-data.js', location.href));
    const prior = sessionStorage.getItem('legacy-stock:' + username);
    const data = prior ? JSON.parse(prior) : structuredClone(blueprint());
    if (prior) {
      sessionStorage.removeItem('legacy-stock:' + username);
      window.stockUpgrade = { data, writes: [], reads: [] };
    }
    tables.set(username, data);
  }
  const farm = tables.get(username);
  if (tab === 'pinned_docs' && action === 'upsert_row') {
    farm[tab] = (farm[tab] || []).filter(row => row.id !== body.row.id).concat(body.row);
    return { written: 1 };
  }
  if (action === 'bootstrap') {
    if (window.cachedBoot && !window.cachedBoot.started) {
      window.cachedBoot = { started: performance.now() };
      await new Promise(resolve => setTimeout(resolve, 1500));
      window.cachedBoot.finished = true;
    }
    if (window.stockUpgrade?.data === farm) {
      const stock = farm.App_Settings.filter(row => row.key.startsWith('stockroom_inventory_items_'));
      window.stockUpgrade.reads.push(stock.length);
    }
    return { username, tables: farm };
  }
  if (tab === 'App_Settings') {
    if (window.stockUpgrade?.data === farm && rows?.some(row => row.key.startsWith('stockroom_inventory_items_'))) {
      window.stockUpgrade.writes.push(rows.map(row => row.key));
    }
    for (const item of rows ?? [body.row]) {
      farm[tab] = farm[tab].filter(row => row.key !== item.key).concat(item);
    }
  }
  return { written: rows?.length ?? 1 };
}

export async function mockAccounts(send) {
  const source = '(' + installMock.toString() + ')();\n' + fixtureReply.toString();
  await send('Page.addScriptToEvaluateOnNewDocument', { source });
}

export async function loginScreen(username, first, biometric) {
  const get = selector => document.querySelector(selector);
  async function until(test) {
    for (let n = 0; n < 140; n++) {
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error('Sign-in stalled ' + get('#signin-title').textContent + ' ' + get('#sync-error').textContent);
  }
  await until(() => get('#signin[open] [data-account]'));
  const form = get('#credentials');
  if (get('#member').offsetWidth || get('#home-modules a') || get('#workspace').childElementCount) throw Error('Gate exposed workspaces');
  if (form.scrollWidth > form.clientWidth + 1) throw Error('Sign-in overflow');
  get('[data-account]').click();
  const options = [...document.querySelectorAll('.cfo-picker[open] button')];
  const option = options.find(button => button.textContent.toLowerCase().replace(' ', '_') === username);
  if (!option) throw Error('Missing family account');
  option.click();
  if (form.elements.username.value !== username) throw Error('Incorrect account selected');
  if (biometric) get('[data-biometric]').click();
  else {
    form.elements.password.value = first ? 'fixture-initial' : 'fixture-login';
    form.requestSubmit();
  }
  if (first) {
    await until(() => form.elements.next);
    if (get('#home-modules a') || !get('#signin').open) throw Error('Reset bypass');
    if (get('#signin-title').textContent !== 'Choose your password' || /activation/i.test(get('#signin').innerText)) throw Error('Reset copy');
    const inputs = [...form.querySelectorAll('input')];
    if (inputs.map(item => item.name).join() !== 'next,confirm' || inputs.some(input => input.type !== 'password')) throw Error('Extra fields');
    if (form.elements.next.minLength !== 12) throw Error('Password length');
    form.elements.next.value = crypto.randomUUID();
    form.elements.confirm.value = crypto.randomUUID();
    form.requestSubmit();
    await until(() => get('#sync-error').textContent.includes('do not match'));
    form.elements.confirm.value = form.elements.next.value;
    const bytes = new TextEncoder().encode(form.elements.next.value);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
    window.rangeFixture = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('').slice(5) + ':2';
    form.requestSubmit();
    await until(() => get('#sync-error').textContent.includes('appeared in a known data breach'));
    delete window.rangeFixture;
    const candidate = crypto.randomUUID().slice(0, 12);
    form.elements.next.value = form.elements.confirm.value = candidate;
    form.requestSubmit();
    await until(() => get('[data-enable]'));
    if (localStorage.getItem('cfo.session.v2').includes(candidate)) throw Error('Stored new password');
    const active = JSON.parse(localStorage.getItem('cfo.session.v2'));
    if (active?.user.username !== username || active.must_reset_password !== false) throw Error('Missing session before prompt');
    if (!get('[data-skip]')) throw Error('No passkey skip');
    get(document.documentElement.dataset.device === 'tablet' ? '[data-enable]' : '[data-skip]').click();
  }
  await until(() => !get('#signin').open && !document.documentElement.hasAttribute('data-locked'));
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (first && (location.hash !== '#home' || get('#view-home').hidden || !get('[data-module=boston-tracker]') ||
      !get('[data-module=stockroom]'))) throw Error('Missing signed-in Home');
  if (/fixture-initial/.test(localStorage.getItem('cfo.session.v2'))) throw Error('Stored input credential');
}

export async function switchAccount(run, name, first = false, biometric = false) {
  await run(() => {
    document.querySelector('#member').click();
    const buttons = document.querySelectorAll('.cfo-picker[open] button');
    if (buttons.length !== 2 || buttons[0].textContent !== 'Change Password' || buttons[1].textContent !== 'Sign Out') {
      throw Error('Open profile switcher');
    }
    buttons[1].click();
    const dialog = document.querySelector('dialog[open][aria-label="Sign out of Collyge?"]');
    if (dialog?.querySelector('.primary')?.textContent !== 'Sign Out') throw Error('Missing sign out confirmation');
    dialog.querySelector('.primary').click();
  });
  for (let n = 0; n < 100; n++) {
    await wait(35);
    if (await run(() => !!document.querySelector('#signin[open] [data-account]'))) break;
  }
  await run(loginScreen, name, first, biometric);
}

async function verifyPermissionGrid() {
  const { mountView } = await import('./src/views/user-access-view.js');
  const people = ['admin', 'admin', 'kid', 'kid'].map((role, i) => ({
    role, email: i + '@example.invalid', display_name: 'Member ' + i, is_active: true, can_edit_que: false
  }));
  const lifecycle = new AbortController();
  const client = { from() { throw Error('Simulated write failure'); } };
  const scope = { people, person: people[0], rights: { manage: true }, client, signal: lifecycle.signal };
  const host = document.createElement('section');
  document.body.append(host);
  try {
    mountView(host, { scope, signal: lifecycle.signal });
    const grid = host.querySelector('.ua-scroll');
    const pills = () => Array.from(grid.querySelectorAll('[data-key=can_edit_que]'), button => button.textContent);
    if (grid.querySelectorAll('tr').length !== 3) throw Error('Missing role matrix');
    grid.querySelector('[data-key=can_edit_que]').click();
    host.querySelector('[data-mode=user]').click();
    if (pills().join() !== 'Y,Y,N,N') throw Error('Role projection must be synchronous');
    for (let n = 0; n < 40 && grid.ariaBusy === 'true'; n++) await new Promise(resolve => setTimeout(resolve, 10));
    if (pills().join() !== 'N,N,N,N') throw Error('Failed permissions must roll back');
    host.querySelector('[data-category="2"]').click();
    if (!grid.querySelector('[data-key=is_active]').disabled) throw Error('Self-lockout');
    if (grid.querySelector('[data-key=can_view_finance_vault]:enabled')) throw Error('Unexpected vault grant');
    host.querySelector('[data-category="1"]').click();
    if (!grid.querySelector('[data-key=can_edit_drive_mode]')) throw Error('Missing farm category');
  } finally {
    lifecycle.abort();
    host.remove();
  }
}

async function verifyShoppingSelections() {
  const { mountView } = await import('./src/views/shopping-view.js');
  const shopping_items = ['pending_approval', 'pending_approval', 'approved'].map((status, i) => ({
    id: String(i), item_name: 'Grocery ' + i, category: 'one_off', status
  }));
  const lifecycle = new AbortController();
  const scope = { rights: { active: true, approve: true }, tables: { shopping_items }, signal: lifecycle.signal };
  const host = document.createElement('section');
  document.body.append(host);
  try {
    const update = mountView(host, { scope, signal: lifecycle.signal });
    const counts = () => Array.from(host.querySelectorAll('[data-batch]'), b => b.textContent.match(/\d+/)[0]);
    for (const item of host.querySelectorAll('[data-pick]')) item.click();
    if (counts().join() !== '2,2,1') throw Error('Selection status filters');
    scope.tables.shopping_items = shopping_items.map(row => ({ ...row, status: 'approved' }));
    update();
    if (counts().join() !== '0,0,1') throw Error('Approval carried over to purchase');
    host.querySelector('[data-list=staple]').click();
    if (counts().join() !== '0,0,0') throw Error('Hidden selection');
  } finally {
    lifecycle.abort();
    host.remove();
  }
}

export async function verifyAdmin(run, openRoute, second = false) {
  if (!second) {
    await run(verifyPermissionGrid);
    await run(verifyShoppingSelections);
  }
  await run(openRoute, 'table-management');
  await run(async () => {
    const tabs = document.querySelectorAll('.managers > .mg-tabs button');
    tabs[1].click();
    const directory = document.querySelector('[aria-label="Company Directory"]');
    if (directory.tBodies[0].rows.length !== 5 || !directory.innerText.includes('jef_collyge')) throw Error('Company Directory');
    tabs[2].click();
    for (let i = 0; i < 80 && !document.querySelector('.mg-matrix'); i++) await new Promise(resolve => setTimeout(resolve, 20));
    if (document.querySelectorAll('.mg-matrix tbody tr').length !== 2) throw Error('Role rows');
    const level = subject => document.querySelector('[aria-label="' + subject + ' stockroom"]');
    async function set(subject, value) {
      const control = level(subject);
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
      for (let i = 0; i < 80 && control.isConnected; i++) await new Promise(resolve => setTimeout(resolve, 20));
      if (control.isConnected || level(subject).value !== value) throw Error('Matrix change ' + subject);
    }
    await set('FAMILY_OPS', 'HIDDEN');
    document.querySelector('.mg-toolbar .mg-tabs button:last-child').click();
    if (level('jef_collyge').value !== 'HIDDEN') throw Error('Missing role inheritance');
    await set('jef_collyge', 'VIEW_ONLY');
    if (level('karen_collyge').value !== 'HIDDEN') throw Error('Override escaped user');
    if (document.querySelectorAll('.mg-matrix tbody button').length !== 5) throw Error('Reset controls');
    if (document.querySelectorAll('.mg-matrix tbody tr').length !== 5) throw Error('User rows');
    const cell = document.querySelector('[aria-label="jef_collyge boston_tracker"]');
    if (!cell.disabled || cell.value !== 'HIDDEN') throw Error('Private permissions editable');
  });
  await run(openRoute, 'personal-finance');
  await run(checkSharedFinance, second);
}

export function verifyFamily() {
  const privateLink = '[href="#personal-finance"],[href="#private-finance"],[href="#boston-tracker"],[aria-label=Vault],[href="#household-banking"]';
  if (document.querySelector(privateLink)) throw Error('Private shortcut leaked');
  if (document.querySelector('#home-modules a[href="#table-management"]')) throw Error('Admin tile leaked');
}

async function checkSharedFinance(second) {
  const get = selector => document.querySelector('.pf ' + selector);
  const title = 'Fixture ' + document.documentElement.dataset.device;
  if (!get('[data-form=accounts]')) throw Error('Account form unavailable');
  async function populate() {
    for (const key of ['accounts', 'ledger', 'recurring']) {
      get('[data-value="' + key + '"]').click();
      const form = get('form');
      form.elements.name.value = title;
      form.elements.amount.value = key === 'accounts' ? '120.10' : '20.05';
      if (form.elements.account) form.elements.account.selectedIndex = form.elements.account.options.length - 1;
      form.requestSubmit();
      for (let n = 0; n < 100 && form.isConnected; n++) await new Promise(resolve => setTimeout(resolve, 20));
      if (form.isConnected) throw Error('Save failed ' + key);
    }
    get('[data-value=accounts]').click();
  }
  if (!second) await populate();
  const rows = [...document.querySelectorAll('.pf-line')];
  const account = rows.find(row => row.querySelector('b').textContent === title);
  if (account?.querySelector('strong').textContent !== '$100.05') throw Error('Shared ledger balance mismatch');
}

export async function verifyReadOnly(run, openRoute) {
  await run(openRoute, 'stockroom');
  assert(await run(() => {
    const get = selector => document.querySelector('#workspace ' + selector);
    if (!get('[data-intake]').disabled || !get('[data-delta="1"]').disabled) throw Error('Stock changes enabled');
    get('.sr-pills [data-page=TOOLS]').click();
    return !get('input[type=search]').disabled && !!get('.sr-pills [data-page=TOOLS][aria-pressed=true]');
  }));
  await run(openRoute, 'home');
}
