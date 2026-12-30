import { areaName, areaRows, bedBuild, beds, blocks, fieldBuild, totals } from '../engine/drive-build.js';
import { openCutSheet } from './drive-cut-sheet.js';

function pill(part, rows) {
  const { zone, fullGoal } = part;
  if (zone === 'PAD') return `Citrus Pad · ${fullGoal} pots`;
  if (part.tier) return `${areaName(zone)} (${rows[0].length}'): ${fullGoal}`;
  const t = totals(rows);
  return `${areaName(zone)}: ${fullGoal} bushes · ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}
    (${t.length.toFixed(1)}') · ${t.netBoardFt.toFixed(1)}' board (${t.wallBoards} bds)`;
}

function rowCells(r, label, boards) {
  const capacity = r.bushes > r.plants ? ` (${r.bushes} fit)` : '';
  return `<tr><th scope="row">${label}<br>${r.length.toFixed(1)}'</th>
    <td>${r.plants}${capacity}<br>${r.polyHalfInFt.toFixed(1)}'</td>
    <td>${r.netBoardFt.toFixed(1)}'<br>${r.netBoards16 ?? (r.netBoardFt / 16).toFixed(2)} → ${boards}</td>
    <td>${r.splices16in} / ${r.spliceScrews}<br>${r.joints} / ${r.jointScrews}</td>
    <td>${r.corners2x2} / ${r.cornerScrews}<br>${r.cClampStakes}</td>
    <td>${r.mulchCuYd.toFixed(2)}</td></tr>`;
}

function blockTable({ zone, rows }) {
  const t = totals(rows);
  return `<table><caption>${areaName(zone)} · ${t.mulch}</caption>
    <thead><tr><th>Row<br>Run</th><th>Plants¹<br>½" poly</th><th>Board ft<br>16' → +5%</th>
    <th>Join / screw<br>Min · cut²</th><th>2×2 / 2"<br>1" stakes</th><th>Mulch<br>yd³</th></tr></thead>
    <tbody>${rows.map(r => rowCells(r, r.id, r.orderBoards16)).join('')}</tbody>
    <tfoot>${rowCells(t, zone + ' total', t.wallBoards)}</tfoot></table>`;
}

function bedTable(groups) {
  const rows = groups.map(({ rows: [r] }) => `<tr><th>${r.name}<br>${r.length}'</th>
    <td>${r.orderBoards16}</td><td>${r.splices16in}</td><td>${r.cClampStakes}</td>
    <td>${r.orbit}</td><td>${r.mulchCuYd.toFixed(1)}</td></tr>`);
  return `<table><caption>Whole beds · one lawn-side board</caption><thead><tr><th>Bed</th><th>16' bds</th>
    <th>Splices</th><th>Stakes</th><th>Orbit</th><th>yd³</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function partsTable(groups, selected) {
  if (groups[0].zone === 'PAD') return 'Container planting · no field lumber required.';
  if (beds.includes(groups[0].zone)) return bedTable(groups);
  const visible = selected ? groups.filter(g => g.zone === selected) : groups;
  return visible.map(blockTable).join('') + `<p>¹ One 4" riser + 2.0 GPH PC micro-bubbler per scheduled plant.
    ² Top line = minimum 16" splices / 1-5/8" screws. Bottom = staggered cuts / screws.
    Board orders round up once per subtotal.</p>`;
}

export function addBuildParts(card, filters) {
  const { row } = card;
  const selected = filters.zone || (filters.quick === 'week' ? 'B1' : '');
  const groups = row.allocations.map(part => {
    const rows = part.tier ? [bedBuild(part.zone, [part])] : part.rows?.map(r => fieldBuild(part.zone, r, row.name)) ?? [];
    return { zone: part.zone, rows, text: pill(part, rows) };
  });
  const pills = document.createElement('div');
  pills.className = 'build-pills';
  pills.innerHTML = groups.map(g => `<span data-active="${selected === g.zone}">${g.text}</span>`).join('');
  card.querySelector('.op-head').after(pills);
  const drawer = document.createElement('details');
  drawer.className = 'build-parts';
  drawer.open = Boolean(selected);
  const count = groups.filter(g => !selected || selected === g.zone).flatMap(g => g.rows).length;
  const label = row.category === 'LANDSCAPE' ? 'Flowerbed Parts (3 beds)' : `Row &amp; Lumber Parts (${count} ${count === 1 ? 'row' : 'rows'})`;
  drawer.innerHTML = `<summary>${label}</summary>${partsTable(groups, selected)}`;
  const strip = card.querySelector('.stake-strip');
  if (strip) strip.before(drawer);
  else card.append(drawer);
}

function bannerItems(t) {
  const mulch = t.barkBudget === t.mulchCuYd ? '' : ` · ${t.barkBudget} budget`;
  return [
    ['Plants', t.plants], [t.landscape ? 'Edge ft' : 'Row ft', t.length.toFixed(1)], ['Net board ft', t.netBoardFt.toFixed(1)],
    ["16' boards", `${t.budget} · ${t.wallBoards} wall + ${t.spliceBoards} splice`],
    ['16" splices · 1-5/8" screws', `${t.joints} · ${t.jointScrews} (${t.splices16in} min joins)`],
    ['2×2 corners · 2" screws', `${t.corners2x2} · ${t.cornerScrews}`], ['1" stakes', t.cClampStakes],
    [t.landscape ? 'Poly · one run' : '½" poly', t.polyHalfInFt.toFixed(1) + "'"],
    [t.landscape ? 'Orbit risers' : '4" risers', t.risers],
    [t.mulch + ' yd³', t.mulchCuYd.toFixed(t.landscape ? 1 : 2) + mulch]
  ];
}

export function updateBuildBanner(view) {
  const host = view.root.querySelector('[data-build]');
  const id = view.filters.zone || (view.filters.quick === 'week' ? 'B1' : '');
  if (!blocks.includes(id) && !beds.includes(id)) return host.replaceChildren();
  const t = totals(areaRows(id));
  const fields = bannerItems(t).map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('');
  host.innerHTML = `<section class="build-banner"><div><strong>${areaName(id)} · Build BOM</strong>
    <button type="button">Print Cut &amp; Staking Sheet</button></div><dl>${fields}</dl></section>`;
  host.querySelector('button').onclick = () => openCutSheet(id, view.ctx.signal);
}
