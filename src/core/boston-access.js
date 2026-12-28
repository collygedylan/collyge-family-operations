// @ts-check
/** @import {Actor} from './boston-contracts.ts' */

/** @param {unknown} value @returns {value is Actor} */
export function isPrivateFamilyAccount(value) {
  return value === 'dylan_collyge' || value === 'clarissa_collyge';
}

/** Display text alone is never a credential. The shell supplies the active canonical account.
 * @param {unknown} user */
export function canAccessBostonTracker(user) {
  if (typeof user === 'string') return isPrivateFamilyAccount(identity(user));
  if (!user || typeof user !== 'object' || Array.isArray(user)) return false;
  const record = /** @type {Record<string, unknown>} */ (user);
  if (record.preview || record.authenticated === false) return false;
  const names = [record.username, record.handle, record.email].filter(value => value != null).map(identity);
  return names.length > 0 && names.every(name => name === names[0] && isPrivateFamilyAccount(name));
}

/** @param {unknown} value */
function identity(value) {
  if (typeof value !== 'string') return '';
  const name = value.trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+$/.test(name) ? name.split('@')[0] : name;
}
