import assert from 'node:assert/strict';
import { inventoryCommand, inventorySnapshot } from '../src/core/inventory-store.js';
import { resolveRoute } from '../src/core/module-registry.js';
import { catalogFor } from '../src/engine/inventory-catalog.js';
import { homeStockLabels } from '../src/ui/mobile-nav.js';
import { stockroomTab } from '../src/ui/stockroom-catalog.js';

export function verifyHomeLinks() {
  const initial = inventorySnapshot();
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
