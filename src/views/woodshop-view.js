import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  designs, materials, parcelCheck, recordCompletedBatch, saveKit, saveManualLink, setPublished, shopData, unitMargin, uploadProductPhoto
} from '../engine/woodshop-bom-engine.js';
import { boxInsert, manualUrl } from '../ui/qr-svg-generator.js';
import { pdfDownload } from './manual-reader-view.js';

const fields = {
  price: 'Sale price · $', lumber: 'Lumber · $', hardware: 'Hardware · $', carton: 'Carton · $',
  minutes: 'Shop minutes', lengthIn: 'Length · in', widthIn: 'Width · in', heightIn: 'Height · in', lb: 'Weight · lb'
};
const parcelKeys = ['lengthIn', 'widthIn', 'heightIn', 'lb'];
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const ups = 'https://www.ups.com/us/en/support/shipping-support/shipping-dimensions-weight/avoid-additional-shipping-fees';
const style = `
.cfo-shop{background:#f4f0e7;color:#2e2a25;padding:clamp(10px,2vw,24px);font:16px/1.45 system-ui,sans-serif;border-radius:15px}
.cfo-shop *{box-sizing:border-box}
.cfo-shop [hidden],.cfo-shop [role=status]:empty{display:none!important}
.cfo-shop :is(h2,h3,p,ul){margin:0;color:inherit}
.cfo-shop :is(h2,h3){line-height:1.25}
.cfo-shop h2{font-size:23px}
.cfo-shop h3{font-size:18px}
.cfo-shop small{font-weight:700;letter-spacing:.08em}
.cfo-shop ul{padding-left:20px}
.cfo-shop li{padding:4px 0}
.cfo-shop p{font-size:14px}
.cfo-shop :is(select,input,button){min-height:46px;font:inherit;font-size:16px;padding:9px;border:1px solid #b9af9e;
  background:white;color:#2e2a25;border-radius:9px;width:100%;min-width:0}
.cfo-shop :is(input,select){display:block;margin-top:5px}
.cfo-shop input[type=file]{font-size:14px}
.cfo-shop label{font-size:14px;font-weight:650;min-width:0}
.cfo-shop button{background:#24463e;color:white;font-weight:700;cursor:pointer;touch-action:manipulation}
.cfo-shop button:disabled{opacity:.65}
.cfo-shop button[data-print],.cfo-shop [data-batch] button{background:#97401f}
.cfo-shop a{color:#185749;text-decoration:underline;font-weight:650;overflow-wrap:anywhere}
.cfo-shop .kit-hero{background:#342b26;color:#fff8ec;padding:18px;border-radius:12px;display:grid;gap:10px}
.cfo-shop .kit-bar,.cfo-shop .kit-links{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.cfo-shop .kit-hero strong{background:#ffe1ae;color:#37291d;border-radius:8px;padding:6px 12px}
.cfo-shop .kit-columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:14px;margin-top:14px}
.cfo-shop :is(.kit-stack,article,form){display:grid;gap:12px;align-content:start;min-width:0}
.cfo-shop article{background:white;border:1px solid #e0d7c7;border-radius:12px;padding:16px;overflow-wrap:anywhere}
.cfo-shop .kit-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:10px}
.cfo-shop [data-metrics]{background:#eff4ee;color:#254238;border-radius:9px;padding:10px;font-weight:650;white-space:pre-line}
.cfo-shop [role=status]{position:sticky;top:0;z-index:2;background:#155241;color:white;padding:10px;border-radius:8px}
.cfo-shop [role=status][data-error=true]{background:#932222}
.cfo-shop .kit-insert{border:2px dashed #8d806e;background:white;padding:14px;color:#111;text-align:center}
.cfo-shop .kit-insert :is(h2,h3){margin:10px 0}
.cfo-shop .kit-insert ul{display:inline-block;text-align:left;list-style:none;padding:0}
.cfo-shop .kit-code{display:block}
.cfo-shop .kit-code svg{max-width:100%;height:auto}
.cfo-shop .kit-url{overflow-wrap:anywhere;font-size:12px;font-weight:400}
@media print{
  :is(body,body *):has(.kit-insert)>:not(:has(.kit-insert)):not(.kit-insert){display:none!important}
  :is(body,body *):has(.kit-insert){display:block!important;overflow:visible!important;height:auto!important;
    max-height:none!important;position:static!important;background:white!important;padding:0!important;
    margin:0!important;border:none!important;box-shadow:none!important}
  .cfo-shop .kit-insert{width:5in;max-width:100%;margin:auto;break-inside:avoid}
  .cfo-shop .kit-code svg{width:2in}
  .cfo-shop a::after{content:none!important}
}`;

