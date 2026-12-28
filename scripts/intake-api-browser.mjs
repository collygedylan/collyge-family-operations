import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { openDatabase, readInventory, commitInventory } from '../server/inventory-db.mjs';
import { inventoryServer } from '../server/index.mjs';
import { captureFlow, verifyCapture } from './intake-browser-checks.mjs';

async function load(send, run, url) {
  await send('Page.navigate', { url });
  for (let n = 0; n < 150; n++) {
    const mounted = await run(origin => location.origin === origin &&
      document.querySelector('meta[name=inventory-api]')?.content === 'manual' &&
      Boolean(document.querySelector('.stockroom [data-page=SUPPLIES]')), new URL(url).origin);
    if (mounted) return;
    await wait(40);
  }
  throw Error('Local inventory API failed to mount.');
}

export async function verifyInventoryServer(send, run) {
  const directory = await mkdtemp(resolve('server/test-data-'));
  const db = await openDatabase();
  const server = inventoryServer({ db, directory, ai: null });
  try {
    const project = await commitInventory(db, 'createProject', { title: 'Receipt test' });
    const tool = project.data.items.find(item => item.item_number === '961862');
    await commitInventory(db, 'requirement', {
      project_id: project.result.id, inventory_item_id: tool.id, required_qty: 3, is_consumable: false
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    await load(send, run, 'http://127.0.0.1:' + server.address().port + '/#stockroom');
    for (const mode of ['rapid', 'single', 'receipt']) {
      await run(() => document.querySelector('.stockroom [data-page=SUPPLIES]').click());
      const name = await run(captureFlow, mode, 'server');
      await run(verifyCapture, mode, name);
    }
    const data = await readInventory(db);
    assert.equal(data.projects[0].status, 'READY_TO_START');
    assert.equal(await run(() => document.querySelector('.sr-banner b')?.textContent), 'Project Ready: Receipt test');
    assert.equal(data.items.length, 46);
    assert.deepEqual(data.transactions.map(row => row.source_type).sort(), ['RAPID_AUDIT', 'RECEIPT_SCAN', 'SINGLE_PHOTO']);
    assert.equal(data.items.find(row => row.name.endsWith('server receipt')).photo_status, 'READY');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await db.close();
    assert(directory.startsWith(resolve('server/test-data-')));
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  }
}
