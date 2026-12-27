// Version 5-L in byte mode. One 108-byte data block plus 26 Reed–Solomon bytes.
const side = 37;
const base = 'https://collygedylan.github.io/collyge-family-operations/#drive-mode?tag=';
const columns = 'TagID,BlockCode,Cultivar,CropGroup,PlantedDate,PlantedHeightIn,ContainerSize,EstHarvestYear,QrUrl';

function multiply(a, b) {
  let result = 0;
  while (b) {
    if (b & 1) result ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
    b >>= 1;
  }
  return result;
}

function polynomial() {
  let coefficients = [1];
  let root = 1;
  for (let i = 0; i < 26; i++) {
    const next = [...coefficients, 0];
    coefficients.forEach((value, j) => { next[j + 1] ^= multiply(value, root); });
    coefficients = next;
    root = multiply(root, 2);
  }
  return coefficients.slice(1);
}

const generator = polynomial();

function codewords(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 106) throw Error('Tag link exceeds the 106-byte QR limit.');
  const data = [0x40 | (bytes.length >> 4)];
  let carry = bytes.length << 4;
  for (const byte of bytes) {
    data.push((carry & 255) | (byte >> 4));
    carry = byte << 4;
  }
  data.push(carry & 255);
  for (let i = 0; data.length < 108; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parity = Array(26).fill(0);
  for (const value of data) {
    const factor = value ^ parity.shift();
    parity.push(0);
    generator.forEach((n, i) => { parity[i] ^= multiply(n, factor); });
  }
  return data.concat(parity);
}

function square(grid, x, y, radius) {
  for (let j = -radius; j <= radius; j++) {
    for (let i = -radius; i <= radius; i++) {
      const distance = Math.max(Math.abs(i), Math.abs(j));
      const black = radius === 4 ? distance !== 2 && distance !== 4 : distance !== 1;
      if (grid[y + j] && x + i >= 0 && x + i < side) grid[y + j][x + i] = black;
    }
  }
}

function frame() {
  const grid = Array.from({ length: side }, () => Array(side).fill(null));
  for (let i = 0; i < side; i++) grid[i][6] = grid[6][i] = i % 2 === 0;
  square(grid, 3, 3, 4);
  square(grid, 33, 3, 4);
  square(grid, 3, 33, 4);
  square(grid, 30, 30, 2);
  // Format bits for error correction L and mask 0, low bit first.
  for (let i = 0; i < 15; i++) {
    const bit = Boolean(0x77c4 & (1 << i));
    if (i < 8) grid[i < 6 ? i : i + 1][8] = grid[8][36 - i] = bit;
    else grid[8][i === 8 ? 7 : 14 - i] = grid[22 + i][8] = bit;
  }
  grid[29][8] = true;
  return grid;
}

function fillColumn(grid, data, right, up, index) {
  for (let j = 0; j < side; j++) {
    const y = up ? side - j - 1 : j;
    for (const x of [right, right - 1]) {
      if (grid[y][x] !== null) continue;
      const bit = (data[index >> 3] >> (7 - index % 8)) & 1;
      grid[y][x] = bit === (x + y) % 2;
      index++;
    }
  }
  return index;
}

function rowPath(row, y) {
  let path = '';
  for (let x = 0; x < side; x++) {
    if (!row[x]) continue;
    const start = x;
    while (row[x + 1]) x++;
    const length = x - start + 1;
    path += `M${start + 4} ${y + 4}h${length}v1h-${length}z`;
  }
  return path;
}

