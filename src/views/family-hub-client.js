import { connectFamily, familyAccount, familySession } from '../services/family-session.js';
export { familyAccount, accountRows, privileges, familySession, watchFamily, leaveFamily } from '../services/family-session.js';
export {
  addMember, changeAccess, decideItem, editableFlag, familyAction, permissionKeys, requestItem, shoppingLists, todayBriefing
} from '../services/family-commands.js';

export async function changeFamilyPassword(scope, password) {
  if (!scope || scope !== familySession() || !scope.rights.active) throw Error('session_expired');
  const { data, error } = await scope.client.auth.updateUser({ password });
  if (error || data.user?.id !== scope.person.user_id) throw Error('password_failed');
}

// Read only the signed-in member's indicators. Never fetch or open media on Home.
export async function unreadFamily(scope, signal) {
  const { client, person, rights } = scope;
  if (!rights.active) throw Error('Access denied.');
  const me = person.user_id;
  const cutoff = new Date().toISOString();
  const deadline = AbortSignal.any([signal, scope.signal, AbortSignal.timeout(10000)]);
  const stories = client.from('cfo_stories')
    .select('id,cfo_story_views(viewer_id)', { count: 'exact', head: true })
    .gt('expires_at', cutoff).neq('author_id', me)
    .eq('cfo_story_views.viewer_id', me).is('cfo_story_views', null);
  const snaps = client.from('cfo_snap_recipients').select('snap_id', { count: 'exact', head: true })
    .eq('recipient_id', me).eq('status', 'delivered').gt('expires_at', cutoff);
  const read = query => query.abortSignal(deadline).throwOnError();
  const [wall, inbox] = await Promise.all([read(stories), read(snaps)]);
  deadline.throwIfAborted();
  if (![wall.count, inbox.count].every(Number.isInteger)) throw Error('Unread counts unavailable.');
  return { stories: wall.count, snaps: inbox.count };
}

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
