import { icon, iconLabel } from '../ui/icons.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  addPaidOrder, docks, lotOptions, customerCatalog, dimensions, dollars, fulfill, headers, openOrders, parcelDefaults,
  pirateShipCsv, products, required, saveListing, storeLive, toggleStore
} from '../engine/store-shipping-engine.js';
import { planPill } from '../engine/que-lifecycle-engine.js';
import { today } from '../engine/inventory-par-engine.js';

const css = `
.cfo-store p:empty{display:none}
.cfo-store p{white-space:pre-line}
.cfo-store .banner{border-top:4px solid var(--crimson-primary);margin-bottom:14px}
.cfo-store .banner small{color:#ff9caf;font-weight:800;letter-spacing:.15em}
.cfo-store :is(form,.flow){display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:12px}
.cfo-store :is(button,a,.check){width:100%}
.cfo-store .check{display:flex;align-items:center;gap:12px;background:var(--slate);border:1px solid var(--edge);border-radius:10px;padding:0 12px}
.cfo-store .check:has(:checked){border-color:var(--crimson-primary)}
.cfo-store .pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:10px}
.cfo-store .price{font-size:22px;color:#ff9292}
.cfo-store .group{margin:20px 0 10px;padding-left:10px;border-left:4px solid var(--crimson-primary)}
.cfo-store img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px}
.cfo-store .dock{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-height:84px;text-align:left;justify-items:start;padding:14px;border-radius:14px;background:var(--glass)}
.cfo-store .dock b{font-size:16px;overflow-wrap:anywhere}
.cfo-store .dock small{font-size:12px;color:#d6c9cc}
.cfo-store .dock span{font-size:12px;padding:4px 9px;border-radius:14px;background:#73162b;color:#fff}
.cfo-store [data-order]{overflow-wrap:anywhere}
.cfo-store :is(form,label,select,.flow){min-width:0}
.cfo-store .flow[hidden]{display:none}
`;

function catalogCard(item) {
  const card = document.createElement('article');
  card.className = 'cfo-card';
  card.innerHTML = `<h3></h3><strong class="price"></strong><p></p><a class="cfo-btn-primary"></a>`;
  card.querySelector('h3').textContent = item.name;
  card.querySelector('strong').textContent = dollars(item.price);
  card.querySelector('p').textContent = item.description;
  const checkout = card.querySelector('a');
  checkout.textContent = item.group === 'Reservations' ? 'Reserve with Stripe' : 'Buy with Stripe';
  checkout.href = item.link;
  if (item.photo) {
    const image = new Image();
    image.alt = item.name;
    image.loading = 'lazy';
    image.onerror = () => image.remove();
    image.src = item.photo;
    card.prepend(image);
  }
  if (item.kit) {
    const guide = document.createElement('a');
    guide.href = '#manual/' + item.id;
    iconLabel(guide, 'book', 'View Assembly Manual');
    card.append(guide);
  }
  return card;
}

function showCatalog(root, items) {
  const content = root.querySelector('[data-catalog]');
  const summary = document.createElement('dl');
  summary.className = 'cfo-kpi-strip';
  content.replaceChildren();
  if (!items.length) return;
  content.append(summary);
  for (const group of ['Wood shop kits', 'Farm goods', 'Reservations']) {
    const entries = items.filter(item => item.group === group);
    const tile = document.createElement('div');
    tile.innerHTML = '<dt></dt><dd></dd>';
    tile.querySelector('dt').textContent = group;
    tile.querySelector('dd').textContent = entries.length;
    summary.append(tile);
    if (!entries.length) continue;
    const heading = document.createElement('h2');
    heading.className = 'group';
    heading.textContent = group;
    const grid = document.createElement('div');
    grid.className = 'cfo-grid-2';
    grid.append(...entries.map(catalogCard));
    content.append(heading, grid);
  }
}

async function customerView(root) {
  root.innerHTML = `<style>${css}</style>
    <div class="banner cfo-panel cfo-card"><small>WESTVILLE · OKLAHOMA</small>
      <h1>Collyge Farm &amp; Wood Shop</h1>
      <p>Flat-pack kits, seasonal harvests and days on the farm.</p>
    </div>
    <div role="status">Checking availability…</div><section data-catalog aria-label="Public catalog"></section><button class="cfo-btn-primary" hidden>Try again</button>`;
  const retry = root.querySelector('button');
  retry.onclick = () => customerView(root);
  try {
    const items = await customerCatalog();
    showCatalog(root, items);
    notify(root, items.length ? '' : 'The shop is closed right now. Please check back for the next opening.');
  } catch {
    notify(root, 'The live catalog could not be loaded. Check your connection and try again.', true);
    retry.hidden = false;
  }
}

