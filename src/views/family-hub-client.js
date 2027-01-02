import { connectFamily, familyAccount } from '../services/family-session.js';
export { familyAccount, accountRows, privileges, familySession, watchFamily, leaveFamily } from '../services/family-session.js';
export {
  addMember, changeAccess, decideItem, editableFlag, familyAction, permissionKeys, requestItem, shoppingLists, todayBriefing
} from '../services/family-commands.js';

export function mountView(host, ctx) {
  if (!familyAccount(ctx.state.username)) return host.replaceChildren();
  host.innerHTML = `<article><h2>Family shopping &amp; morning briefing</h2>
    <form><label>Family email<input type="email" name="email" autocomplete="username" required></label>
      <label>Family account password
      <input name="password" type="password" autocomplete="current-password" required></label>
      <button class="primary">Connect family account</button></form>
    <p role="alert"></p></article>`;
  const form = host.querySelector('form');
  const status = host.querySelector('[role=alert]');
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'Connecting…';
    try {
      await connectFamily(ctx.state.username, form.elements.email.value, form.elements.password.value, ctx.signal);
    } catch (error) {
      if (ctx.signal.aborted) return;
      status.textContent = error instanceof TypeError ? 'Family connection unavailable on this build.' : error.message;
    } finally {
      form.reset();
      button.disabled = false;
    }
  };
}