function pricingForm() {
  const inputs = Object.entries(fields).map(([key, label]) => `<label>${label}
    <input type="number" inputmode="decimal" name="${key}" min="0" step="0.01" required></label>`);
  return `<article>
    <h3>Unit economics</h3>
    <p>Enter material totals for one kit. Packed dimensions and weight start as estimates.</p>
    <form data-costs>
      <div class="kit-fields">${inputs.join('')}</div>
      <div data-metrics aria-live="polite"></div>
      <p>Stripe 2.9% + $0.30 per kit. Net excludes shipping, labor and overhead.</p>
      <strong data-size></strong>
      <a href="${ups}" target="_blank" rel="noopener">UPS domestic parcel rules</a>
      <button>Save kit details</button>
    </form>
    <form data-manual>
      <label>Public Drive PDF link
        <input type="url" name="pdf" placeholder="https://drive.google.com/file/d/…/view">
      </label>
      <p>03_Woodshop / 02_Customer_Assembly_Manuals_PDF</p>
      <button>Save Drive PDF link</button>
    </form>
  </article>`;
}

function batchForm() {
  return `<article>
    <h3>Finished kits</h3>
    <form data-batch>
      <label>Built by<select name="builder" required><option value="">Choose a family member</option></select></label>
      <label>Kits built<input name="quantity" type="number" min="1" step="1" inputmode="numeric" required></label>
      <div data-stock></div>
      <p>Blank counts stay untracked. One fastener box is one complete kit of hardware.</p>
      <button>🪚 Log Batch Built</button>
    </form>
    <p data-last></p>
  </article>`;
}

function layout() {
  return `<style>${style}</style>
    <div class="kit-hero">
      <div class="kit-bar"><small>WOOD SHOP · FLAT PACK</small><strong data-finished></strong></div>
      <label>Product<select data-product></select></label>
      <p>Draft cut plans · Check against your stock and a test fit before production.</p>
    </div>
    <div role="status"></div>
    <div class="kit-columns">
      <div class="kit-stack">
        <article data-plan></article>
        ${batchForm()}
        <article>
          <h3>Online store</h3>
          <label>Product photo<input data-file type="file" accept="image/jpeg,image/png,image/webp"></label>
          <button data-upload>Upload photo to Drive</button>
          <a data-photo target="_blank" rel="noopener" hidden>View product photo</a>
          <button data-publish></button>
        </article>
      </div>
      <div class="kit-stack">
        ${pricingForm()}
        <article>
          <div class="kit-links">
            <a data-guide target="_blank" rel="noopener">Open customer guide</a>
            <a data-pdf>Download PDF</a>
            <a data-drive target="_blank" rel="noopener" hidden>Open Drive PDF</a>
          </div>
          <div data-insert></div>
          <button data-print>Print QR Box Insert</button>
        </article>
      </div>
    </div>`;
}

function message(root, text, failed = false) {
  const node = root.querySelector('[role=status]');
  node.dataset.error = String(failed);
  node.textContent = text;
}

function details(form) {
  const values = Object.fromEntries(new FormData(form));
  return { ...values, parcel: parcelKeys.map(key => values[key]) };
}

function preview(root) {
  const values = details(root.querySelector('[data-costs]'));
  const metrics = root.querySelector('[data-metrics]');
  const size = root.querySelector('[data-size]');
  const money = cents => usd.format(cents / 100);
  try {
    const data = unitMargin(values);
    const margin = data.percent === null ? 'No sale price' : data.percent.toFixed(1) + '%';
    metrics.textContent = `COGS ${money(data.cogs)} · Stripe ${money(data.fee)}\nNet ${money(data.net)} · ${margin}\n${money(data.perHour)} / shop hour`;
  } catch {
    metrics.textContent = 'Enter price, costs and positive shop minutes to see margin.';
  }
  try {
    const result = parcelCheck(values.parcel);
    const flag = result.large ? 'Oversize · large package' : 'Below large-package thresholds';
    size.textContent = `${result.combined} in length + girth · ${result.overLimit ? 'Over parcel limit' : flag}`;
  } catch {
    size.textContent = 'Enter positive dimensions and packed weight.';
  }
}

function showStock(root, snapshot, sku) {
  const qty = Number(root.querySelector('[name=quantity]').value) || 1;
  const rows = Object.entries(materials(sku)).map(([id, each]) => {
    const stock = snapshot.Containers_Supplies.find(row => row.id === id);
    const current = String(stock?.quantity ?? '').trim();
    const line = document.createElement('p');
    const amount = current ? `${current} → ${Number(current) - qty * each}` : 'unset · skipped';
    line.textContent = `${id} · ${each} ${stock?.unit ?? 'sheets'}/kit · ${amount}`;
    return line;
  });
  root.querySelector('[data-stock]').replaceChildren(...rows);
}

function active(root) {
  return root.querySelector('[data-product]').value;
}

