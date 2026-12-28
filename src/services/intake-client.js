import { hydrateInventory } from '../core/inventory-store.js';
import { manualProduct, manualReceipt } from '../engine/intake-matching.js';
import { previewCard, storePhoto } from './intake-media.js';

async function post(name, body, timeout = 105000) {
  const response = await fetch('/api/inventory/' + name, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    cache: 'no-store', body: JSON.stringify(body), signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw Error('Inventory service returned HTTP ' + response.status + '.');
  return response.json();
}

export async function connectInventory(signal, refresh) {
  const mode = document.querySelector('meta[name="inventory-api"]')?.content;
  if (!mode) return null;
  let snapshot = hydrateInventory(await post('snapshot', {}, 4500));
  let pending = Promise.resolve();
  function serialize(task) {
    const work = pending.then(task, task);
    pending = work;
    return work;
  }
  function update(data) {
    snapshot = hydrateInventory(data);
    if (!signal.aborted) refresh();
    else window.dispatchEvent(new Event('inventory:server-changed'));
  }
  function reload() {
    return serialize(async () => update(await post('snapshot', {})));
  }
  function dispatch(action, input) {
    return serialize(async () => {
      const { data, events, result } = await post('command', { action, input });
      update(data);
      for (const detail of events) window.dispatchEvent(new CustomEvent('inventory:project-ready', { detail }));
      return result;
    });
  }
  window.addEventListener('inventory:server-changed', () => {
    reload().catch(error => window.reportError(error));
  }, { signal });
  return { read: () => snapshot, dispatch, reload, mode };
}

export function missingPhotos(items) {
  return items.filter(item => !item.stock_photo_url && !['CLEANING', 'QUEUED'].includes(item.photo_status));
}

export async function backfillPhotos(adapter, items, signal, notify) {
  let generated = 0;
  for (const [index, item] of items.entries()) {
    if (signal.aborted) return;
    notify('Generating studio photo ' + (index + 1) + ' of ' + items.length + ' · ' + item.name);
    const reply = await post('backfill-stock-photos', { itemId: item.id }, 130000);
    if (!reply.configured) throw Error('Image provider disconnected. Restart the local server.');
    if (reply.failed) throw Error(reply.warning + ' Saved photos are kept. Retry to continue.');
    generated += reply.generated;
    await adapter.reload();
  }
  if (!signal.aborted) notify('Studio photos generated · ' + generated + ' of ' + items.length);
}

export async function upload(adapter, image) {
  return adapter.mode ? (await post('upload', { image })).url : storePhoto(image);
}

function summary(data) {
  return data.items.map(({ id, name, item_number, upc, model_number }) => ({ id, name, item_number, upc, model_number }));
}

export async function analyzeCapture(adapter, mode, photos, hint, categoryId) {
  const data = adapter.read();
  const receipt = mode === 'receipt';
  const request = { liveCategories: data.categories, userHint: hint, categoryId };
  if (adapter.mode) {
    try {
      if (receipt) return await post('parse-receipt', {
        ...request, receiptImageUrl: photos[0], existingItemsSummary: summary(data)
      });
      return await post('analyze-item', { ...request, imageUrls: photos });
    } catch (error) {
      request.warning = error.message;
    }
  }
  const result = receipt ? manualReceipt(hint, data) : manualProduct(hint, categoryId, data);
  return { ...result, manual: true, warning: request.warning };
}

export async function cleanCapture(adapter, item) {
  const original = item.raw_photo_url;
  const preview = original || adapter.mode === 'ai' ? null : previewCard(item);
  if (adapter.mode) {
    const result = await post('clean-stock-photo', { itemId: item.id, rawImageUrl: original, previewImageUrl: preview });
    await adapter.reload();
    return result;
  }
  const stock = preview ? await storePhoto(preview) : null;
  return adapter.dispatch('applyPhoto', { id: item.id, original, stock_photo_url: stock });
}
