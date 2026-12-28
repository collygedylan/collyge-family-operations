// @ts-check
/** @import { InventorySnapshot, InventoryInput, Project, ProjectReadyBanner } from '../core/inventory-contracts.ts' */
import { newId } from '../core/uuid.js';

const waiting = 'WAITING_ON_SUPPLIES';
const ready = 'READY_TO_START';

/** @param {InventorySnapshot} data @param {Project} project */
export function projectCoverage(data, project) {
  const rows = data.requirements.filter(row => row.project_id === project.id);
  const lines = rows.map(row => {
    const item = data.items.find(entry => entry.id === row.inventory_item_id);
    if (!item) throw Error('A project item is missing. Check inventory before starting.');
    return { ...row, item, covered: item.qty_on_hand >= row.required_qty };
  });
  const covered = lines.filter(line => line.covered).length;
  return { lines, covered, complete: lines.length > 0 && covered === lines.length };
}

/** @param {InventorySnapshot} data @param {string} now @returns {ProjectReadyBanner[]} */
export function evaluateProjectReadiness(data, now) {
  /** @type {ProjectReadyBanner[]} */
  const notifications = [];
  for (const project of data.projects) {
    if (![waiting, ready].includes(project.status)) continue;
    const next = projectCoverage(data, project).complete ? ready : waiting;
    if (project.status === next) continue;
    project.status = next;
    project.ready_notified_at = next === ready ? now : null;
    if (next === ready) notifications.push({
      type: 'PROJECT_READY', active: true, project_id: project.id, title: project.title, ready_notified_at: now
    });
  }
  return notifications;
}

/** @param {unknown} value @param {string} label */
export function requireText(value, label) {
  const text = String(value ?? '').trim();
  if (!text) throw Error('Enter ' + label + '.');
  return text;
}

/** @param {unknown} value */
export function quantity(value, allowZero = false) {
  const number = Number(value);
  if (String(value ?? '').trim() && Number.isFinite(number) && number <= Number.MAX_SAFE_INTEGER &&
    (allowZero ? number >= 0 : number > 0)) return number;
  throw Error(allowZero ? 'Enter zero or a positive quantity.' : 'Enter a positive quantity.');
}

/** @template {{id: string}} T @param {T[]} rows @param {string | undefined} id */
export function findRow(rows, id) {
  const row = rows.find(entry => entry.id === id);
  if (!row) throw Error('This record is unavailable. Reopen the workspace.');
  return row;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input */
export function createProject(data, input) {
  /** @type {Project} */
  const project = {
    id: newId(), title: requireText(input.title, 'a project title'),
    description: input.description?.trim() || null, status: waiting, ready_notified_at: null
  };
  data.projects.unshift(project);
  return project;
}

/** @param {InventorySnapshot} data @param {string | undefined} projectId */
function editableProject(data, projectId) {
  const project = findRow(data.projects, projectId);
  if (![waiting, ready].includes(project.status)) throw Error('This project has already started.');
  return project;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input */
export function setRequirement(data, input) {
  const project = editableProject(data, input.project_id);
  const item = findRow(data.items, input.inventory_item_id);
  const row = data.requirements.find(line => line.project_id === project.id && line.inventory_item_id === item.id);
  const fields = { required_qty: quantity(input.required_qty), is_consumable: Boolean(input.is_consumable) };
  if (row) Object.assign(row, fields);
  else data.requirements.push({
    id: newId(), project_id: project.id, inventory_item_id: item.id, ...fields
  });
}

/** @param {InventorySnapshot} data @param {InventoryInput} input */
export function removeRequirement(data, input) {
  const row = findRow(data.requirements, input.id);
  editableProject(data, row.project_id);
  data.requirements = data.requirements.filter(line => line.id !== row.id);
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
export function startProject(data, input, now) {
  const project = editableProject(data, input.id);
  const coverage = projectCoverage(data, project);
  if (project.status !== ready || !coverage.complete) throw Error('Check all required quantities before starting.');
  for (const line of coverage.lines) {
    if (!line.is_consumable) continue;
    line.item.qty_on_hand = Number((line.item.qty_on_hand - line.required_qty).toPrecision(15));
    line.item.updated_at = now;
  }
  project.status = 'IN_PROGRESS';
}

/** @param {InventorySnapshot} data @param {InventoryInput} input */
export function completeProject(data, input) {
  const project = findRow(data.projects, input.id);
  if (project.status !== 'IN_PROGRESS') throw Error('Only a started project can be completed.');
  project.status = 'COMPLETED';
}
