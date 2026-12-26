import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';

const hardware = [
  ['90-ft / 1 HP Well', 'Groundwater supply', 'M-10 10H10M-6 10V-9H5Q11-9 11-3V0M-11-3H0M-3-9V-14'],
  ['House tank + 1″ CSV1A', '50 PSI valve', 'M-8-7a8 5 0 0 1 16 0V7a8 5 0 0 1-16 0ZM-8 3H8M0-12V-15'],
  ['Backflow + 150-mesh filter', 'Main supply protection', 'M-13-9H13L4 2V10L-4 13V2ZM-7-4H7'],
  ['35–40 PSI blowout port', 'Seasonal air connection', 'M-13 6H13M0 6V-9M-6-9H6M-5-4H5'],
  ['1,150 LF · S 4725 Rd flowerbed', 'Concealed 2″ layflat', 'M0 12V-1Q-12-1-12-10Q0-11 0-1Q13-2 13-12Q0-12 0-1M-13 12H13'],
  ['Sched-80 steel sleeve', 'Under asphalt · 2″ Camlocks', 'M-14-10H14M-14 4H14M-9-2V10H9V-2ZM-4-2V10M4-2V10']
];

const tail = / \[Water: (Idle|Running), Camlock (connected|unclipped)\]$/;

export function waterState(row) {
  const match = row.notes?.match(tail);
  return { running: match?.[1] === 'Running', unclipped: match?.[2] === 'unclipped' };
}

export function toggleWater(id, action) {
  const rows = getSnapshot().Irrigation_Zones;
  const row = rows.find(item => item.id === id);
  if (!row || !['running', 'unclipped'].includes(action)) throw Error('Unknown irrigation control');
  const state = waterState(row);
  state[action] = !state[action];
  if (state.running && state.unclipped) throw Error('Mark idle before unclipping. Reconnect before running.');
  const other = rows.find(item => item.id !== id && waterState(item).running);
  if (state.running && other) throw Error('Mark ' + other.name + ' idle first.');
  const status = state.running ? 'Running' : 'Idle';
  const coupling = state.unclipped ? 'unclipped' : 'connected';
  const notes = (row.notes || '').replace(tail, '') + ` [Water: ${status}, Camlock ${coupling}]`;
  upsertRow('Irrigation_Zones', { ...row, notes });
}

function station([name, description, icon], index) {
  return `<g transform="translate(38 ${38 + index * 73})">
    <rect x="-31" y="-29" width="345" height="58" rx="12" fill="white" stroke="#bfd8e3"/>
    <circle r="22" fill="#deeff5"/>
    <path d="${icon}" stroke="#08698c" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <text x="35" y="-4" font-size="16" font-weight="700">${name}</text>
    <text x="35" y="16" font-size="14" fill="#44677b">${description}</text>
    <path d="M-5 32H5L0 39Z" fill="#096586"/>
  </g>`;
}

function manifold() {
  return `<svg viewBox="0 0 360 517" width="100%" role="img" aria-label="Flow from the well to the zone manifold" fill="#103e54">
    <path d="M38 36V478H320" fill="none" stroke="#4395b7" stroke-width="4"/>
    ${hardware.map(station).join('')}
    <rect x="7" y="447" width="345" height="64" rx="12" fill="#0c526f"/>
    <g text-anchor="middle" fill="white">
      <text x="180" y="471" font-weight="700" font-size="16">12 sequential zones · 8–10 GPM</text>
      <text x="180" y="494" font-size="14">3/4″ poly · 5-GPH downward micro-sprayers</text>
    </g>
  </svg>`;
}

function branch(index) {
  const n = String(index + 1).padStart(2, '0');
  return `<g transform="translate(8 ${index * 84 + 3})" data-branch="${index}">
    <path d="M6 0V84M6 38H24" stroke="#4395b7" stroke-width="3" fill="none"/>
    <rect x="21" y="1" width="322" height="78" rx="10" fill="#fff" stroke="#b4cfda"/>
    <text x="31" y="32" font-size="13" font-weight="700" fill="#447281">${n}</text>
    <text x="55" y="21" font-weight="600" font-size="14" data-name=""></text>
    ${control('running', 53, 108)}${control('unclipped', 166, 169)}
  </g>`;
}

function control(action, x, w) {
  return `<g role="button" tabindex="0" data-water="${action}" style="cursor:pointer" transform="translate(${x} 25)">
    <rect width="${w}" height="48" rx="7"/>
    <text y="29" x="${w / 2}" text-anchor="middle" font-size="14" font-weight="600"></text>
  </g>`;
}

function patchControl(group, active, text, name) {
  group.setAttribute('aria-pressed', String(active));
  group.setAttribute('aria-label', name + ' · ' + text);
  group.querySelector('rect').setAttribute('fill', active ? '#086852' : '#e7f1f4');
  group.setAttribute('fill', active ? 'white' : '#104962');
  group.querySelector('text').textContent = text;
}

function sequence(rows) {
  return [...rows].sort((a, b) => a.id.localeCompare(b.id));
}

export function patchWater(container, rows) {
  const ordered = sequence(rows);
  for (const branch of container.querySelectorAll('[data-branch]')) {
    const row = ordered[Number(branch.dataset.branch)];
    if (!row) continue;
    const { running, unclipped } = waterState(row);
    branch.dataset.id = row.id;
    branch.querySelector('[data-name]').textContent = row.name;
    const [flow, lock] = branch.querySelectorAll('[data-water]');
    patchControl(flow, running, running ? '● Running' : '○ Idle', row.name);
    patchControl(lock, unclipped, unclipped ? 'Camlock unclipped' : 'Camlock connected', row.name);
  }
}

function change(container, target) {
  const status = container.querySelector('[role="status"]');
  const button = target.closest('[data-water]');
  if (!button) return;
  const id = button.closest('[data-branch]').dataset.id;
  try {
    toggleWater(id, button.dataset.water);
    status.textContent = 'Recorded on this device.';
  } catch (error) {
    status.textContent = error.message;
  }
}

export function mountView(container, ctx) {
  container.innerHTML = `<h3>Well &amp; blowout</h3>
    <p>Tap a status to log one zone at a time. In November, log each Camlock as you unclip it.
      These records do not operate the equipment.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px;align-items:start">
      <div style="background:#eff6f8;border-radius:16px">${manifold()}</div>
      <div>
        <div role="status" style="position:sticky;top:0;background:#e2f2f7;color:#12384b;padding:9px;z-index:1">Zone log · November Camlocks</div>
        <svg viewBox="0 0 360 ${ctx.rows.length * 84 + 6}" width="100%" fill="#103e54" aria-label="Sequential zone log">
          ${ctx.rows.map((_, i) => branch(i)).join('')}
        </svg>
      </div>
    </div>`;
  container.onclick = event => change(container, event.target);
  container.onkeydown = event => {
    if (!['Enter', ' '].includes(event.key) || !event.target.closest('[data-water]')) return;
    event.preventDefault();
    if (!event.repeat) change(container, event.target);
  };
  patchWater(container, ctx.rows);
}
