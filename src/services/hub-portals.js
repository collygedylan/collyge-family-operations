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

/** @typedef {Pick<import('../core/inventory-contracts.ts').InventoryItem, 'name'|'model_number'|'upc'|'item_number'> &
 * {mpn?: string, lowes_item_number?: string}} Product */

/** @param {keyof typeof search} store @param {Product} item */
export function reorderUrl(store, item) {
  if (!stores.includes(store)) throw Error('Unknown store.');
  const codes = [item.model_number, item.mpn, item.upc];
  if (store === 'lowes') codes.unshift(item.lowes_item_number, item.item_number);
  const term = [...codes, item.name].map(value => String(value ?? '').trim()).find(Boolean);
  if (!term) throw Error('Missing product name.');
  return portals[store].url + search[store] + encodeURIComponent(term);
}

/** @param {keyof typeof search} store @param {Product} item */
export function reorderItem(store, item) {
  return openAppPortal(reorderUrl(store, item), portals[store].title);
}
