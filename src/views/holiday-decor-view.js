import { icon } from '../ui/icons.js';
import * as client from '../core/cfo-data-client.js';
import { shoppingList } from '../core/homestead-master-bom.js';
import { recordPurchase, selfFundingPlan, buyingLimit } from '../engine/self-funding-phase-engine.js';
import { activeSeasons, holidayDecor, holidayPlan, changeHoliday, stations, toteCodes, zones } from '../core/holiday-decor-catalog.js';

const services = { client, shoppingList, recordPurchase };
const seasons = [...new Set(holidayDecor.map(row => row.season))];
const icons = ['tree', 'sparkle', 'heart', 'leaf', 'gift', 'flag', 'flame', 'drop'];
const number = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const styles = `
.decor{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;color:#fff3f3;--rim:#ffffff1c;--muted:#cdbec5}
.decor :is(p,h2,h3,dl,dd){margin:0}.decor :is(article,details,div,label,select,input,button){min-width:0}
.decor :is(button,select,input){min-height:38px;padding:7px 9px;margin:0;font-size:13px}
.decor :is(select,input){width:100%;font-size:16px}
.decor :is(small,dt,label,p){font-size:12px;line-height:1.45;color:var(--muted)}
.decor .hd-kpis,.decor .hd-seasons,.decor .hd-actions,.decor .hd-filters,.decor .hd-list,.decor .hd-stations{display:grid;gap:7px}
.decor .hd-kpis{grid-template-columns:1.4fr repeat(3,1fr)}
.decor :is(.hd-kpis>div,article,.hd-power,.hd-storage){background:linear-gradient(140deg,#241a21,#151319);border:1px solid var(--rim);border-radius:14px;padding:13px}
.decor .hd-kpis>div:first-child{background:linear-gradient(130deg,#64192a,#311222);border-color:#932c42}
.decor dt{font-weight:600}.decor dd{font-size:clamp(16px,2vw,22px);font-weight:750;line-height:1.3;margin-top:4px;font-variant-numeric:tabular-nums}
.decor .hd-seasons{grid-template-columns:repeat(8,minmax(0,1fr));gap:5px}
.decor .hd-seasons button{display:grid;place-items:center;gap:4px;border-radius:18px;font-size:12px;background:#211b22;border:1px solid var(--rim);padding:8px 1px}
.decor .hd-seasons span{font-size:18px}.decor button[aria-pressed=true]{background:#891a32;border-color:#fa7085;color:#fff}
.decor .hd-filters{grid-template-columns:1.25fr 1fr}.decor label{display:grid;gap:4px;font-weight:600}
.decor .hd-heading,.decor .hd-title,.decor summary{padding:0;display:flex;gap:8px;justify-content:space-between;align-items:center}
.decor .hd-heading{flex-wrap:wrap;border-left:3px solid #ea546b;padding-left:10px}
.decor h2{font-size:18px}.decor h3{font-size:16px}.decor .hd-list{grid-template-columns:repeat(auto-fit,minmax(min(100%,415px),1fr));gap:10px}
.decor article{display:flex;flex-direction:column;gap:8px}.decor article p{flex:1}.decor article[data-up=true]{border-color:#448475}
.decor .hd-title b{font-size:13px;color:#ffdab2;white-space:nowrap}
.decor .hd-meta{font-size:11px;line-height:1.45;letter-spacing:.04em;color:#ffb4c1;font-weight:650}
.decor .hd-actions{grid-template-columns:repeat(3,1fr);margin-top:2px}.decor .hd-actions button{font-size:13px;padding:6px 2px}
.decor .hd-actions [aria-pressed=true]{background:#143731;border-color:#358270;color:#b0ffe2}
.decor summary{font-size:13px;cursor:pointer;min-height:30px;font-weight:650;color:#ffcad2}
.decor summary::after{content:'+';font-size:18px}.decor details[open]>summary::after{content:'−'}
.decor details[open]>:not(summary){margin-top:9px}.decor .hd-stations{grid-template-columns:repeat(5,minmax(0,1fr))}
.decor .hd-stations input{padding:5px 3px}.decor [data-warn=true]{color:#ffbd72}
.decor details.hd-power,.decor details.hd-storage{padding:5px 12px;margin:0;min-height:0}.decor .hd-storage div{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:6px}
.decor .hd-list details{padding:0;margin:0}
.decor .hd-prices{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.decor .hd-storage button{text-align:left;display:grid;gap:3px}.decor .hd-storage small{font-weight:400}
.decor [role=status]:empty{display:none}.decor [role=status]{color:#eac7a5;padding:0;margin:0;background:none}
@media(max-width:600px){
 @supports (anchor-name:--decor-title){
  body:has(.decor) main h1{anchor-name:--decor-title;padding-right:80px;font-size:clamp(15px,4.6vw,20px)}
  body:has(.decor) #farm-brain-launch{position:absolute;position-anchor:--decor-title;top:anchor(center);bottom:auto;translate:0 -50%;min-height:33px;padding:5px 8px;font-size:12px}
 }
}
@media(max-width:760px){.decor .hd-seasons{grid-template-columns:repeat(4,1fr)}.decor .hd-kpis{grid-template-columns:repeat(2,1fr)}
 .decor .hd-kpis>div{padding:8px 10px}.decor .hd-seasons button{font-size:11px}.decor{gap:9px}}
`;

