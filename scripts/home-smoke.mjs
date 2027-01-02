import assert from 'node:assert/strict';
import { inventoryCommand, inventorySnapshot } from '../src/core/inventory-store.js';
import { resolveRoute } from '../src/core/module-registry.js';
import { catalogFor } from '../src/engine/inventory-catalog.js';
import { hydratePlan, blueprint } from '../src/core/seed-blueprint-data.js';
import { listCanonicalFarmRows } from '../src/engine/canonical-farm-row.js';
import { fieldEntries, matches, stockEntries, walmartItem } from '../src/ui/quick-find.js';
import { connectionStatus } from '../src/ui/login-modal.js';
import { homeStockLabels } from '../src/ui/mobile-nav.js';
import { stockroomTab } from '../src/ui/stockroom-catalog.js';

function verifySearch(items) {
  const fields = fieldEntries(listCanonicalFarmRows(hydratePlan(blueprint())));
  assert.equal(fields.filter(item => item.href.includes('&row=')).length, 81);
  assert.equal(fields.filter(item => !item.href.includes('&row=')).length, 104);
  assert.match(matches(fields, 'B1-R01')[0].href, /find=BLUE_DUKE.*row=B1-R01/);
  assert.ok(matches(fields, 'Meyer lemon').length);
  const stock = stockEntries(items);
  assert.equal(stock.length, items.length);
  assert.equal(matches(stock, 'Avanti Wood Shop').length, 1);
  assert.equal(matches(stock, 'Avanti Well House').length, 0);
  const product = items.find(item => item.item_number);
  assert.ok(matches(stock, "Lowe's #" + product.item_number).some(item => item.title === product.name));
  assert.equal(walmartItem('  Add 2 cans of corn to Walmart List '), '2 cans of corn');
  for (const query of ['Add to Walmart List', 'Buy coffee', 'Add milk to Walmart List later']) {
    assert.equal(walmartItem(query), undefined);
  }
}

function verifyStatus() {
  const channel = { topic: 'realtime:cfo-ops-sync', state: 'joining' };
  const session = { provider: 'Family', pending: 0, client: { getChannels: () => [channel] } };
  const current = { online: true };
  assert.equal(connectionStatus(session, current, true).live, false);
  channel.state = 'joined';
  assert.equal(connectionStatus(session, current, true).live, true);
  assert.equal(connectionStatus(session, current, false).live, false);
  session.pending = 3;
  assert.equal(connectionStatus(session, current, false).label, 'Offline · 3 queued');
  assert.equal(connectionStatus(session, current, true).live, false);
  assert.equal(connectionStatus(null, current, true).provider, 'Sheets');
}

export function verifyHomeLinks() {
  const initial = inventorySnapshot();
  verifySearch(initial.items);
  verifyStatus();
  const labels = homeStockLabels(initial);
  assert.deepEqual(labels, {
    ALL: '111 SKUs',
    TOOLS: '43 SKUs · 52 units',
    SUPPLIES: 'Supplies 41 · 0 ready projects',
    HOLIDAY_DECOR: '16 SKUs · 606.8 ft lights'
  });
  for (const tab of [...Object.keys(labels), 'PROJECTS']) {
    const hash = '#stockroom?tab=' + tab;
    assert.equal(resolveRoute(hash)?.id, 'stockroom');
    assert.equal(stockroomTab(hash), tab);
  }
  for (const hash of ['#stockroom', '#stockroom?tab=constructor', '#stockroom?tab=INVALID']) {
    assert.equal(stockroomTab(hash), 'ALL');
  }
  const { id } = catalogFor(initial, 'TOOLS').items[0];
  const update = inventoryCommand(initial, 'step', { id, delta: 1 });
  assert.equal(homeStockLabels(update.data).TOOLS, '43 SKUs · 53 units');
  const project = inventoryCommand(initial, 'createProject', { title: 'Test BOM' });
  const ready = inventoryCommand(project.data, 'requirement', {
    project_id: project.result.id, inventory_item_id: id, required_qty: 1, is_consumable: false
  });
  assert.equal(homeStockLabels(ready.data).SUPPLIES, 'Supplies 41 · 1 ready project');
}