export function buildQrSvg(text, sizePx = 180) {
  const grid = frame();
  const data = codewords(text);
  let index = 0;
  let up = true;
  for (let right = side - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    index = fillColumn(grid, data, right, up, index);
    up = !up;
  }
  const size = Math.max(1, Math.round(Number(sizePx) || 180));
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Plant QR" viewBox="0 0 45 45"
    width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="45" height="45" fill="white" stroke="none"/>
    <path style="fill:black;stroke:none" d="${grid.map(rowPath).join('')}"/></svg>`;
}

const link = tag => base + encodeURIComponent(tag.tagId);
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function csvCell(value) {
  const cell = String(value ?? '');
  const safe = /^\s*[=+@-]/.test(cell) ? "'" + cell : cell;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function tagCsv(tags) {
  const rows = tags.map(t => [t.tagId, t.blockCode, t.cultivar, t.cropGroup, t.plantedDate, t.plantedHeightIn,
    t.containerSize, t.estHarvestYear, link(t)].map(csvCell).join(','));
  return [columns, ...rows].join('\r\n') + '\r\n';
}

export function exportTagPrinterCsv(tags) {
  const url = URL.createObjectURL(new Blob([tagCsv(tags)], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'collyge-plant-tags-' + new Date().toLocaleDateString('sv-SE') + '.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stripCss = `
.wrap-tag{box-sizing:border-box;display:flex;align-items:center;gap:.1em;padding:0 2.5em 0 .12em;font:1in Arial,sans-serif;
  height:1em;width:10em;color:black;background:white;overflow:hidden;break-inside:avoid;text-align:left}
.wrap-tag svg{flex:none;width:.75em;height:.75em;max-width:none}
.wrap-tag .imprint{min-width:0;line-height:1.12}
.wrap-tag .imprint>*{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wrap-tag strong{font:bold .21em/1.1 monospace}
.wrap-tag b{font-size:.18em}
.wrap-tag span{font-size:.14em}
`;

function strip(tag) {
  return `<div class="wrap-tag">${buildQrSvg(link(tag), 72)}
    <div class="imprint"><strong>${escape(tag.tagId)}</strong><b>${escape(tag.cultivar)}</b>
    <span>${escape(tag.blockCode)} · Planted ${escape(tag.plantedDate)} · ${escape(tag.plantedHeightIn)}″ · ${escape(tag.containerSize)}</span>
    <span>Est. harvest ${escape(tag.estHarvestYear)}</span></div></div>`;
}

export function printHtml(tags, laser = false) {
  if (!tags.length) throw Error('Select at least one plant tag.');
  const sheets = [];
  const step = laser ? 8 : 1;
  for (let i = 0; i < tags.length; i += step) {
    const labels = tags.slice(i, i + step).map(strip).join('');
    sheets.push('<section><div class="strips">' + labels + '</div></section>');
  }
  const page = laser ? 'size: 8.5in 11in; margin: 0.25in;' : 'size: 10in 1in; margin: 0;';
  const rotate = laser ? `
    .strips{width:10.5in;height:8in;transform-origin:top left;transform:translateX(8in) rotate(90deg)}
    .wrap-tag{width:10.5in;border-bottom:.4pt dashed #aaa}
    .wrap-tag:first-child{border-top:.4pt dashed #aaa}` : '';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Collyge plant tags</title>
    <style>@page { ${page} } html,body{margin:0;padding:0;background:white}
    section{width:${laser ? '8in' : '10in'};height:${laser ? '10.5in' : '1in'};overflow:hidden;break-after:page}
    section:last-child{break-after:auto}${stripCss}${rotate}</style><body>${sheets.join('')}</body></html>`;
}

function printWindow(html) {
  const popup = window.open('', '_blank');
  if (!popup) throw Error('Allow pop-ups for this site to print tags.');
  popup.opener = null;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  popup.print();
}

export function openThermalWrapPrintView(tags) {
  printWindow(printHtml(tags));
}

export function openLaserPolySheetPrintView(tags) {
  printWindow(printHtml(tags, true));
}

const sample = { tagId: '28.OR-APL-AB-001', cultivar: 'Arkansas Black Apple', blockCode: '28.OR-APL',
  plantedDate: '2028-03-01', plantedHeightIn: 24, containerSize: '#3 Gal', estHarvestYear: 2030 };

function studioPanel() {
  return `<style>${stripCss}
    #tag-print-studio .proof{container-type:inline-size;border:1px solid #65525a;overflow:hidden;border-radius:5px}
    #tag-print-studio .wrap-tag{font-size:10cqw}
    #tag-print-studio .enlargement{display:flex;gap:14px;align-items:center}
    #tag-print-studio .enlargement svg{flex:none;width:112px;height:112px;border-radius:6px}
    #tag-print-studio .enlargement b{font:700 14px monospace;overflow-wrap:anywhere}
    #tag-print-studio [data-pick]{max-height:180px;overflow:auto}
    #tag-print-studio [data-pick] label{display:flex;align-items:center;gap:10px;min-height:42px}
    #tag-print-studio [data-pick] input{width:20px;height:20px;min-height:0;accent-color:#d82441}
    #tag-print-studio [role=alert]{color:#ffb3be;overflow-wrap:anywhere}
    #tag-print-studio [role=alert]:empty{display:none}
  </style><article class="cfo-card stack">
    <h2>At-home tag print studio</h2>
    <div class="pairs"><label>Phase<select data-stage></select></label><label>Block<select data-block></select></label></div>
    <label>Cultivar<select data-cultivar></select></label>
    <div class="pairs"><button data-recent-tags>Newest stamps</button><button data-all>All matching</button></div>
    <details><summary data-count></summary><button data-none>Clear selection</button><div data-pick></div></details>
    <div class="stack" data-proof></div><div role="alert"></div>
    <p>Print at 100% with headers and footers off. Leave the last 2½″ clear for the loop. Test one tag and scan it first.</p>
    <button class="primary" data-output="thermal">🖨️ Print 1×10 Thermal Tags</button>
    <small>10″ × 1″ page · thermal transfer poly roll with full resin ribbon</small>
    <button data-output="laser">📄 Print 8.5×11 Laser Poly Sheet</button>
    <small>Letter portrait · eight 1″ × 10½″ strips · use the bypass tray with compatible 8-mil laser polyester</small>
    <button data-output="csv">📥 Export BarTender / Zebra CSV</button>
    <small>Use QrUrl as the QR data field in label software that supports CSV import.</small>
  </article>`;
}

function setOptions(select, entries, all) {
  const previous = select.value;
  const options = [...new Map(entries)].map(([key, label]) => new Option(label, key));
  select.replaceChildren(new Option(all, ''), ...options);
  select.value = options.some(o => o.value === previous) ? previous : '';
}

function filtered(view) {
  const { tags, phase, block, cultivar, phases } = view;
  setOptions(phase, tags.map(t => [t.phaseStage, phases[t.phaseStage]]), 'All phases');
  const staged = tags.filter(t => !phase.value || t.phaseStage === Number(phase.value));
  setOptions(block, staged.map(t => [t.blockCode, t.blockCode]), 'All blocks');
  const zones = staged.filter(t => !block.value || t.blockCode === block.value);
  setOptions(cultivar, zones.map(t => [t.itemCode, t.cultivar]), 'All cultivars');
  return zones.filter(t => !cultivar.value || t.itemCode === cultivar.value);
}

function proof(view) {
  const tag = view.selection[0] ?? sample;
  const active = Boolean(view.selection.length);
  view.find('[data-count]').textContent = view.selection.length + ' of ' + view.matches.length + ' selected · Choose individual tags';
  view.error.textContent = '';
  for (const button of view.host.querySelectorAll('[data-output]')) button.disabled = !active;
  const preview = view.find('[data-proof]');
  const label = active ? 'First selected tag' : 'Example only · Select tags or stamp plants in Drive Mode';
  preview.innerHTML = `<div class="enlargement">${buildQrSvg(link(tag))}
    <div class="stack"><small>${label}</small><b>${escape(tag.tagId)}</b><p>${escape(tag.cultivar)}</p></div></div>
    <div class="proof">${strip(tag)}</div><small>1″ × 10″ wrap · scaled preview</small>`;
}

function checkbox(tag, selected) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = tag.tagId;
  input.checked = selected.has(tag.tagId);
  label.append(input, tag.tagId + ' · ' + tag.cultivar);
  return label;
}

function choose(view, selection) {
  view.selection = selection;
  const selected = new Set(selection.map(tag => tag.tagId));
  view.picker.replaceChildren(...view.matches.map(tag => checkbox(tag, selected)));
  proof(view);
}

function newest(tags) {
  const date = t => String(t.stampedAt || t.createdAt || t.plantedDate).slice(0, 10);
  const last = tags.map(date).sort().at(-1);
  return tags.filter(t => date(t) === last);
}

function printSelection(view, action) {
  const actions = { thermal: openThermalWrapPrintView, laser: openLaserPolySheetPrintView, csv: exportTagPrinterCsv };
  view.error.textContent = '';
  try {
    if (view.selection.length) actions[action](view.selection);
  } catch (error) {
    view.error.textContent = error.message;
  }
}

export function mountTagStudio(host, tags, phases) {
  const find = selector => host.querySelector(selector);
  const filters = [...host.querySelectorAll('select')].map(el => el.value);
  const previous = new Set([...host.querySelectorAll(':checked')].filter(el => el.type === 'checkbox').map(el => el.value));
  host.innerHTML = studioPanel();
  const view = { host, tags, find, phases, error: find('[role=alert]'), picker: find('[data-pick]'),
    phase: find('[data-stage]'), block: find('[data-block]'), cultivar: find('[data-cultivar]') };
  for (const [i, select] of [...host.querySelectorAll('select')].entries()) {
    if (filters[i]) select.add(new Option(filters[i], filters[i]));
    select.onchange = () => {
      view.matches = filtered(view);
      choose(view, view.matches);
    };
  }
  view.matches = filtered(view);
  choose(view, filters.length ? view.matches.filter(t => previous.has(t.tagId)) : newest(view.matches));
  find('[data-none]').onclick = () => choose(view, []);
  find('[data-all]').onclick = () => choose(view, view.matches);
  find('[data-recent-tags]').onclick = () => choose(view, newest(view.matches));
  view.picker.onchange = () => {
    const ids = new Set([...view.picker.querySelectorAll(':checked')].map(input => input.value));
    view.selection = view.matches.filter(tag => ids.has(tag.tagId));
    proof(view);
  };
  for (const button of host.querySelectorAll('[data-output]')) button.onclick = () => printSelection(view, button.dataset.output);
}