function filter(label, key, options) {
  return `<label>${label}<select data-filter="${key}"><option value="">All ${label.toLowerCase()}s</option>
    ${options.map(name => '<option>' + name + '</option>').join('')}</select></label>`;
}

function layout() {
  const tiles = ['Active Season', 'On-Hand', 'Installed Now', '12V Solar Load'];
  const buttons = seasons.map((name, i) => `<button data-season="${i}"><span>${icon(icons[i])}</span>${name}</button>`);
  return `<style>${styles}</style>
    <dl class="hd-kpis">${tiles.map(label => '<div><dt>' + label + '</dt><dd></dd></div>').join('')}</dl>
    <nav class="hd-seasons" aria-label="Choose a holiday">${buttons.join('')}</nav>
    <div class="hd-filters">${filter('Zone', 'zone', [...zones, 'WOOD SHOP'])}${filter('Tote', 'tote', toteCodes)}</div>
    <details class="hd-power"><summary></summary><p>Enter each station’s rated 12V output in watts. Set the connected load under each item.
      Totals include all installed holidays. Unrated lighting is excluded until entered.</p><div class="hd-stations"></div></details>
    <details class="hd-storage"><summary>Wood Shop · 18 labeled totes</summary>
      <p>Choose a tote to see its checklist. Keep large pieces beside the matching 27 gal tote.</p><div></div></details>
    <p role="status" aria-live="polite"></p>
    <div class="hd-heading"><div><h2></h2><p></p></div><small data-count></small></div>
    <div class="hd-list"></div>`;
}

function rating(label, name, i) {
  return `<label>${label}<input type="number" data-field="${name}" data-index="${i}" inputmode="decimal"
    min="0" max="100000" step="0.01" placeholder="—" ></label>`;
}

function updateInput(input, value, disabled) {
  input.disabled = disabled;
  if (input !== document.activeElement) input.value = value ?? '';
}

function powerSummary(plan) {
  if (plan.over) return 'Over limit · check stations';
  if (plan.unknown) return plan.unknown + (plan.unknown === 1 ? ' line needs watts' : ' lines need watts');
  if (plan.missing) return 'Enter station limits';
  return plan.total ? 'Within entered limits' : 'No connected load';
}

