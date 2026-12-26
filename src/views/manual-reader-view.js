import { fetchPublicManual } from '../core/cfo-data-client.js';
import { designs, pdfLink } from '../engine/woodshop-bom-engine.js';

const style = `
.cfo-guide{max-width:760px;margin:auto;padding:clamp(14px,4vw,32px);background:#fffdf6;color:#1c332d;
  border-radius:16px;font:16px/1.5 system-ui,sans-serif}
.cfo-guide h1,.cfo-guide h2{line-height:1.2;margin:18px 0 12px;color:inherit}
.cfo-guide h1{font-size:clamp(24px,4vw,36px)}
.cfo-guide h2{font-size:19px}
.cfo-guide small{letter-spacing:.08em;font-weight:700}
.cfo-guide .guide-head{background:#153e36;color:white;padding:20px;border-radius:14px}
.cfo-guide label{display:flex;align-items:flex-start;gap:12px;cursor:pointer;border-bottom:1px solid #d6dfd8;padding:14px 2px}
.cfo-guide input{width:24px;height:24px;flex:none;margin:0;accent-color:#1a694c}
.cfo-guide label:has(:checked){color:#427059;background:#edf6ec}
.cfo-guide .guide-actions{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
.cfo-guide a{background:#155742;color:white;border-radius:10px;padding:12px 16px;text-decoration:none;font-weight:650}
.cfo-guide [hidden]{display:none!important}
.cfo-guide progress{width:100%;accent-color:#21815f;height:14px}
@media print{.cfo-guide .guide-actions,.cfo-guide [role=status]{display:none}.cfo-guide label{break-inside:avoid}}
`;

export function manualFor(sku) {
  return Object.hasOwn(designs, sku) ? designs[sku] : null;
}

function wrap(text) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (lines.at(-1).length + word.length > 81) lines.push('');
    lines[lines.length - 1] += word + ' ';
  }
  return lines;
}

function guideLines(sku, kit) {
  return [
    'COLLYGE  /  CUSTOMER ASSEMBLY     ' + sku,
    '', kit.name, 'Draft kit - compare with the parts in your box.', '',
    'TOOLS', ...kit.tools.map(text => '  ' + text),
    '', 'HARDWARE', ...kit.hardware.map(text => '[ ] ' + text),
    '', 'ASSEMBLY', ...kit.steps.flatMap((text, i) => [...wrap(`[ ] ${i + 1}. ${text}`), ''])
  ];
}

// The one-page guide uses only ASCII so stream lengths and cross-reference offsets are byte counts.
export function manualPdf(sku) {
  const kit = manualFor(sku);
  if (!kit) throw Error('Unknown kit.');
  const lines = guideLines(sku, kit);
  const stream = lines.map((text, i) => {
    const escaped = text.replace(/[()\\]/g, '\\$&');
    const font = i === 2 ? 'F2 19' : 'F1 10';
    return `BT /${font} Tf 48 ${738 - 17 * i} Td (${escaped}) Tj ET\n`;
  }).join('');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const [i, object] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n ');
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const start = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n${offsets.join('\n')}\n`;
  return pdf + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
}

export function pdfDownload(sku) {
  return 'data:application/pdf;base64,' + btoa(manualPdf(sku));
}

function checklist(items, numbered) {
  return items.map((text, i) => `<label>
    <input type="checkbox"><span>${numbered ? '<b>' + (i + 1) + '.</b> ' : ''}${text}</span>
  </label>`).join('');
}

function guide(sku, kit) {
  return `<style>${style}</style>
    <div class="guide-head">
      <small>COLLYGE · ASSEMBLY GUIDE</small>
      <h1>${kit.name}</h1>${sku}
    </div>
    <p>Draft kit · Compare the parts with your box before assembly.</p>
    <div class="guide-actions">
      <a href="${pdfDownload(sku)}" download="${sku}.pdf">Download PDF</a>
      <a data-drive hidden target="_blank" rel="noopener noreferrer">Open Drive PDF</a>
    </div>
    <p role="status"></p>
    <h2>Tools required</h2>${kit.tools.join(' · ')}
    <h2>Check the hardware</h2>${checklist(kit.hardware, false)}
    <h2>Assemble your kit</h2>${checklist(kit.steps, true)}
    <p aria-live="polite"></p><progress aria-label="Assembly checklist"></progress>`;
}

function progress(root) {
  const total = root.querySelectorAll('input').length;
  const checked = root.querySelectorAll('input:checked').length;
  const bar = root.querySelector('progress');
  bar.max = total;
  bar.value = checked;
  root.querySelector('[aria-live]').textContent = checked === total ? 'All checks complete.' : `${checked} of ${total} checked`;
}

async function loadDrive(root, sku) {
  const status = root.querySelector('[role=status]');
  try {
    const result = await fetchPublicManual(sku);
    const entry = result.manual ?? result.product ?? result.item ?? result;
    if (entry.id && entry.id !== sku) throw Error('Mismatched manual.');
    const link = pdfLink(typeof entry === 'string' ? entry : entry.pdf_url ?? entry.description);
    if (!link) return;
    const button = root.querySelector('[data-drive]');
    button.href = link;
    button.hidden = false;
  } catch {
    status.textContent = 'The online copy is unavailable. The guide and downloadable PDF still work.';
  }
}

export function mountView(container, ctx) {
  const sku = ctx?.sku ?? ctx?.route?.sku ?? location.hash.slice('#manual/'.length);
  const kit = manualFor(sku);
  if (!kit) {
    container.textContent = 'Manual unavailable. Check the product code on your box.';
    return;
  }
  const root = document.createElement('section');
  root.className = 'cfo-guide';
  root.innerHTML = guide(sku, kit);
  container.replaceChildren(root);
  root.onchange = () => progress(root);
  progress(root);
  loadDrive(root, sku);
}