function refresh(root) {
  const snapshot = getSnapshot();
  if (!snapshot) return;
  const sku = active(root);
  const row = snapshot.Woodshop_SKUs.find(product => product.id === sku);
  const data = shopData(row);
  const batch = data.lastBatch;
  root.querySelector('[data-finished]').textContent = data.on_hand_finished_qty + ' finished';
  root.querySelector('[data-last]').textContent = batch
    ? `Last batch · ${batch.qtyBuilt} by ${batch.builtBy} · ${new Date(batch.at).toLocaleString()}` : '';
  root.querySelector('[data-publish]').textContent = data.published ? 'Unpublish from Online Store' : 'Publish to Online Store';
  const photo = root.querySelector('[data-photo]');
  photo.hidden = !/^https:\/\/drive\.google\.com\//.test(row.photo_url);
  if (!photo.hidden) photo.href = row.photo_url;
  const link = root.querySelector('[data-drive]');
  link.hidden = !data.pdf;
  if (data.pdf) link.href = data.pdf;
  showStock(root, snapshot, sku);
}

function choose(root) {
  const sku = active(root);
  const kit = designs[sku];
  const data = shopData(getSnapshot().Woodshop_SKUs.find(row => row.id === sku));
  const form = root.querySelector('[data-costs]');
  for (const key of Object.keys(fields)) form.elements[key].value = data[key] ?? '';
  parcelKeys.forEach((key, index) => { form.elements[key].value = data.parcel[index]; });
  root.querySelector('[name=pdf]').value = data.pdf;
  root.querySelector('[data-batch]').reset();
  root.querySelector('[data-file]').value = '';
  root.querySelector('[data-plan]').innerHTML = `<h3>Cut list · one kit</h3>
    <ul>${kit.cuts.map(cut => `<li>${cut}</li>`).join('')}</ul><h3>Jig notes</h3><p>${kit.jig}</p>`;
  root.querySelector('[data-insert]').innerHTML = boxInsert(sku, kit);
  root.querySelector('[data-guide]').href = manualUrl(sku);
  const pdf = root.querySelector('[data-pdf]');
  pdf.href = pdfDownload(sku);
  pdf.download = sku + '.pdf';
  preview(root);
  refresh(root);
  message(root, '');
}

function submit(root, form) {
  const sku = active(root);
  if (form.matches('[data-manual]')) {
    saveManualLink(sku, form.elements.pdf.value.trim());
    return message(root, 'PDF link preference saved on this device.');
  }
  if (form.matches('[data-costs]')) {
    saveKit(sku, details(form));
    return message(root, 'Kit details saved on this device.');
  }
  const batch = recordCompletedBatch(sku, form.elements.quantity.value, form.elements.builder.value);
  form.elements.quantity.value = '';
  showStock(root, getSnapshot(), sku);
  const skipped = batch.skipped.length ? ' Untracked supplies skipped · ' + batch.skipped.join(', ') : '';
  message(root, 'Batch recorded on this device.' + skipped);
}

async function action(root, button) {
  const sku = active(root);
  if (button.matches('[data-print]')) return window.print();
  if (button.matches('[data-publish]')) {
    const row = getSnapshot().Woodshop_SKUs.find(item => item.id === sku);
    setPublished(sku, !shopData(row).published);
    message(root, 'Store visibility updated on this device.');
  }
  if (!button.matches('[data-upload]')) return;
  button.disabled = true;
  try {
    await uploadProductPhoto(sku, root.querySelector('[data-file]').files[0]);
    message(root, 'Drive photo saved for ' + sku + '.');
  } finally {
    button.disabled = false;
  }
}

function bind(root) {
  root.querySelector('[data-product]').onchange = () => choose(root);
  root.querySelector('[data-costs]').oninput = () => preview(root);
  root.querySelector('[name=quantity]').oninput = () => showStock(root, getSnapshot(), active(root));
  root.onsubmit = event => {
    event.preventDefault();
    try {
      submit(root, event.target);
    } catch (error) {
      message(root, error.message, true);
    }
  };
  root.onclick = event => {
    const button = event.target.closest('[data-print],[data-publish],[data-upload]');
    if (button) action(root, button).catch(error => message(root, error.message, true));
  };
}

export function mountView(container, ctx) {
  const snapshot = getSnapshot();
  const root = document.createElement('section');
  root.className = 'cfo-shop';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const products = root.querySelector('[data-product]');
  for (const row of snapshot?.Woodshop_SKUs ?? []) {
    if (Object.hasOwn(designs, row.id)) products.add(new Option(row.id + ' · ' + row.name, row.id));
  }
  if (!products.length) {
    root.textContent = 'Open a family session with the shop catalog to continue.';
    return;
  }
  const builders = root.querySelector('[name=builder]');
  for (const user of snapshot.Family_Users) builders.add(new Option(user.display_name, user.username));
  bind(root);
  choose(root);
  const unsubscribe = subscribe(() => refresh(root));
  const observer = new MutationObserver(() => {
    if (!root.isConnected) dispose();
  });
  function dispose() {
    observer.disconnect();
    unsubscribe();
    ctx?.signal?.removeEventListener('abort', dispose);
  }
  observer.observe(document.body, { childList: true, subtree: true });
  ctx?.signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}
