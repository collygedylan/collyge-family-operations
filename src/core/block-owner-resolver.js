import { accounts } from './family-auth.js';
import { areas } from './zone-code-registry.js';

const codes = areas.flatMap(area => [area.code, ...area.lots.map(lot => lot.code)]);
const aliases = new Map(codes.map(code => [code.replace(/^\d\d\./, ''), code]));

export function blockCodeOf(value) {
  const code = String(value ?? '').trim().toUpperCase();
  return aliases.get(code) ?? code;
}

export function readFarmSetting(state, key, fallback) {
  const settings = (state?.tables ?? state)?.App_Settings;
  const value = Array.isArray(settings) ? settings.find(row => row.key === key)?.value : settings?.[key];
  if (value == null || value === '') return fallback;
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== 'object') throw Error('Invalid ' + key);
  return parsed;
}

function assignmentRecords(settings) {
  if (Array.isArray(settings)) return settings;
  return Object.entries(settings).map(([key, value]) => {
    const parts = key.split(/[:|/]+/);
    const blockCode = parts.pop();
    const owner = typeof value === 'string' ? { ownerUsername: value } : value;
    return { itemCode: parts[0], blockCode, ...owner };
  });
}

function member(name, users) {
  const username = String(name ?? '').trim().toLowerCase();
  const account = accounts.find(user => user.username === username);
  if (!account) return;
  const displayName = users?.find(user => user.username === username)?.display_name || account.display_name;
  return { ownerUsername: username, displayName, label: 'EVAL: ' + displayName };
}

export function ownerResolver(state) {
  const users = (state?.tables ?? state)?.Family_Users;
  const assignments = new Map();
  for (const row of assignmentRecords(readFarmSetting(state, 'table_assignments_json', {}))) {
    const owner = member(row.ownerUsername ?? row.owner_username ?? row.username ?? row.assigned_to, users);
    if (!owner) continue;
    const item = String(row.itemCode ?? row.item_code ?? '').trim().toUpperCase();
    const block = blockCodeOf(row.blockCode ?? row.block_code);
    assignments.set(item + '|' + block, owner);
  }
  return (itemCode, blockCode) => {
    const item = String(itemCode).trim().toUpperCase();
    const block = blockCodeOf(blockCode);
    const lead = /^27\.(LS-|CIT-)/.test(block) ? 'clarissa_collyge' : 'dylan_collyge';
    return assignments.get(item + '|' + block) ?? assignments.get('|' + block) ?? member(lead, users);
  };
}

export function resolveExactOwnerForBlock(itemCode, blockCode, state) {
  if (typeof itemCode === 'object') return ownerResolver(blockCode)(itemCode.itemCode, itemCode.blockCode);
  return ownerResolver(state)(itemCode, blockCode);
}
