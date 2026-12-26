import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  addPaidOrder, closedOrders, customerCatalog, dimensions, dollars, fulfill, headers, openOrders, parcelDefaults,
  pirateShipCsv, products, required, saveListing, storeLive, toggleStore
} from '../engine/store-shipping-engine.js';

const css = `
.cfo-store{--red:#ad1032;--ink:#19171a;background:#f6f3f1;color:var(--ink);padding:clamp(10px,2vw,24px);
  border-radius:16px;font:16px/1.45 system-ui,sans-serif;text-align:left}
.cfo-store *{box-sizing:border-box;min-width:0}
.cfo-store [hidden],.cfo-store p:empty,.cfo-store [role=status]:empty{display:none!important}
.cfo-store :is(h1,h2,h3,p){margin:0;color:inherit;line-height:1.35}
.cfo-store h1{font-size:clamp(28px,5vw,46px);letter-spacing:-.035em}
.cfo-store h2{font-size:21px}
.cfo-store h3{font-size:18px}
.cfo-store p{font-size:15px;white-space:pre-line}
.cfo-store :is(input,select,button,textarea,a){display:block;width:100%;font:inherit;font-size:16px;text-align:left;
  padding:10px;min-height:46px;border-radius:9px;border:1px solid #d4cdca;background:white;color:var(--ink)}
.cfo-store :is(input,textarea,select){margin-top:4px}
.cfo-store label{font-size:14px;font-weight:650}
.cfo-store :is(button,a){font-weight:700;text-decoration:none;cursor:pointer;text-align:center}
.cfo-store button:disabled{opacity:.55;cursor:default}
.cfo-store .primary{background:var(--red);border:0;color:white}
.cfo-store .banner{background:var(--ink);color:white;border-top:6px solid var(--red);padding:20px;border-radius:14px}
.cfo-store .banner small{color:#ff9caf;font-weight:800;letter-spacing:.15em}
.cfo-store :is(article,form,.flow){display:grid;align-content:start;gap:12px}
.cfo-store article{background:white;border-radius:14px;border:1px solid #e1d8d5;padding:16px;overflow-wrap:anywhere}
.cfo-store .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:14px;align-items:start}
.cfo-store .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.cfo-store .check{display:flex;align-items:center;gap:12px;min-height:44px}
.cfo-store input[type=checkbox]{flex:none;width:23px;height:23px;min-height:0;accent-color:var(--red);margin:0}
.cfo-store [role=status]{border-radius:9px;background:#203d34;color:white;position:sticky;top:0;z-index:1;padding:10px}
.cfo-store [role=status][data-error=true]{background:#912037}
.cfo-store .price{font-size:22px;color:var(--red)}
.cfo-store .group{margin:20px 0 10px;padding-left:10px;border-left:5px solid var(--red)}
.cfo-store img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px}
.cfo-store summary{font-weight:700;cursor:pointer;padding:12px 0}
.cfo-store [data-live][aria-pressed=true]{background:#19644c}
.cfo-store .record{border-top:1px solid #dfd8d5;padding:10px 0}
`;

function catalogCard(item) {
  const card = document.createElement('article');
  card.innerHTML = `<h3></h3><strong class="price"></strong><p></p><a class="primary"></a>`;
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
  content.replaceChildren();
  for (const group of ['Wood shop kits', 'Farm goods', 'Reservations']) {
    const entries = items.filter(item => item.group === group);
    if (!entries.length) continue;
    const heading = document.createElement('h2');
    heading.className = 'group';
    heading.textContent = group;
    const grid = document.createElement('div');
    grid.className = 'grid';
    grid.append(...entries.map(catalogCard));
    content.append(heading, grid);
  }
}

