// @ts-check
export const portals = Object.freeze({
  arvest: { title: 'Arvest Online', url: 'https://www.arvest.com/personal/signon/logon' },
  home: { title: 'Google Home', url: 'https://home.google.com' },
  amazon: { title: 'Amazon', url: 'https://www.amazon.com' },
  lowes: { title: "Lowe's", url: 'https://www.lowes.com' },
  walmart: { title: 'Walmart', url: 'https://www.walmart.com' }
});

const hosts = new Set([...Object.values(portals).map(entry => new URL(entry.url).origin), 'https://docs.google.com']);
const search = { lowes: '/search?searchTerm=', amazon: '/s?k=', walmart: '/search?q=' };
export const stores = Object.freeze(/** @type {Array<keyof typeof search>} */ (Object.keys(search)));

/** @param {string} url @param {string} title */
export async function openAppPortal(url, title) {
  const target = new URL(url);
  if (!hosts.has(target.origin) || target.protocol !== 'https:' || target.username || target.password || !title.trim()) {
    throw Error('Unsupported portal.');
  }
  window.open(target.href, '_blank', 'noopener,noreferrer');
}

/** @param {keyof typeof portals} key */
export function openService(key) {
  const { url, title } = portals[key];
  return openAppPortal(url, title);
}

/** @typedef {Pick<import('../core/inventory-contracts.ts').InventoryItem, 'name'|'brand'|'model_number'> &
 * {mpn?: string, item_number?: string|null}} Product */

/** @param {Product} item */
function productModel(item) {
  for (const value of [item.model_number, item.mpn]) {
    const code = String(value ?? '').trim().replace(/\s+/g, ' ');
    if (!/\d/.test(code)) continue;
    if (/^[\da-z]+(?:-[\da-z]+)*$/i.test(code) && !/^\d+-?(in|ft|lb|pc)$/i.test(code)) return code;
    if (/^[A-Z][A-Z\d-]* \d[\dA-Z-]*(?: [A-Z]{1,3})?$/.test(code)) return code;
  }
  return '';
}

/** @param {string} title */
function cleanTitle(title) {
  return title.replace(/\([^)]*\)/g, ' ')
    .replace(/(\d)["″”]/g, '$1 in ')
    .replace(/(\d)-(in|ft)\b/gi, '$1 $2')
    .replace(/\bquarter-turn\b/gi, 'Quarter Turn')
    .trim();
}

/** @param {string} phrase */
function uniqueTerms(phrase) {
  // Keep paired dimensions together so a square retains both measurements.
  const tokens = phrase.match(/\S+ (?:in|ft) x \S+ (?:in|ft)\b|\S+/gi) ?? [];
  const words = new Map();
  for (const word of tokens) {
    const key = word.toLowerCase();
    if (!words.has(key)) words.set(key, word);
  }
  return [...words.values()].join(' ');
}

/** @param {keyof typeof search} store @param {Product} item */
function searchTerm(store, item) {
  const brand = item.brand?.trim() ?? '';
  let title = cleanTitle(item.name ?? '');
  let model = productModel(item);
  const rainBird = /\brain bird\b/i.test(brand + ' ' + title);
  if (rainBird && (/^1802VAN$/i.test(model) || /\b1802VAN\b/i.test(item.name))) {
    model = store === 'lowes' ? '1802AP' : '1802VAN';
    title = title.replace(/\b(?:1800\s+Series|1802VAN)\b/gi, ' ');
  }
  const number = String(item.item_number ?? '').trim();
  const withNumber = ['6565079', '9023832', '2416790'].includes(number);
  const term = withNumber
    ? uniqueTerms([brand, title, model, number].join(' '))
    : uniqueTerms(brand + ' ' + model + ' ' + title);
  if (!title || term.toLowerCase() === model.toLowerCase() || /^\S*\d\S*$/.test(term)) {
    throw Error('Missing product name.');
  }
  return term;
}

/** @param {keyof typeof search} store @param {Product} item */
export function reorderUrl(store, item) {
  if (!stores.includes(store)) throw Error('Unknown store.');
  return portals[store].url + search[store] + encodeURIComponent(searchTerm(store, item));
}

/** @param {keyof typeof search} store @param {Product} item */
export function reorderItem(store, item) {
  return openAppPortal(reorderUrl(store, item), portals[store].title);
}
