import { readInventory, commitInventory } from './inventory-db.mjs';

function unchanged(before, current) {
  if (!current || current.stock_photo_url) return false;
  const fields = ['name', 'brand', 'item_number', 'model_number', 'raw_photo_url', 'photo_status'];
  return fields.every(field => before[field] === current[field]);
}

async function generate(ctx, item, cleaning) {
  const { db, ai, storage } = ctx;
  const bytes = await ai.stock(item);
  const current = (await readInventory(db)).items.find(row => row.id === item.id);
  if (!unchanged(item, current) || cleaning.has(item.id)) return 'skipped';
  const url = await storage.write(bytes, item.id);
  await commitInventory(db, 'saveItem', {
    ...current, stock_photo_url: url + '&generated=1', use_raw: current.photo_status === 'USE_RAW'
  });
  return 'generated';
}

export function createBackfill(ctx, cleaning) {
  const active = new Set();
  async function processOne(id) {
    if (active.has(id) || cleaning.has(id)) return 'skipped';
    active.add(id);
    try {
      const item = (await readInventory(ctx.db)).items.find(row => row.id === id);
      if (!item || item.stock_photo_url || ['CLEANING', 'QUEUED'].includes(item.photo_status)) return 'skipped';
      return await generate(ctx, item, cleaning);
    } finally {
      active.delete(id);
    }
  }

  return async ({ itemId } = {}) => {
    if (!ctx.ai) return { configured: false };
    const { items } = await readInventory(ctx.db);
    if (itemId !== undefined && !items.some(item => item.id === itemId)) throw Error('Unknown product.');
    const ids = itemId ? [itemId] : items.filter(item => !item.stock_photo_url).map(item => item.id);
    const result = { configured: true, generated: 0, skipped: 0, failed: 0 };
    for (const id of ids) {
      try {
        const status = await processOne(id);
        result[status]++;
      } catch (error) {
        result.failed++;
        result.warning = error.name === 'TimeoutError' ? 'Image generation timed out.' :
          'Could not save a studio photo. Check provider access and WebP conversion.';
        break;
      }
    }
    return result;
  };
}