function listingForm() {
  return `<article class="cfo-card">
    <h2>Online listings</h2>
    <button data-live class="cfo-btn-primary"></button>
    <form data-listing>
      <label class="cfo-field">Product<select name="sku"></select></label>
      <label class="cfo-field">Price · USD<input name="price" type="number" min="0" step="0.01" inputmode="decimal"></label>
      <label class="cfo-field">Public description<textarea name="description" rows="3" maxlength="600"></textarea></label>
      <label class="cfo-field">Stripe Payment Link<input type="url" name="link" placeholder="https://buy.stripe.com/…"></label>
      <label class="check"><input type="checkbox" name="published">Published</label>
      <p>Match the price, shipping or pickup details and reservation dates to the Payment Link in Stripe.</p>
      <button class="cfo-btn-primary">Save listing</button>
    </form>
    <a class="cfo-btn-secondary" href="#shop" target="_blank" rel="noopener">Open public shop ${icon('external')}</a>
  </article>`;
}

function labelInput(key) {
  const numeric = dimensions.includes(key);
  const type = numeric ? 'number' : key === 'Email' ? 'email' : 'text';
  const options = numeric ? 'step="any" min="0.01" inputmode="decimal"' : '';
  return `<label class="cfo-field">${key}<input name="${key}" type="${type}" ${options} ${required.includes(key) ? 'required' : ''}></label>`;
}

function orderForm() {
  return `<article class="cfo-card"><details>
    <summary>Record a paid order</summary>
    <form data-new autocomplete="off">
      <p>Confirm payment in Stripe first. Enter one SKU per shipment or pickup.</p>
      <label class="cfo-field">Order ID<input required name="id" placeholder="Unique Stripe reference"></label>
      <label class="cfo-field">Product<select name="sku"></select></label>
      <div class="pair">
        <label class="cfo-field">Quantity<input type="number" min="1" step="1" required name="quantity" value="1"></label>
        <label class="cfo-field">Total · USD<input type="number" min="0.01" step="0.01" required name="total"></label>
      </div>
      ${labelInput('Name')}
      <div class="pair">${labelInput('Email')}${labelInput('Phone')}</div>
      <label class="cfo-field">Fulfillment<select name="mode"><option value="ship">Ship</option><option value="pickup">Pickup or visit</option></select></label>
      <label class="cfo-field">Pickup / ship date<input type="date" name="dropDate" value="${today()}" required></label>
      <label class="cfo-field" data-lot>Block &amp; lot<select name="lot" required></select></label>
      <label class="cfo-field" data-slot>Pickup / reservation details<input name="slot"></label>
      <div class="flow" data-shipping>
        ${headers.slice(1, 4).map(labelInput).join('')}
        <div class="pair">${headers.slice(4, 8).map(labelInput).join('')}</div>
        <p>Check the packed weight in ounces and dimensions in inches, especially for multiple kits.</p>
        <div class="pair">${dimensions.map(labelInput).join('')}</div>
      </div>
      <label class="check"><input type="checkbox" name="confirmed" required>Payment confirmed</label>
      <button class="cfo-btn-primary">Record paid order</button>
    </form>
  </details></article>`;
}

function adminLayout() {
  return `<style>${css}</style>
    <div class="flow">
      <dl class="cfo-kpi-strip">
        <div class="cfo-kpi-tile"><dt>Storefront Status</dt><dd><span class="cfo-pill" data-setting></span></dd></div>
        <div class="cfo-kpi-tile"><dt>Published Kits</dt><dd data-published></dd></div>
        <div class="cfo-kpi-tile"><dt>Orders to Pack</dt><dd data-ship></dd></div>
        <div class="cfo-kpi-tile"><dt>Pickups</dt><dd data-pickups></dd></div>
      </dl>
      <div role="status"></div>
      <div class="pair"><a class="cfo-btn-secondary" href="#smart-field">Smart Field &amp; GDD Guard →</a>
        <button data-history>Tracking &amp; pickups</button></div>
      <div class="flow" data-docks></div>
      <button data-export>${icon('download')} Export Open Orders CSV for Pirate Ship</button>
      <div class="cfo-grid-2">${orderForm()}${listingForm()}</div>
    </div>`;
}

function notify(root, text, error = false) {
  const status = root.querySelector('[role=status]');
  status.dataset.error = String(error);
  status.textContent = text;
}

