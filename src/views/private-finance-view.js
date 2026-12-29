import { financeSession } from '../core/finance-session.js';
import { accountScreen, pinScreen } from '../ui/finance-dashboard.js';
import { openService } from '../services/hub-portals.js';

export function mountView(root, ctx) {
  root.className = 'hub hub-finance';
  let busy = false;
  function render(model) {
    root.innerHTML = model.locked ? pinScreen(model.setup) : accountScreen(model);
    if (model.locked) busy = false;
  }
  const session = financeSession(ctx, render);
  async function run(command, sensitive = false) {
    if (busy) return;
    busy = true;
    const note = root.querySelector('[role=status]');
    note.textContent = 'Checking…';
    try {
      await command();
      if (note.isConnected) note.textContent = '';
    } catch (error) {
      if (ctx.signal.aborted) return;
      const locked = root.querySelector('[data-pin]');
      const message = sensitive && locked ? error.message : 'Could not load the private source. Check its URL and access.';
      root.querySelector('[role=status]').textContent = message;
    } finally {
      busy = false;
    }
  }
  root.onsubmit = event => {
    event.preventDefault();
    const form = event.target;
    const fields = new FormData(form);
    form.reset();
    if (form.hasAttribute('data-pin')) return run(() => session.unlock(fields.get('pin'), fields.get('confirm')), true);
    run(() => session.refresh(fields.get('url').trim()));
  };
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset;
    if ('lock' in action) return session.lock();
    if ('arvest' in action) return run(() => openService('arvest'));
    if (busy) return;
    if ('sample' in action) session.preview(button.getAttribute('aria-pressed') !== 'true');
    if ('refresh' in action) run(() => session.refresh());
    if ('forget' in action) run(() => session.disconnect());
  };
  session.lock();
}
