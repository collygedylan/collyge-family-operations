import { state } from '../core/state.js';
import { connectFamily, familySession } from '../services/family-session.js';
import { accounts, accountName, auth, rememberLogin, expireLogin } from '../core/family-auth.js';
import { renderCustomDropdown } from './cfo-custom-controls.js';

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
const password = '<label>New password<input name="next" autocomplete="new-password" minlength="8" maxlength="512" required type="password"></label>' +
  '<label>Confirm password<input name="confirm" autocomplete="new-password" required type="password"></label>';

function fields(mode) {
  if (mode === 'login') {
    const options = accounts.map(user => '<option>' + accountName(user.username) + '</option>').join('');
    const biometric = '<button type="button" data-biometric>Sign in with Face ID / Biometric Passkey</button>';
    return ['Sign in', 'Choose your family account to continue.',
      '<label>Username<select name="username" autocomplete="username">' + options + '</select></label>' +
      '<label>Family email<input type="email" name="email" autocomplete="username" placeholder="Leave blank for legacy sign-in"></label>' +
      '<label>Password<input name="password" type="password" required autocomplete="current-password"></label>' +
      '<button class="primary">Sign in</button>' + (passkeys() ? biometric : '')];
  }
  if (mode === 'enroll') return ['Password saved', 'Use a passkey for faster sign-in on this device.',
    enable + '<button type="button" data-skip>Skip for now</button>'];
  const reset = mode === 'reset';
  return [reset ? 'Choose your password' : 'Passkey & Password', 'Use at least 8 characters.',
    password + '<button class="primary">Save password</button>' +
    (reset ? '<button type="button" data-back>Back to sign in</button>' :
      (passkeys() ? enable : '') + '<button type="button" data-close>Done</button>')];
}

function show(view, mode) {
  view.mode = mode;
  const [title, intro, controls] = fields(mode);
  view.form.innerHTML = controls;
  view.dialog.querySelector('h2').textContent = title;
  view.dialog.querySelector('#auth-intro').textContent = intro;
  view.notice.textContent = '';
  if (!view.dialog.open) view.dialog.showModal();
  view.form.querySelector('input,select,button').focus();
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
  const session = await auth.changePassword(values.next.value);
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
      mismatch: 'The passwords do not match.', invalid_password: 'Choose a different password with at least 8 characters.',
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
    if (button) perform(view, button);
  };
  member.onclick = () => renderCustomDropdown(member, [
    ...(familySession() ? [] : [{ label: 'Passkey & Password', value: 'settings' }]), { label: 'Sign Out', value: 'logout' }
  ], value => value === 'logout' ? expireLogin() : show(view, 'settings'), null, 'Account menu');
  return () => {
    if (!dialog.open) show(view, 'login');
  };
}

export function renderConnection(badge) {
  const provider = familySession()?.provider ?? 'Sheets';
  badge.querySelector('span').textContent = provider;
  const live = state.online && !state.syncError && !state.pending && !state.syncing;
  badge.classList.toggle('live', live);
  const status = live ? 'Live' : state.pending ? 'Pending' : 'Offline';
  badge.querySelector('b').textContent = state.syncing ? 'Syncing' : status;
  badge.setAttribute('aria-label', provider + ' ' + badge.querySelector('b').textContent);
}