function fillListing(form) {
  const item = products(getSnapshot()).find(product => product.id === form.elements.sku.value);
  for (const field of ['price', 'link', 'description']) form.elements[field].value = item[field];
  form.elements.published.checked = item.published;
}

function configureDelivery(form) {
  const pickup = form.elements.mode.value === 'pickup';
  form.querySelector('[data-shipping]').hidden = pickup;
  form.querySelector('[data-slot]').hidden = !pickup;
  for (const input of form.querySelectorAll('[data-shipping] input')) input.disabled = pickup;
}

function setDefaults(form) {
  const sku = form.elements.sku.value;
  const parcel = parcelDefaults(getSnapshot(), sku);
  dimensions.forEach((field, index) => { form.elements[field].value = parcel[index] ?? ''; });
  form.elements.mode.value = parcel.length ? 'ship' : 'pickup';
  form.elements.mode.options[0].disabled = !parcel.length;
  const lots = lotOptions(getSnapshot(), sku);
  form.elements.lot.replaceChildren(new Option('Choose source…', ''), ...lots.map(item => new Option(item.label, item.value)));
  form.elements.lot.disabled = form.querySelector('[data-lot]').hidden = !lots.length;
  configureDelivery(form);
}

function orderCard({ row, info }, dock, history) {
  const card = document.createElement('article');
  card.className = 'cfo-card';
  card.dataset.order = row.id;
  const address = info.address ?? {};
  const destination = dock === 2 ? headers.slice(2, 8).map(key => address[key]).filter(Boolean).join(', ') : info.slot;
  const box = dock === 2 ? dimensions.map(key => key + ' ' + (address[key] ?? '—')).join(' · ') : '';
  const lot = [info.blockCode, info.itemCode, info.lotCode].filter(Boolean).join(' · ');
  const stamp = [row.status, info.tracking, info.completed].filter(Boolean).join(' · ');
  card.innerHTML = '<span class="cfo-pill"></span><h3></h3><b></b><p></p>';
  card.querySelector('span').textContent = stamp;
  card.querySelector('h3').textContent = row.customer + ' · ' + row.id;
  card.querySelector('b').textContent = `${row.quantity} × ${row.sku_id} · ${dollars(row.total)}`;
  card.querySelector('p').textContent = [lot, box, destination, address.Email, address.Phone].filter(Boolean).join('\n');
  if (history) return card;
  const form = document.createElement('form');
  if (dock === 2) form.innerHTML = `<label class="cfo-field">Carrier tracking number<input name="tracking" required></label>
    <label class="check"><input type="checkbox" name="boxed">Cartons already deducted at build</label>`;
  const lots = lotOptions(getSnapshot(), row.sku_id);
  if (!lot && lots.length) {
    const select = document.createElement('select');
    select.name = 'lot';
    select.required = true;
    select.append(new Option('Choose source…', ''), ...lots.map(item => new Option(item.label, item.value)));
    form.append(select);
  }
  if (lots.length) form.append('Packing deducts each unit from planted and ready stock. LOC MATCH % stays unchanged.');
  const pack = document.createElement('button');
  pack.className = 'cfo-btn-primary';
  iconLabel(pack, 'check', 'Pack & Deduct 1-for-1');
  form.append(pack);
  card.append(form);
  return card;
}

function stats(n, noun, units) {
  return n + ' ' + noun + (n === 1 ? '' : noun === 'batch' ? 'es' : 's') + ' · ' + units + (units === 1 ? ' unit' : ' units');
}
function tile(target, name, label, data, revenue, color) {
  const button = document.createElement('button');
  button.className = 'dock';
  button.dataset.level = target;
  button.innerHTML = '<span></span><b></b><small></small>';
  const badge = button.querySelector('span');
  badge.textContent = label;
  if (color) badge.style.background = color;
  button.querySelector('b').textContent = name + ' →';
  button.querySelector('small').textContent = data + ' · ' + dollars(revenue);
  return button;
}

