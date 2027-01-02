import { guardPassword, minimumPasswordLength } from '../services/password-guard.js';
import { state } from '../core/state.js';
import { connectFamily, familySession } from '../services/family-session.js';
import { accounts, accountName, auth, rememberLogin, expireLogin } from '../core/family-auth.js';
import { changeFamilyPassword } from '../views/family-hub-client.js';
import { openConfirmModal, renderCustomDropdown } from './cfo-custom-controls.js';

export function syncMessage(code) {
  const messages = {
    unauthorized: 'Sign in again.',
    try_later: 'Too many attempts. Wait a minute and try again.',
    invalid_endpoint: 'Use the full Google Apps Script URL ending in /exec.',
    sign_in: 'Sign in again on this device.',
    http_403: 'Google denied access. Check the script deployment and owner approval.',
    not_initialized: 'The owner needs to run the Sheets setup first.',
    busy: 'Wait for the current sync to finish.'
  };
  return messages[code] || 'Could not sync. Check your connection, device storage and account access.';
}

const passkeys = () => Boolean(window.PublicKeyCredential && navigator.credentials);
const enable = '<button type="button" data-enable>Enable Face ID / Biometric Passkey</button>';
const password = `<label>New password<input name="next" autocomplete="new-password" minlength="${minimumPasswordLength}" maxlength="512" required type="password"></label>` +
  '<label>Confirm password<input name="confirm" autocomplete="new-password" required type="password"></label>';

function fields(mode) {
  if (mode === 'login') {
    const biometric = '<button type="button" data-biometric>Sign in with Face ID / Biometric Passkey</button>';
    return ['Sign in', 'Choose your family account to continue.',
      '<label>Family member<button type="button" data-account aria-haspopup="dialog"></button></label>' +
      '<input type="hidden" name="username" autocomplete="username">' +
      '<label>Family email<input type="email" name="email" autocomplete="username" placeholder="Leave blank for legacy sign-in"></label>' +
      '<label>Password<input name="password" type="password" required autocomplete="current-password"></label>' +
      '<button class="primary">Sign in</button>' + (passkeys() ? biometric : '')];
  }
  if (mode === 'enroll') return ['Password saved', 'Use a passkey for faster sign-in on this device.',
    enable + '<button type="button" data-skip>Skip for now</button>'];
  const reset = mode === 'reset';
  return [reset ? 'Choose your password' : 'Passkey & Password', `Use at least ${minimumPasswordLength} characters. We check for known breaches when you save.`,
    password + '<button class="primary">Save password</button>' +
    (reset ? '<button type="button" data-back>Back to sign in</button>' :
      (passkeys() && !familySession() ? enable : '') + '<button type="button" data-close>Done</button>')];
}

function accountPicker(form) {
  const picker = form.querySelector('[data-account]');
  const choices = accounts.map(user => ({ label: user.display_name, value: accountName(user.username) }));
  const field = form.elements.username;
  const choose = value => {
    field.value = value;
    picker.textContent = choices.find(item => item.value === value).label;
  };
  choose(choices[0].value);
  picker.onclick = () => renderCustomDropdown(picker, choices, choose, field.value, 'Family member');
}

function show(view, mode) {
  view.mode = mode;
  const [title, intro, controls] = fields(mode);
  view.form.innerHTML = controls;
  if (mode === 'login') accountPicker(view.form);
  view.dialog.querySelector('h2').textContent = mode === 'settings' && familySession() ? 'Change Password' : title;
  view.dialog.querySelector('#auth-intro').textContent = intro;
  view.notice.textContent = '';
  if (!view.dialog.open) view.dialog.showModal();
  view.form.querySelector('input,button').focus();
}

function finish(view) {
  if (view.mode === 'login' && !familySession()) rememberLogin(auth.session());
  view.dialog.close();
  view.form.replaceChildren();
  view.enter();
}

async function submit(view, biometric) {
  const values = view.form.elements;
  if (view.mode === 'login') {
    const username = values.username.value;
    const secret = values.password.value;
    values.password.value = '';
    if (!biometric && values.email.value.trim()) {
      await connectFamily(username, values.email.value, secret, new AbortController().signal);
      return finish(view);
    }
    const session = biometric ? await auth.loginPasskey(username) : await auth.login(username, secret);
    if (session.must_reset_password) return show(view, 'reset');
    return finish(view);
  }
  if (values.next.value !== values.confirm.value) throw Error('mismatch');
  const scope = familySession();
  const token = scope ? undefined : auth.session()?.session_token;
  const next = values.next;
  const secret = next.value;
  view.notice.textContent = 'Checking for known password breaches…';
  await guardPassword(secret);
  const changed = familySession() !== scope || (!scope && token !== auth.session()?.session_token);
  if (changed || !view.dialog.open || values.next !== next || secret !== next.value) throw Error('session_expired');
  if (scope) {
    await changeFamilyPassword(scope, secret);
    view.form.reset();
    view.notice.textContent = 'Password changed.';
    return;
  }
  const session = await auth.changePassword(secret);
  rememberLogin(session);
  if (view.mode === 'reset') history.replaceState(null, '', '#home');
  if (passkeys()) return show(view, 'enroll');
  finish(view);
}

