import { portals, openService } from '../services/hub-portals.js';
import { mountDocs } from '../ui/hub-docs.js';
import { openInstaller } from '../ui/pwa-install-modal.js';
import { resolveRoute } from '../core/module-registry.js';

export function mountView(root, ctx) {
  root.className = 'hub';
  const labels = { arvest: 'Bank sign-in', home: 'Home controls', amazon: 'Shop online', lowes: 'Home improvement', walmart: 'Groceries & more' };
  const cards = Object.entries(portals).map(([key, portal]) =>
    `<button data-portal="${key}" data-view><strong>${portal.title}</strong><span>${labels[key]} ↗</span></button>`);
  cards.unshift(`<button data-invite data-view aria-haspopup="dialog" aria-controls="installer">
    <strong>Install / Share App</strong><span>Invite family with a QR code</span></button>`);
  if (resolveRoute('#private-finance', ctx.state.username)) {
    cards.push('<a href="#private-finance"><strong>Finance</strong><span>Admin PIN required</span></a>');
  }
  root.innerHTML = `<h2>Apps &amp; Home</h2><div class="hub-grid">${cards.join('')}</div>
    <div role="status"></div><section class="hub-panel"></section>`;
  root.querySelector('.hub-grid').onclick = event => {
    if (event.target.closest('[data-invite]')) return openInstaller();
    const button = event.target.closest('[data-portal]');
    if (!button) return;
    openService(button.dataset.portal).catch(error => { root.querySelector('[role=status]').textContent = error.message; });
  };
  mountDocs(root.querySelector('.hub-panel'), ctx);
}