function renderDocks(root, snapshot) {
  const history = root.dataset.history === 'yes';
  const channels = docks(snapshot, history);
  const dock = channels.find(item => String(item.id) === root.dataset.dock);
  const host = root.querySelector('[data-docks]');
  root.querySelector('[data-history]').textContent = history ? 'Back to open orders' : 'Tracking & pickups';
  const previous = new Map(Array.from(host.querySelectorAll('[data-order]'), el => [el.dataset.order, el]));
  host.replaceChildren();
  if (!dock) {
    for (const channel of channels) {
      const summary = stats(channel.batches.length, 'batch', channel.units);
      host.append(tile(channel.id, channel.title, 'DOCK ' + channel.id, summary, channel.revenue));
    }
    return;
  }
  const batch = dock.batches.find(entry => entry.date === root.dataset.batch);
  const back = document.createElement('button');
  back.dataset.level = batch ? dock.id : '';
  back.textContent = '← ' + dock.title + (batch ? ' · ' + batch.date : ' · All docks');
  host.append(back);
  if (batch) {
    for (const order of batch.orders) {
      const old = previous.get(order.row.id);
      const card = orderCard(order, dock.id, history);
      host.append(old?.isEqualNode(card) ? old : card);
    }
    return;
  }
  if (!dock.batches.length) host.append('No orders for this channel.');
  for (const entry of dock.batches) {
    const { date, orders, units } = entry;
    const pill = date === 'Undated' ? { label: date } : planPill(date);
    host.append(tile(date, date, pill.label, stats(orders.length, 'order', units), entry.revenue, pill.color));
    if (dock.id !== 2 || history) continue;
    const csv = document.createElement('button');
    csv.dataset.export = date;
    iconLabel(csv, 'download', 'Export Batch CSV for Pirate Ship');
    host.append(csv);
  }
}

function refresh(root) {
  const snapshot = getSnapshot();
  if (!snapshot) return;
  const live = storeLive(snapshot);
  const button = root.querySelector('[data-live]');
  button.textContent = 'Storefront Live: ' + (live ? 'ON' : 'OFF');
  button.setAttribute('aria-pressed', String(live));
  const orders = openOrders(snapshot);
  renderDocks(root, snapshot);
  const count = orders.filter(order => order.dock === 2).length;
  const status = root.querySelector('[data-setting]');
  status.textContent = live ? 'On' : 'Off';
  status.classList.toggle('safe', live);
  root.querySelector('[data-published]').textContent = products(snapshot).filter(item => item.published && item.kit).length;
  root.querySelector('[data-ship]').textContent = count;
  root.querySelector('[data-pickups]').textContent = orders.length - count;
  root.querySelector('button[data-export=""]').disabled = !count;
}

function download(date) {
  const csv = pirateShipCsv(getSnapshot(), date);
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  anchor.download = 'Pirate-Ship-' + (date || today()) + '.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function submit(form) {
  const data = Object.fromEntries(new FormData(form));
  if (form.matches('[data-listing]')) return saveListing(data);
  if (form.matches('[data-new]')) {
    addPaidOrder(data);
    form.reset();
    return setDefaults(form);
  }
  fulfill(form.closest('[data-order]').dataset.order, data.tracking ?? '', Boolean(data.boxed), data.lot);
}

function navigate(root, button) {
  if (button.hasAttribute('data-history')) root.dataset.history = root.dataset.history === 'yes' ? 'no' : 'yes';
  const level = button.dataset.level ?? '';
  if (level.length < 2) root.dataset.dock = level;
  root.dataset.batch = level.length > 1 ? level : '';
  renderDocks(root, getSnapshot());
}

function bindAdmin(root) {
  const listing = root.querySelector('[data-listing]');
  const order = root.querySelector('[data-new]');
  for (const item of products(getSnapshot())) {
    for (const form of [listing, order]) form.elements.sku.add(new Option(item.name, item.id));
  }
  listing.elements.sku.onchange = () => fillListing(listing);
  order.elements.sku.onchange = () => setDefaults(order);
  order.elements.mode.onchange = () => configureDelivery(order);
  fillListing(listing);
  setDefaults(order);
  root.onsubmit = event => {
    event.preventDefault();
    try {
      submit(event.target);
      notify(root, 'Recorded on this device.');
    } catch (error) {
      notify(root, error.message, true);
    }
  };
  root.onclick = event => {
    try {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.matches('[data-export]')) download(button.dataset.export);
      if (button.matches('[data-history],[data-level]')) navigate(root, button);
      if (button.matches('[data-live]')) {
        const live = toggleStore();
        notify(root, `Store set ${live ? 'ON' : 'OFF'} locally. Verify the public shop after sync.`);
      }
    } catch (error) {
      notify(root, error.message, true);
    }
  };
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page cfo-store';
  container.replaceChildren(root);
  if (location.hash === '#shop' || ctx?.public || ctx?.route?.public) {
    root.classList.add('cfo-dashboard');
    return customerView(root);
  }
  if (!getSnapshot()) return root.append('Open a family session for shipping.');
  root.innerHTML = adminLayout();
  bindAdmin(root);
  refresh(root);
  const unsubscribe = subscribe(() => getSnapshot() ? refresh(root) : dispose());
  function dispose() {
    unsubscribe();
    root.remove();
  }
  ctx?.signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}