function dashboard(view, plan, disabled) {
  const { root } = view;
  const values = [activeSeasons().join(' + ') || 'Off season', plan.bought + ' / ' + plan.rows.length,
    plan.installed + (plan.installed === 1 ? ' line' : ' lines'), number(plan.total) + ' W' + (plan.unknown ? ' + ?' : '')];
  root.querySelectorAll('dd').forEach((field, i) => { field.textContent = values[i]; });
  const power = root.querySelector('.hd-power');
  const summary = power.querySelector('summary');
  summary.textContent = '12V stations · ' + powerSummary(plan);
  summary.dataset.warn = Boolean(plan.over || plan.missing || plan.unknown);
  const grid = power.querySelector('div');
  if (!grid.children.length) {
    grid.innerHTML = stations.map((station, i) => `<div>${rating('S' + station + ' W', 'limit', i)}<small></small></div>`).join('');
  }
  plan.loads.forEach(({ limit, watts, over }, i) => {
    const cell = grid.children[i];
    updateInput(cell.querySelector('input'), limit, disabled);
    const label = cell.querySelector('small');
    label.dataset.warn = over;
    label.textContent = number(watts) + ' W used' + (over ? ' · Over limit' : '');
  });
  for (const button of root.querySelectorAll('[data-season]')) {
    button.setAttribute('aria-pressed', seasons[button.dataset.season] === view.season);
  }
}

function storage(root, rows, tote) {
  root.querySelector('.hd-storage div').innerHTML = toteCodes.map(code => {
    const items = rows.filter(r => r.toteCode === code);
    const packed = items.filter(r => r.packed).length;
    return `<button data-tote="${code}" aria-pressed="${code === tote}">${code}
      <small>${items[0].season} · ${packed}/${items.length} packed</small></button>`;
  }).join('');
}

function itemCard(row) {
  const states = [['bought', icon('check') + ' Bought'], ['putUp', icon('bolt') + ' Put Up'], ['packed', icon('box') + ' Packed']];
  const buttons = states.map(([key, label]) => `<button data-check="${key}">${label}</button>`);
  const ratings = stations.map((station, i) => rating('S' + station + ' W', 'watts', i));
  return `<article data-id="${row.id}">
    <div class="hd-meta">${row.installZones.join(' / ')} · ${row.toteCode}${row.woodShopBuild ? ' · WOOD SHOP BUILD' : ''}</div>
    <div class="hd-title"><h3>${row.name}</h3><b>${number(row.qtyNeeded)} ${row.unit}</b></div>
    <p>${row.specNote}</p><div class="hd-actions">${buttons.join('')}</div>
    <details><summary></summary>
      <p>Bought checks existing stock. Record funded quantities separately below.</p><p data-funding></p>
      <div class="hd-prices"><label>BOM qty bought<input data-field="qtyBought" type="number" inputmode="numeric" min="0" required></label>
      <label>USD / ${row.unit}<input data-field="estUnitCost" type="number" inputmode="decimal" min="0" max="9999999" step="0.01"></label></div>
      <p>12V load for the whole line, split by station. Enter 0 for independent lighting.</p>
      <div class="hd-stations">${ratings.join('')}</div></details></article>`;
}

function updateItem(card, row, funding, disabled) {
  const { limit, badge } = buyingLimit(row, funding);
  card.dataset.up = row.putUp;
  for (const button of card.querySelectorAll('[data-check]')) {
    const key = button.dataset.check;
    button.setAttribute('aria-pressed', row[key]);
    button.disabled = disabled || (key !== 'bought' && !row.bought);
  }
  const info = row.solarStationWatts === null ? 'Load needed' : number(row.solarStationWatts) + ' W';
  card.querySelector('summary').textContent = 'BOM & power · ' + info;
  card.querySelector('[data-funding]').textContent = badge;
  const quantity = card.querySelector('[data-field=qtyBought]');
  quantity.max = Math.max(limit, row.qtyBought);
  updateInput(quantity, row.qtyBought, disabled || Number(quantity.max) === 0);
  updateInput(card.querySelector('[data-field=estUnitCost]'), row.estUnitCost, disabled);
  card.querySelectorAll('[data-field=watts]').forEach((input, i) => updateInput(input, row.watts[i], disabled));
}

function calendarDay(value) {
  const [m, day] = value.split('-');
  return 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(m) - 1] + ' ' + Number(day);
}

