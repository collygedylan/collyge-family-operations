import { readInventory, commitInventory } from './inventory-db.mjs';
import { createBackfill } from './stock-backfill.mjs';
import { productSchema, receiptSchema, validateOutput, visionPrompt } from './vision-schema.mjs';
import { assignProduct, manualProduct, manualReceipt, receiptSuggestions } from '../src/engine/intake-matching.js';

async function analyze(ctx, body, receipt) {
  const { db, storage, ai } = ctx;
  const urls = receipt ? [body.receiptImageUrl] : body.imageUrls;
  if (!Array.isArray(urls) || !urls.length || urls.length > 3) throw Error('Choose 1 to 3 images.');
  const images = await Promise.all(urls.map(url => storage.read(url)));
  const hint = String(body.userHint ?? '').slice(0, 3000);
  const data = await readInventory(db);
  const selected = new Set(body.liveCategories?.map(row => row.id));
  const categories = data.categories.filter(row => !selected.size || selected.has(row.id));
  if (!categories.length) throw Error('No valid aisles.');
  const catalog = { categories, items: data.items };
  if (ai) {
    const schema = receipt ? receiptSchema : productSchema;
    const prompt = visionPrompt(receipt, categories, hint);
    const result = validateOutput(schema, await ai.analyze(images, prompt, schema));
    if (receipt) return receiptSuggestions(result, categories, data.items);
    result.specs_json = Object.fromEntries(Object.entries(result.specs_json).filter(([, value]) => value !== null));
    return assignProduct(result, categories, data.items);
  }
  const result = receipt ? manualReceipt(hint, catalog) : manualProduct(hint, body.categoryId, catalog);
  return { ...result, manual: true };
}

async function clean(ctx, body) {
  const { db, ai, storage } = ctx;
  const id = body.itemId;
  const item = (await readInventory(db)).items.find(row => row.id === id);
  if (!item) throw Error('Unknown product.');
  let original = body.rawImageUrl || null;
  if (original?.startsWith('data:')) original = await storage.write((await storage.read(original)).data);
  if (item.raw_photo_url && original !== item.raw_photo_url) throw Error('Photo has changed.');
  if (original && (original !== item.raw_photo_url || item.photo_status !== 'CLEANING')) {
    await storage.read(original);
    await commitInventory(db, 'queuePhoto', { id, raw_photo_url: original });
  }
  if (!original && item.photo_status !== 'QUEUED') throw Error('No pending preview.');
  let stock = null;
  let warning;
  try {
    const bytes = await studioImage(ai, storage, original, body.previewImageUrl, item.name);
    const current = (await readInventory(db)).items.find(row => row.id === id);
    if (current.raw_photo_url !== original || !['QUEUED', 'CLEANING'].includes(current.photo_status)) return current;
    stock = await storage.write(bytes, id);
  } catch (error) {
    warning = ai ? 'Studio edit failed. Original retained.' : 'No image provider. Original retained.';
    if (!original) warning = 'Product preview unavailable.';
    if (error.name === 'TimeoutError') warning = 'Studio edit timed out.';
  }
  const { result } = await commitInventory(db, 'applyPhoto', { id, original, stock_photo_url: stock });
  return { ...result, warning };
}

async function studioImage(ai, storage, original, preview, name) {
  if (ai && original) return ai.clean(await storage.read(original));
  if (ai) return ai.preview(name);
  if (!original && preview) return (await storage.read(preview)).data;
  throw Error('No image provider.');
}

export function inventoryRoutes(ctx) {
  const cleaning = new Map();
  const routes = {
    snapshot: () => readInventory(ctx.db),
    command: body => commitInventory(ctx.db, body.action, body.input),
    upload: async body => ({ url: await ctx.storage.write((await ctx.storage.read(body.image)).data) }),
    'analyze-item': body => analyze(ctx, body, false),
    'parse-receipt': body => analyze(ctx, body, true),
    'backfill-stock-photos': createBackfill(ctx, cleaning),
    'clean-stock-photo': body => {
      const id = body.itemId;
      if (cleaning.has(id)) throw Error('Image edit already in progress.');
      const work = clean(ctx, body).finally(() => cleaning.delete(id));
      cleaning.set(id, work);
      return work;
    }
  };
  return async (name, input) => {
    if (!Object.hasOwn(routes, name)) throw Error('Unknown endpoint.');
    return routes[name](input);
  };
}
