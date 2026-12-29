import { resolveRoute } from '../core/module-registry.js';

const browsing = [
  '.hub-finance button', '.hub-finance input',
  'input[type=search]', 'input[placeholder*="search" i]', 'input[placeholder*="filter" i]',
  'nav button', '.mg-tabs button', '.cfo-tab-bar button', '[role=tab]', '[aria-controls]',
  '[data-page]', '[data-tab]', '[data-filter]', '[data-dept]', '[data-aisle]', '[data-scroll]',
  '[data-clear]', '[data-close]', '.dismiss', '[data-act=close]', '[data-act=refresh]',
  '[data-act=move]', '[data-act=day]', '[data-act=tab]', '[data-act=today]', '[data-act=section]',
  '[data-act=view]', '[data-act=download]', '[data-act=print]', '[data-act=csv]',
  '.bt-row select:not(form *)', '.bt-row input[type=date]:not(form *)', '.sr-filters select',
  '[data-panel] [data-play]', '[data-view]', '[data-print]', '[data-export]', '#global-header-inline-back'
].join(',');

function restrict(root, username) {
  for (const link of root.querySelectorAll('a[href^="#"]')) {
    if (link.hash && link.hash !== '#home' && !resolveRoute(link.hash, username)) link.hidden = true;
  }
  if (!root.hasAttribute('data-readonly')) return;
  for (const control of root.querySelectorAll('button,input,textarea,select')) {
    if (!control.disabled && !control.matches(browsing)) control.disabled = true;
  }
}

export function watchAccess(root, username, signal) {
  const update = () => restrict(root, username);
  const observer = new MutationObserver(update);
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'href'] });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  const block = event => {
    if (!root.hasAttribute('data-readonly')) return;
    if (event.type === 'submit' && event.target.matches('.hub-finance form[data-pin],.hub-finance form[data-source]')) return;
    const control = event.target.closest('button,input,textarea,select');
    if (event.type !== 'submit' && (!control || control.matches(browsing))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const name of ['click', 'submit', 'change', 'pointerdown']) root.addEventListener(name, block, { signal, capture: true });
  update();
}