async function action(view, button) {
  if (button?.hasAttribute('data-close')) return view.dialog.close();
  if (button?.hasAttribute('data-back')) {
    auth.logout();
    return show(view, 'login');
  }
  if (button?.hasAttribute('data-skip')) return finish(view);
  if (button?.hasAttribute('data-enable')) {
    await auth.registerPasskey(navigator.userAgentData?.platform || 'Family device');
    if (view.mode === 'enroll') return finish(view);
    view.notice.textContent = 'Passkey enabled for this device.';
    return;
  }
  await submit(view, button?.hasAttribute('data-biometric'));
}

async function perform(view, button) {
  if (view.busy) return;
  view.busy = true;
  view.form.inert = true;
  view.notice.textContent = 'Working…';
  try {
    await action(view, button);
  } catch (error) {
    const messages = {
      password_failed: 'Password change failed. Sign in again and check the new password.',
      mismatch: 'The passwords do not match.',
      invalid_password: `Choose a password with at least ${minimumPasswordLength} characters.`,
      breached_password: 'This password appeared in a known data breach. Choose a different password.',
      breach_unavailable: 'The password breach check is unavailable. Please try again.',
      FORBIDDEN: 'Check your username and password.', offline: 'Connect to the internet and try again.',
      auth_unavailable: 'Sign-in service unavailable. Ask the owner to check the web app deployment and Google permissions.',
      reset_unavailable: 'Reset unavailable. Try signing in with the new password or ask the owner to check the deployment.',
      try_later: 'Too many attempts. Try again in five minutes.', session_expired: 'Session expired. Sign in again.'
    };
    view.notice.textContent = messages[error.message] || 'Check the selected family member, email, password and connection.';
  } finally {
    view.form.inert = false;
    view.busy = false;
  }
}

export function createLoginModal(dialog, member, enter) {
  const form = dialog.querySelector('form');
  const view = { dialog, form, notice: dialog.querySelector('[role=alert]'), enter };
  dialog.oncancel = event => {
    if (view.busy || view.mode !== 'settings') event.preventDefault();
  };
  dialog.onclose = () => form.replaceChildren();
  form.onsubmit = event => {
    event.preventDefault();
    perform(view);
  };
  form.onclick = event => {
    const button = event.target.closest('button[type=button]');
    if (button && !button.hasAttribute('data-account')) perform(view, button);
  };
  member.onclick = () => renderCustomDropdown(member, [
    { label: 'Change Password', value: 'settings' }, { label: 'Sign Out', value: 'logout' }
  ], async value => {
    if (value === 'settings') return show(view, 'settings');
    const yes = await openConfirmModal('You’ll need to sign in again on this device.', {
      title: 'Sign out of Collyge?', confirm: 'Sign Out'
    });
    if (yes) expireLogin();
  }, null, 'Account menu');
  return () => {
    if (!dialog.open) show(view, 'login');
  };
}

export function connectionStatus(session, current, online) {
  const provider = session?.provider ?? 'Sheets';
  const pending = session?.pending ?? current.pending ?? 0;
  const joined = session?.client.getChannels().some(channel =>
    channel.topic.endsWith(':cfo-ops-sync') && channel.state === 'joined');
  const reachable = online && current.online && !current.syncError && !session?.failure;
  const live = Boolean(reachable && joined && session.provider && !pending && !session.signal?.aborted);
  let label = live ? 'Live' : 'Offline';
  if (session && reachable && !joined) label = 'Reconnecting';
  if (online && current.syncing) label = 'Syncing';
  if (pending) label = (online && reachable ? '' : 'Offline · ') + pending + ' queued';
  const heading = live ? provider + ' Live' : 'Offline Cache';
  const description = heading + (live ? ' · Realtime connected' : pending ? ' · ' + pending + ' queued' : '');
  return { provider, live, label, heading, description, pending };
}

export function renderConnection(badge) {
  const status = connectionStatus(familySession(), state, navigator.onLine);
  const [name, mode] = status.heading.split(' ');
  badge.querySelector('span').textContent = name;
  badge.classList.toggle('live', status.live);
  badge.querySelector('b').textContent = status.pending ? mode + ' · ' + status.pending + ' queued' : mode;
  badge.title = status.description;
  badge.setAttribute('aria-label', status.description);
}