async function customerView(root) {
  root.innerHTML = `<style>${css}</style>
    <div class="banner flow"><small>WESTVILLE · OKLAHOMA</small>
      <h1>Collyge Farm &amp; Wood Shop</h1>
      <p>Flat-pack kits, seasonal harvests and days on the farm.</p>
    </div>
    <div role="status">Checking availability…</div><div data-catalog></div><button hidden>Try again</button>`;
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
  return `<article>
    <h2>Online listings</h2>
    <button data-live class="primary"></button>
    <form data-listing>
      <label>Product<select name="sku"></select></label>
      <label>Price · USD<input name="price" type="number" min="0" step="0.01" inputmode="decimal"></label>
      <label>Public description<textarea name="description" rows="3" maxlength="600"></textarea></label>
      <label>Stripe Payment Link<input type="url" name="link" placeholder="https://buy.stripe.com/…"></label>
      <label class="check"><input type="checkbox" name="published">Published</label>
      <p>Match the price, shipping or pickup details and reservation dates to the Payment Link in Stripe.</p>
      <button class="primary">Save listing</button>
    </form>
    <a href="#shop" target="_blank" rel="noopener">Open public shop ↗</a>
  </article>`;
}

function labelInput(key) {
  const numeric = dimensions.includes(key);
  const type = numeric ? 'number' : key === 'Email' ? 'email' : 'text';
  const options = numeric ? 'step="any" min="0.01" inputmode="decimal"' : '';
  return `<label>${key}<input name="${key}" type="${type}" ${options} ${required.includes(key) ? 'required' : ''}></label>`;
}

function orderForm() {
  return `<article><details>
    <summary>Record a paid order</summary>
    <form data-new autocomplete="off">
      <p>Confirm payment in Stripe first. Enter one SKU per shipment or pickup.</p>
      <label>Order ID<input required name="id" placeholder="Unique Stripe reference"></label>
      <label>Product<select name="sku"></select></label>
      <div class="pair">
        <label>Quantity<input type="number" min="1" step="1" required name="quantity" value="1"></label>
        <label>Total · USD<input type="number" min="0.01" step="0.01" required name="total"></label>
      </div>
      ${labelInput('Name')}
      <div class="pair">${labelInput('Email')}${labelInput('Phone')}</div>
      <label>Fulfillment<select name="mode"><option value="ship">Ship</option><option value="pickup">Pickup or visit</option></select></label>
      <label data-slot>Pickup / reservation details<input name="slot"></label>
      <div class="flow" data-shipping>
        ${headers.slice(1, 4).map(labelInput).join('')}
        <div class="pair">${headers.slice(4, 8).map(labelInput).join('')}</div>
        <p>Check the packed weight in ounces and dimensions in inches, especially for multiple kits.</p>
        <div class="pair">${dimensions.map(labelInput).join('')}</div>
      </div>
      <label class="check"><input type="checkbox" name="confirmed" required>Payment confirmed</label>
      <button class="primary">Add to queue</button>
    </form>
  </details></article>`;
}

function adminLayout() {
  return `<style>${css}</style>
    <div class="flow">
      <div class="banner"><small>FAMILY OPERATIONS</small><h2>Online store &amp; shipping</h2></div>
      <div role="status"></div>
      <div class="grid">
        <div class="flow">${listingForm()}${orderForm()}</div>
        <div class="flow">
          <h2 data-heading></h2>
          <button class="primary" data-export>📦 Export Open Orders CSV for Pirate Ship</button>
          <div class="flow" data-queue></div>
          <article><details><summary>Tracking &amp; pickups</summary><div data-history></div></details></article>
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
  card.dataset.order = row.id;
  card.innerHTML = `<h3></h3><b></b><p></p><form>
    ${info.pickup ? '' : `<label>Carrier tracking number<input name="tracking" required></label>
    <label class="check"><input type="checkbox" name="boxed">Carton already deducted at build</label>`}
    <button class="primary">${info.pickup ? 'Confirm collection' : 'Stamp tracking & ship'}</button>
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
  root.querySelector('[data-heading]').textContent = `Orders to Pack · ${count} / Pickups · ${orders.length - count}`;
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
  root.className = 'cfo-store';
  container.replaceChildren(root);
  if (location.hash === '#shop' || ctx?.public || ctx?.route?.public) return customerView(root);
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
