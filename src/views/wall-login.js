import { connectFamily } from '../services/social-media.js';

export function mountView(root, ctx) {
  const controller = new AbortController();
  const signal = AbortSignal.any([ctx.signal, controller.signal]);
  root.innerHTML = `<article class="social-login"><h2>Private family sharing</h2>
    <p>Connect your family account to open Collyge Wall and Snap.</p>
    <form><label>Family email<input type="email" name="email" autocomplete="username" required></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="primary">Connect family account</button></form><p role="alert"></p></article>`;
  const form = root.querySelector('form');
  const status = root.querySelector('[role=alert]');
  const owner = ctx.state.username;
  if (ctx.legacy) {
    const board = document.createElement('section');
    root.append(board);
    ctx.legacy(board, { ...ctx, signal });
  }
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    if (form.inert || owner !== ctx.state.username) return;
    form.inert = true;
    status.textContent = 'Connecting…';
    try {
      await connectFamily(owner, form.elements.email.value, form.elements.password.value, ctx.signal);
      controller.abort();
      if (!ctx.signal.aborted && ctx.state.username === owner) await ctx.onConnected(root, ctx);
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'Connection unavailable. Try again.' : error.message;
    } finally {
      form.elements.password.value = '';
      form.inert = false;
    }
  };
}
