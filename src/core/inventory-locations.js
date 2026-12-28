// @ts-check
/** @import { InventoryItem, InventoryInput } from './inventory-contracts.ts' */
/** @typedef {Record<string, number>} Balances */

export const buildings = Object.freeze(['Wood Shop', 'Pool House', 'Well House', 'Barn']);

/** @param {unknown} value */
export function quantity(value, allowZero = false) {
  const number = Number(value);
  if (String(value ?? '').trim() && Number.isFinite(number) && number <= Number.MAX_SAFE_INTEGER &&
    (allowZero ? number >= 0 : number > 0)) return number;
  throw Error(allowZero ? 'Enter zero or a positive quantity.' : 'Enter a positive quantity.');
}

/** @param {string | undefined} value */
function building(value) {
  const name = value?.trim();
  if (!name) throw Error('Choose a building.');
  return buildings.find(place => place.toLowerCase() === name.toLowerCase()) ?? name;
}

/** @param {number} a @param {number} b */
function add(a, b) {
  if (!a || !b) return quantity(a + b, true);
  const value = a + b;
  return quantity(Number.isInteger(value) ? value : Number(value.toPrecision(15)), true);
}

/** @param {Balances} balances @param {string} name */
function at(balances, name) {
  return Object.hasOwn(balances, name) ? balances[name] : 0;
}

/** @param {Balances} source @param {string} fallback */
function summarize(source, fallback) {
  if (!source || Array.isArray(source) || typeof source !== 'object') throw Error('Invalid building counts.');
  /** @type {Map<string,number>} */
  const amounts = new Map();
  for (const [key, value] of Object.entries(source)) {
    const name = building(key);
    if (typeof value !== 'number') throw Error('Enter a numeric quantity.');
    if (value !== 0) amounts.set(name, add(amounts.get(name) ?? 0, quantity(value)));
  }
  const order = new Set([...buildings, ...amounts.keys()]);
  const names = [...order].filter(name => amounts.has(name));
  const location_balances = Object.fromEntries(names.map(name => [name, amounts.get(name) ?? 0]));
  const total = names.reduce((sum, name) => add(sum, location_balances[name]), 0);
  const location = names.length > 1 ? names.map(name => name + ' (' + location_balances[name] + ')').join(' · ')
    : names[0] ?? building(fallback);
  return { location_balances, quantity: total, location, qty_on_hand: total, storage_location: location };
}

/** @param {Partial<InventoryItem>} item */
export function stockFields(item) {
  const fallback = item.storage_location?.trim() || item.location?.trim() || buildings[0];
  const source = item.location_balances ?? item.specs_json?.location_balances ??
    { [fallback]: quantity(item.qty_on_hand ?? item.quantity, true) };
  return summarize(source, fallback);
}

/** @param {InventoryItem} item @param {string} [selected] */
export function stockTarget(item, selected) {
  const location_balances = item.location_balances ?? stockFields(item).location_balances;
  const name = selected || Object.keys(location_balances)[0] || item.storage_location || buildings[0];
  return { name, count: at(location_balances, name) };
}

/** @param {InventoryItem | null} item @param {InventoryInput} input */
export function savedStock(item, input) {
  if (!item && input.location_balances && input.qty_on_hand === undefined && input.quantity === undefined) {
    return summarize(input.location_balances, buildings[0]);
  }
  const qty_on_hand = quantity(input.qty_on_hand ?? input.quantity, true);
  const storage_location = input.storage_location ?? input.location;
  if (item && Object.keys(stockFields(item).location_balances).length > 1) {
    if (qty_on_hand !== item.qty_on_hand || storage_location !== item.storage_location) {
      throw Error('Use Manage Location & Quantity to edit split stock.');
    }
    return stockFields(item);
  }
  return stockFields({ qty_on_hand, storage_location });
}

/** @param {InventoryItem} item @param {number} delta @param {string} [selected] */
export function adjustStock(item, delta, selected) {
  if (typeof delta !== 'number' || !Number.isFinite(delta) || !delta) throw Error('Enter a positive quantity.');
  const { name, count } = stockTarget(item, selected);
  if (count + delta < 0) throw Error('Not enough stock in ' + name + '.');
  const balances = { ...stockFields(item).location_balances, [name]: add(count, delta) };
  return summarize(balances, name);
}

/** @param {InventoryItem} item @param {number} amount */
export function consumeStock(item, amount) {
  const balances = stockFields(item).location_balances;
  for (const [name, count] of Object.entries(balances)) {
    const used = Math.min(amount, count);
    balances[name] = add(count, -used);
    amount = add(amount, -used);
    if (!amount) break;
  }
  if (amount) throw Error('Not enough stock.');
  return summarize(balances, stockTarget(item).name);
}

/** @param {InventoryItem} item @param {InventoryInput} input */
export function locationChange(item, input) {
  const { operation, delta } = input;
  if (operation === 'breakdown' && input.location_balances) {
    return summarize(input.location_balances, stockTarget(item).name);
  }
  if (operation === 'adjust' && delta !== undefined) return adjustStock(item, delta, building(input.to));
  const to = building(input.to);
  if (operation === 'move') return summarize({ [to]: item.qty_on_hand }, to);
  if (operation !== 'transfer') throw Error('Choose a stock action.');
  const from = building(input.from);
  if (from === to) throw Error('Choose two different locations.');
  const balances = stockFields(item).location_balances;
  const amount = quantity(input.amount);
  if (amount > at(balances, from)) throw Error('Not enough stock in ' + from + '.');
  const result = summarize({ ...balances, [from]: add(balances[from], -amount),
    [to]: add(at(balances, to), amount) }, to);
  if (result.quantity !== item.qty_on_hand) throw Error('Transfer would change the total. Check the amount.');
  return result;
}
