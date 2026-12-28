import { newId } from '../core/uuid.js';
import { analyzeCapture, cleanCapture, upload } from './intake-client.js';

export function productDraft(adapter, result, url, fields) {
  const current = adapter.read().items.find(row => row.id === result.matched_existing_item_id);
  const product = current ?? result;
  return {
    ...product, ...fields, raw_photo_url: url, stock_photo_url: null,
    qty_on_hand: fields.qty_on_hand ?? current?.qty_on_hand ?? 1,
    storage_location: fields.storage_location || current?.storage_location || 'Wood Shop'
  };
}

async function finish(adapter, item, notify) {
  try {
    const result = await cleanCapture(adapter, item);
    if (result?.warning) notify(result.warning);
  } catch (error) {
    await adapter.dispatch('applyPhoto', { id: item.id, original: item.raw_photo_url });
    notify('Studio edit unavailable. ' + error.message);
  }
}

export function intakeQueue(adapter, changed, notify) {
  const pending = new Map();
  let analysis = Promise.resolve();
  let studio = Promise.resolve();
  function schedule(label, task, photo) {
    const key = newId();
    pending.set(key, { label, photo, photo_status: 'CLEANING' });
    changed([...pending.values()]);
    const previous = photo ? analysis : studio;
    const work = previous.then(task).catch(error => {
      notify(label + ': ' + error.message);
    }).finally(() => {
      pending.delete(key);
      changed([...pending.values()]);
    });
    if (photo) analysis = work;
    else studio = work;
  }
  function clean(item) {
    schedule(item.name, () => finish(adapter, item, notify));
  }
  function rapid(image, hint, categoryId, fields) {
    const label = (hint || 'Walkaround item') + ' × ' + fields.qty_on_hand + ' · ' + fields.storage_location;
    schedule(label, async () => {
      const raw = await upload(adapter, image);
      const result = await analyzeCapture(adapter, 'rapid', [image], hint, categoryId);
      const draft = productDraft(adapter, result, raw, { ...fields, intake: 'RAPID_AUDIT' });
      const item = await adapter.dispatch('saveItem', draft);
      if (result.manual) notify('Saved with manual details. Review the name and aisle in inventory.');
      clean(item);
    }, image);
  }
  function previews(ids) {
    const items = adapter.read().items;
    for (const id of ids) {
      const item = items.find(row => row.id === id);
      if (item) clean(item);
    }
  }
  return { rapid, clean, previews };
}
