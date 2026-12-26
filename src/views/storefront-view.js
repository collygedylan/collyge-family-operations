import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  addPaidOrder, closedOrders, customerCatalog, dimensions, dollars, fulfill, headers, openOrders, parcelDefaults,
  pirateShipCsv, products, required, saveListing, storeLive, toggleStore
} from '../engine/store-shipping-engine.js';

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
.cfo-store .record{border-top:1px solid var(--edge);padding:10px 0}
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
    guide.textContent = '📖 View Assembly Manual';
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
    <a class="cfo-btn-secondary" href="#shop" target="_blank" rel="noopener">Open public shop ↗</a>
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
      <label class="cfo-field" data-slot>Pickup / reservation details<input name="slot"></label>
      <div class="flow" data-shipping>
        ${headers.slice(1, 4).map(labelInput).join('')}
        <div class="pair">${headers.slice(4, 8).map(labelInput).join('')}</div>
        <p>Check the packed weight in ounces and dimensions in inches, especially for multiple kits.</p>
        <div class="pair">${dimensions.map(labelInput).join('')}</div>
      </div>
      <label class="check"><input type="checkbox" name="confirmed" required>Payment confirmed</label>
      <button class="cfo-btn-primary">Add to queue</button>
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
      <div class="cfo-grid-2">
        <div class="flow">${listingForm()}${orderForm()}</div>
        <div class="flow">
          <article class="cfo-card">
            <h2>Open orders</h2>
            <button class="cfo-btn-primary" data-export>📦 Export Open Orders CSV for Pirate Ship</button>
          </article>
          <div class="flow" data-queue></div>
          <article class="cfo-card"><details><summary>Tracking &amp; pickups</summary><div data-history></div></details></article>
        </div>
      </div>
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
  configureDelivery(form);
}

function queueCard({ row, info }) {
  const card = document.createElement('article');
  card.className = 'cfo-card';
  card.dataset.order = row.id;
  card.innerHTML = `<span class="cfo-pill">${info.pickup ? 'Pickup' : 'Ship'}</span><h3></h3><b></b><p></p><form>
    ${info.pickup ? '' : `<label class="cfo-field">Carrier tracking number<input name="tracking" required></label>
    <label class="check"><input type="checkbox" name="boxed">Carton already deducted at build</label>`}
    <button class="cfo-btn-primary">${info.pickup ? 'Confirm collection' : 'Stamp tracking & ship'}</button>
  </form>`;
  card.querySelector('h3').textContent = row.customer + ' · ' + row.id;
  card.querySelector('b').textContent = `${row.quantity} × ${row.sku_id} · ${dollars(row.total)}`;
  const address = info.address ?? {};
  const destination = info.pickup ? info.slot : headers.slice(2, 8).map(key => address[key]).filter(Boolean).join(', ');
  card.querySelector('p').textContent = [destination, address.Email, address.Phone].filter(Boolean).join('\n');
  return card;
}

function refresh(root) {
  const snapshot = getSnapshot();
  if (!snapshot) return;
  const live = storeLive(snapshot);
  const button = root.querySelector('[data-live]');
  button.textContent = 'Storefront Live: ' + (live ? 'ON' : 'OFF');
  button.setAttribute('aria-pressed', String(live));
  const orders = openOrders(snapshot);
  const queue = root.querySelector('[data-queue]');
  const cards = new Map([...queue.children].map(card => [card.dataset.order, card]));
  for (const order of orders) {
    if (!cards.has(order.row.id)) queue.append(queueCard(order));
    cards.delete(order.row.id);
  }
  for (const stale of cards.values()) stale.remove();
  const count = orders.filter(order => !order.info.pickup).length;
  const status = root.querySelector('[data-setting]');
  status.textContent = live ? 'On' : 'Off';
  status.classList.toggle('safe', live);
  const kits = new Set(snapshot.Woodshop_SKUs.map(row => row.id));
  root.querySelector('[data-published]').textContent = products(snapshot).filter(item => item.published && kits.has(item.id)).length;
  root.querySelector('[data-ship]').textContent = count;
  root.querySelector('[data-pickups]').textContent = orders.length - count;
  root.querySelector('[data-export]').disabled = !count;
  const history = closedOrders(snapshot).map(({ row, info }) => {
    const node = document.createElement('p');
    node.className = 'record';
    node.textContent = [row.id, row.status, info.tracking, info.completed].filter(Boolean).join(' · ');
    return node;
  });
  root.querySelector('[data-history]').replaceChildren(...history);
}

function download() {
  const csv = pirateShipCsv(getSnapshot());
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  anchor.download = 'Pirate-Ship-' + new Date().toISOString().slice(0, 10) + '.csv';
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
  fulfill(form.closest('[data-order]').dataset.order, data.tracking ?? '', Boolean(data.boxed));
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
      if (event.target.matches('[data-export]')) download();
      if (event.target.matches('[data-live]')) {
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
  if (!getSnapshot()) {
    root.textContent = 'Open a family session for shipping.';
    return;
  }
  root.innerHTML = adminLayout();
  bindAdmin(root);
  refresh(root);
  const unsubscribe = subscribe(() => getSnapshot() ? refresh(root) : dispose());
  const observer = new MutationObserver(() => {
    if (!root.isConnected) dispose();
  });
  function dispose() {
    observer.disconnect();
    unsubscribe();
    ctx?.signal?.removeEventListener('abort', dispose);
    root.remove();
  }
  observer.observe(document.body, { subtree: true, childList: true });
  ctx?.signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}