function renderItems(view, plan, funding, disabled) {
  const { root, season, zone, tote } = view;
  const first = plan.rows.find(item => item.season === season);
  const rows = plan.rows.filter(item => item.season === season && (!zone || item.installZones.includes(zone))
    && (!tote || item.toteCode === tote));
  root.querySelector('h2').textContent = first.phaseStage;
  root.querySelector('.hd-heading p').textContent = 'Install ' + first.installWindow.map(calendarDay).join(' – ')
    + ' · Take down ' + calendarDay(first.takedownDate);
  root.querySelector('[data-count]').textContent = rows.filter(row => row.putUp).length + ' / ' + rows.length + ' up';
  const list = root.querySelector('.hd-list');
  const key = rows.map(row => row.id).join('|');
  if (list.dataset.key !== key) {
    list.innerHTML = rows.map(itemCard).join('') || '<p>No items here. Change the zone or choose a different tote.</p>';
    list.dataset.key = key;
  }
  rows.forEach((row, i) => updateItem(list.children[i], row, funding, disabled));
}

function message(view, text) {
  view.root.querySelector('[role=status]').textContent = text;
}

function refresh(view) {
  const { root, owner } = view;
  if (view.signal.aborted) return;
  const snapshot = client.getSnapshot();
  const disabled = !snapshot || owner.username !== owner.current.username || owner.preview !== owner.current.preview;
  try {
    const plan = holidayPlan(snapshot, shoppingList(snapshot).rows);
    const funding = selfFundingPlan(snapshot);
    dashboard(view, plan, disabled);
    storage(root, plan.rows, view.tote);
    renderItems(view, plan, funding, disabled);
    if (disabled) return message(view, 'Sign in or open a preview to record changes.');
    if (owner.preview) return message(view, 'Offline preview · Changes stay on this device.');
    if (owner.current.syncError) return message(view, 'Saved locally. Run Sync to retry Sheets.');
    message(view, owner.current.pending ? 'Saved locally · Sheets sync pending' : funding.warning || '');
  } catch (error) {
    message(view, error.message);
    for (const control of root.querySelectorAll('[data-field],[data-check]')) control.disabled = true;
  }
}

function commit(view, change) {
  try {
    changeHoliday(services, view.owner, change);
    refresh(view);
  } catch (error) {
    refresh(view);
    message(view, error.message);
  }
}

function chooseTote(view, tote) {
  const item = holidayDecor.find(row => row.toteCode === tote);
  if (item) {
    view.season = item.season;
    view.zone = '';
    view.root.querySelector('[data-filter=zone]').value = '';
  }
  view.tote = tote;
  view.root.querySelector('[data-filter=tote]').value = tote;
  view.root.querySelector('.hd-storage').open = false;
}

function click(view, button) {
  if (!button) return;
  const { season, check, tote } = button.dataset;
  if (check) {
    const id = button.closest('article').dataset.id;
    return commit(view, { id, field: check, value: button.getAttribute('aria-pressed') !== 'true' });
  }
  if (season !== undefined) {
    view.season = seasons[season];
    view.zone = '';
    view.root.querySelector('[data-filter=zone]').value = '';
    chooseTote(view, '');
  }
  if (tote) chooseTote(view, tote);
  refresh(view);
}

function change(view, target) {
  const { field, index, filter } = target.dataset;
  if (filter) {
    if (filter === 'tote') chooseTote(view, target.value);
    else view.zone = target.value;
    return refresh(view);
  }
  if (!field || !target.reportValidity()) return;
  const id = target.closest('article')?.dataset.id;
  const value = target.value === '' ? null : target.valueAsNumber;
  commit(view, { id, field, index: Number(index), value });
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'decor';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const owner = { current: ctx.state, username: ctx.state.username, preview: ctx.state.preview };
  const view = { root, owner, signal: ctx.signal, season: activeSeasons()[0] ?? seasons[0], zone: '', tote: '' };
  root.onclick = event => click(view, event.target.closest('button'));
  root.onchange = event => change(view, event.target);
  const dispose = client.subscribe(() => refresh(view));
  ctx.signal.addEventListener('abort', dispose, { once: true });
  refresh(view);
  return dispose;
}
