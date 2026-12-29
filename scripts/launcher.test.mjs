import test from 'node:test';
import assert from 'node:assert/strict';
import { inventorySnapshot } from '../src/core/inventory-store.js';
import { launcherModules, resolveRoute, visibleWorkspaces } from '../src/core/module-registry.js';
import { stockCatalog, stockTabs } from '../src/core/stockroom-overview.js';
import { visibleItems } from '../src/engine/inventory-catalog.js';
import { accounts } from '../src/core/family-auth.js';
import { insertTile, orderKey, pageSize, reconcileOrder, tileOrder } from '../src/core/tile-order.js';
import { verifyHomeLinks } from './home-smoke.mjs';

test('Stock Room includes each SKU once and supports shared filters', () => {
  verifyHomeLinks();
  const data = inventorySnapshot();
  const all = stockCatalog(data, 'ALL');
  assert.deepEqual(Object.keys(stockTabs), ['ALL', 'TOOLS', 'SUPPLIES', 'EQUIPMENT', 'HOLIDAY_DECOR', 'PROJECTS']);
  assert.equal(all.items.length, 111);
  assert.equal(all.categories.length, data.categories.length);
  const filter = { department: '', aisle: '', stock: '', query: '', location: '' };
  const visible = visibleItems(data, all, filter);
  assert.equal(visible.length, 111);
  assert.equal(new Set(visible.map(row => row.item.id)).size, 111);
  const boxes = visibleItems(data, all, { ...filter, location: 'Wood Shop', query: '088700972148' });
  assert.deepEqual(boxes.map(row => row.item.model_number), ['EZ34DO-HW']);
  const query = visibleItems(data, all, { ...filter, query: 'Avanti' });
  assert.equal(query.length, 1);
  const cross = visibleItems(data, all, { ...filter, department: 'Paint, Caulk & Sundries' });
  const sprayer = cross.find(row => row.item.id === query[0].item.id);
  assert.equal(sprayer.category.top_tab, 'SUPPLIES');
  assert(cross.some(row => row.item.brand === 'DAP'));
});

test('launcher retains every authorized route and strips stale private IDs', () => {
  for (const user of [null, ...accounts.map(row => row.username)]) {
    const entries = launcherModules(user);
    const ids = entries.map(item => item.id);
    assert.equal(new Set(ids).size, ids.length);
    assert(visibleWorkspaces(user).every(route => ids.includes(route.id)));
    assert(ids.every(id => resolveRoute('#' + id, user)));
    const restored = reconcileOrder(ids, ['boston-tracker', 'removed', 'stockroom', 'stockroom', '__proto__']);
    const allowed = ['dylan_collyge', 'clarissa_collyge'].includes(user);
    assert.equal(restored.includes('boston-tracker'), allowed);
    assert.equal(restored.length, ids.length);
    assert.equal(restored[Number(allowed)], 'stockroom');
    assert.equal(Math.ceil(ids.length / pageSize), allowed ? 6 : 5);
  }
});

test('ordered IDs move across pages and reset independently per family member', () => {
  const values = new Map();
  const storage = {
    setItem: (key, value) => values.set(key, value),
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key)
  };
  const actor = 'dylan_collyge';
  const ids = launcherModules(actor).map(item => item.id);
  const read = user => tileOrder(ids, user, assert.fail, storage);
  const first = read(actor);
  first.move('boston-tracker', 0);
  first.move('stockroom', 1);
  assert.deepEqual(read(actor).read().slice(0, 2), ['boston-tracker', 'stockroom']);
  assert.deepEqual(read('clarissa_collyge').read(), ids);
  assert.deepEqual(read(null).read(), ids);
  const added = tileOrder([...ids, 'future'], actor, assert.fail, storage);
  assert.equal(added.read().at(-1), 'future');
  assert.equal(added.read()[0], 'boston-tracker');
  assert.equal(insertTile(ids, 'unknown', 0), ids);
  assert.equal(insertTile(ids, ids[0], -1), ids);
  assert.equal(insertTile(ids, ids[1], 7)[7], ids[1]);
  first.reset();
  assert.equal(values.has(orderKey(actor)), false);
  assert.deepEqual(read(actor).read(), ids);
  values.set(orderKey(actor), '{');
  const warnings = [];
  assert.deepEqual(tileOrder(ids, actor, text => warnings.push(text), storage).read(), ids);
  assert.equal(warnings.length, 1);
});
