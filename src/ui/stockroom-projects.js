import { icon as glyph } from './icons.js';
import { projectCoverage } from '../engine/project-readiness.js';
import { amountLabel, format } from '../engine/inventory-catalog.js';
import { escapeHtml as h, icon } from './stockroom-icons.js';

const statuses = {
  WAITING_ON_SUPPLIES: 'Waiting on supplies', READY_TO_START: 'Ready to start',
  IN_PROGRESS: 'In progress', COMPLETED: 'Completed'
};

function lineRow(line, editable) {
  const label = line.is_consumable ? 'Consumable' : 'Reusable';
  const required = h(amountLabel(line.required_qty, line.item.unit_label));
  const available = editable ? ' • ' + format(line.item.qty_on_hand) + ' on hand' : '';
  const controls = editable ? `<button data-line="${h(line.id)}">Edit</button>
    <button data-remove="${h(line.id)}" aria-label="Remove ${h(line.item.name)}">${icon('Close', 16)}</button>` : '';
  return `<li><span class="sr-check" data-covered="${!editable || line.covered}">${!editable || line.covered ? glyph('check') : '–'}</span>
    <div><b>${h(line.item.name)}</b><small>${label} • ${required}${available}</small></div>${controls}</li>`;
}

function actions(id, status) {
  if (status === 'COMPLETED') return '';
  if (status === 'IN_PROGRESS') return `<button class="sr-start" data-complete="${id}">Complete Project</button>`;
  const start = status === 'READY_TO_START' ? `<button class="sr-start" data-start="${id}">Start Project ${icon('Arrow', 16)}</button>` : '';
  return `<button data-require="${id}">${icon('Plus', 17)} Add requirement</button>
    <button data-plan="${id}">Plan a supply</button>${start}`;
}

function projectCard(data, project) {
  const { lines, covered } = projectCoverage(data, project);
  const editable = ['WAITING_ON_SUPPLIES', 'READY_TO_START'].includes(project.status);
  const meter = editable ? `<label>${covered} / ${lines.length} items ready
    <progress value="${covered}" max="${lines.length || 1}"></progress></label>` : '';
  const note = editable ? 'Consumables are deducted when you start. Reusable tools stay on hand.' : 'Consumables deducted at start.';
  return `<article class="sr-project">
    <small class="sr-state" data-state="${h(project.status)}">${h(statuses[project.status])}</small>
    <h3>${h(project.title)}</h3>${project.description ? '<p>' + h(project.description) + '</p>' : ''}${meter}
    <ul>${lines.map(line => lineRow(line, editable)).join('')}</ul>
    <p>${note}</p><div class="sr-project-actions">${actions(h(project.id), project.status)}</div></article>`;
}

export function renderProjects(view) {
  const { data, root } = view;
  const empty = `<div class="sr-empty">${icon('Clipboard', 40)}<h3>Build your first project</h3>
    <p>Add the tools and supplies you need. You’ll see when everything is on hand.</p></div>`;
  root.querySelector('.sr-results').innerHTML = `<div class="sr-heading"><h2>Projects</h2>
    <button data-project class="sr-primary">${icon('Plus', 18)} New Project</button></div>
    <div class="sr-grid">${data.projects.map(project => projectCard(data, project)).join('')}</div>
    ${data.projects.length ? '' : empty}`;
}
