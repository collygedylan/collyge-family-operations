import { areaName, areaRows, blocks, shopBatch, totals } from '../engine/drive-build.js';

export function centerSpec(width) {
  const inches = width + 2 + 84;
  return `${Math.floor(inches / 12)}' ${inches % 12}" (${inches}") centers`;
}

function dimension(ft) {
  const tenths = Math.round(ft * 120);
  return `${Math.floor(tenths / 120)}'${tenths % 120 / 10}"`;
}

function cuts(wall) {
  if (!wall) return '—';
  return [wall.starter && dimension(wall.starter), wall.full && wall.full + "×16'",
    wall.mid && dimension(wall.mid), wall.tail && dimension(wall.tail)].filter(Boolean).join(' + ');
}

function checklist(t, batch) {
  const { width, balusters, starters, mids, tails, spliceCuts } = batch;
  const items = [`${t.uncut} uncut 16' 0" boards · leave on trailer`];
  if (width) items.push(
    `${t.caps} tucked end-caps @ ${width}.0" · keep one as width jig`,
    `${t.corners2x2} corners @ 5.5" · ${balusters} treated 2×2×36" sticks (6 each) · ${t.cornerScrews} #9/#10 × 2" coated screws`,
    `${starters} North starters @ 8' 0" (96")`);
  items.push(`${mids} mid-tails @ 10' 0" (120") · ${tails} custom tails · label by ID and side`,
    `Inside splices @ 15-7/8" · ${t.splices16in} min / ${t.joints} installed / ${spliceCuts} with spares · 12 per board with 1/8" kerf`,
    `${t.jointScrews.toLocaleString('en-US')} #9/#10 × 1-5/8" coated star-drive screws · 3/8" shy of wiper face · never 2‑1/2"`);
  return items.map(item => `<label><input type="checkbox"> ${item}</label>`).join('');
}

function stockLine(t, b) {
  const stock = b.starters
    ? `Paired 96" cuts need ≥192-1/8" stock. With exact 16' stock use ${b.standardShop} shop boards.` : '';
  return `<p><strong>${b.shop} shop + ${t.uncut} uncut = ${b.nested} nested · ${t.budget} budgeted
    (${t.wallBoards} wall + ${t.spliceBoards} splice) · ${b.spare} spare.</strong> ${stock}</p>`;
}

function line(row, landscape) {
  return [row.id, row.name, dimension(row.length), row.plants, row.netBoardFt.toFixed(1),
    cuts(row.south), cuts(row.north), row.joints, row.cClampStakes, row.polyHalfInFt.toFixed(1),
    row.mulchCuYd.toFixed(landscape ? 1 : 2), `<input type="checkbox" aria-label="${row.id} done">`];
}

function table(rows, t) {
  const labels = ['Row ID', t.landscape ? 'Bed' : 'Variety', 'Length', t.landscape ? 'Plants' : 'Bushes', 'Board ft',
    t.landscape ? 'Lawn-side cuts' : 'South cuts', "North · 8' stagger", '16" splices', '1" stakes',
    t.landscape ? 'Poly ft' : '½" poly +6′', 'Mulch yd³', 'Done'];
  const values = ['Total', rows.length + (t.landscape ? ' beds' : ' rows'), dimension(t.length), t.plants,
    t.netBoardFt.toFixed(1), t.uncut + ' uncut', '', t.joints, t.cClampStakes, t.polyHalfInFt.toFixed(1),
    t.mulchCuYd.toFixed(t.landscape ? 1 : 2), ''];
  const cells = data => data.map((v, i) => `<td data-label="${labels[i].replaceAll('"', '&quot;')}">${v}</td>`).join('');
  return `<table><thead><tr>${labels.map(label => '<th>' + label + '</th>').join('')}</tr></thead>
    <tbody>${rows.map(r => '<tr>' + cells(line(r, t.landscape)) + '</tr>').join('')}</tbody>
    <tfoot><tr>${cells(values)}</tr></tfoot></table>`;
}

function steps(rows, t, width) {
  const offsets = [...new Set(rows.map(r => r.spacing).filter(Boolean))].map(ft => `${ft * 6}" on ${ft}' rows`).join(', ');
  const jigs = width
    ? `Two spacer sticks · ${width}.0" inside box and 84.0" (7' 0") grass lane (24" wipe + 36" mow + 24" wipe) · ${centerSpec(width)}.`
    : 'One lawn-side wiper board. Mark planting tiers 9", 24" and 39" from the back of each bed.';
  const caps = width ? 'Tuck caps with 2×2 corners and 2" screws.' : '';
  const water = width
    ? `Lay ½" poly down center before mulch. Plant #1 at half spacing (${offsets}) inside cap. Between plants fit tee + 4" rigid riser + 2.0 GPH PC micro-bubbler.`
    : `Allow one poly run per bed. Set Orbit risers @ 10' · ${rows.map(r => r.id + ' ' + r.orbit).join(' / ')}.`;
  return `<footer><div><b>Step A · Turn</b> Leave 14'–15' clear grass off fences, buildings and flowerbed inner board. Leave 18'–19' off East Roadside Fence / gravel drive.</div>
    <div><b>Step B · Space</b> ${jigs}</div>
    <div><b>Step C · Fasten</b> Bar-clamp 16" splice flush on mulch face. Drive eight 1-5/8" screws. ${caps} Drive 1" C-clamp stakes every 4', vertical pin on mulch side.</div>
    <div><b>Step D · Water</b> ${water} ${t.risers} risers · 4" settled ${t.mulch}, 1.5" top lip.${t.barkBudget === t.mulchCuYd ? '' : ` Budget ${t.barkBudget} yd³.`}</div></footer>`;
}

function sheet(id) {
  const rows = areaRows(id);
  const t = totals(rows);
  const batch = shopBatch(rows, t);
  const name = id === 'beds' ? 'Flowerbeds' : areaName(id);
  const range = t.landscape ? 'Lawn edge' : rows[0].id + ' – ' + rows.at(-1).id;
  return `<header><strong>${name} · ${range}</strong><span>Miter-Saw Cut &amp; Field Staking Sheet</span></header>
    <h3>01 &nbsp; Wood Shop · pre-cut checklist</h3>
    <div class="saw-batches">${checklist(t, batch)}</div>${stockLine(t, batch)}
    <h3>02 &nbsp; Field · check off each ${t.landscape ? 'bed' : 'row'} &nbsp; / &nbsp; Cuts in feet and decimal inches</h3>
    ${table(rows, t)}${steps(rows, t, batch.width)}`;
}

export function openCutSheet(id, signal) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cut-sheet';
  dialog.setAttribute('aria-label', 'Miter-Saw Cut & Field Staking Sheet');
  const options = blocks.map(key => `<option value="${key}">${areaName(key)}</option>`).join('');
  dialog.innerHTML = `<div class="saw-tools"><select aria-label="Print area">${options}
    <option value="beds">Flowerbeds</option></select><button type="button">Print</button>
    <button type="button" data-close>Close</button></div><div class="saw-page"></div>`;
  const select = dialog.querySelector('select');
  const page = dialog.querySelector('.saw-page');
  select.value = blocks.includes(id) ? id : 'beds';
  select.onchange = () => { page.innerHTML = sheet(select.value); };
  select.onchange();
  dialog.querySelector('button').onclick = () => window.print();
  const close = () => dialog.close();
  dialog.querySelector('[data-close]').onclick = close;
  signal.addEventListener('abort', close, { once: true });
  dialog.onclose = () => {
    signal.removeEventListener('abort', close);
    dialog.remove();
  };
  document.body.append(dialog);
  dialog.showModal();
}
