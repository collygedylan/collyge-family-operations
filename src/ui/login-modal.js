import { DEFAULT_SHEETS_WEBAPP_URL } from '../core/env-config.js';
import { accounts, savedLogin } from '../core/family-auth.js';
import { signIn, signOut, workOffline } from '../core/cfo-data-client.js';

export function syncMessage(code) {
  const messages = {
    unauthorized: 'Check the family passcode and try again.',
    try_later: 'Too many attempts. Wait a minute and try again.',
    invalid_endpoint: 'Use the full Google Apps Script URL ending in /exec.',
    missing_passcode: 'Enter your family passcode.',
    sign_in: 'Sign in again on this device.',
    http_403: 'Google denied access. Check the script deployment and owner approval.',
    not_initialized: 'The owner needs to run the Sheets setup first.',
    busy: 'Wait for the current sync to finish.'
  };
  return messages[code] || 'Could not sync. Check your connection, device storage and Sheets access.';
}

function addControls(form) {
  form.querySelector('label').firstChild.textContent = 'Username';
  for (const account of accounts) {
    form.elements.username.add(new Option(account.username, account.username));
  }
  const drawer = document.createElement('details');
  drawer.innerHTML = `
    <summary>Settings</summary>
    <label>Apps Script URL
      <input name="endpoint" type="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec">
    </label>
    <p>Use your family’s deployment only. Sign in to save this URL on this device.</p>
    <button type="button" data-forget>Forget login</button>`;
  drawer.style.marginTop = '16px';
  drawer.querySelector('summary').style.cursor = 'pointer';
  const notice = document.createElement('p');
  notice.textContent = 'This device saves your login locally. Use preview on a shared device.';
  const preview = document.createElement('button');
  preview.type = 'button';
  preview.textContent = 'Work Offline Preview';
  preview.style.cssText = 'width:100%;min-height:44px;margin-top:12px';
  form.querySelector('[role=alert]').before(drawer, notice);
  form.append(preview);
  form.elements.passcode.autocomplete = 'off';
  form.elements.endpoint.oninput = () => { form.elements.passcode.value = ''; };
  return { drawer, preview, forget: drawer.querySelector('[data-forget]') };
}

function setBusy(form, busy) {
  for (const field of form.elements) field.disabled = busy;
  form.querySelector('[type=submit]').textContent = busy ? 'Connecting…' : 'Sign in & sync';
}

export function createLoginModal(dialog, onChange) {
  const form = dialog.querySelector('form');
  const { drawer, preview, forget } = addControls(form);
  const { username, passcode, endpoint } = form.elements;
  const error = form.querySelector('[role=alert]');
  dialog.querySelector('h2').textContent = 'Family sign in';
  dialog.onclose = () => { passcode.value = ''; };
  async function perform(command) {
    setBusy(form, true);
    error.textContent = '';
    try {
      const result = command();
      passcode.value = '';
      await result;
      dialog.close();
      onChange();
    } catch (issue) {
      if (issue.message === 'invalid_endpoint') drawer.open = true;
      error.textContent = syncMessage(issue.message);
    } finally {
      setBusy(form, false);
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    perform(() => signIn({ username: username.value, passcode: passcode.value, url: endpoint.value }));
  };
  preview.onclick = () => perform(() => workOffline(endpoint.value));
  forget.onclick = () => perform(signOut);
  return () => {
    setBusy(form, false);
    drawer.open = false;
    error.textContent = '';
    let login;
    try {
      login = savedLogin();
    } catch (issue) {
      error.textContent = syncMessage(issue.message);
    }
    forget.hidden = !login;
    username.value = login?.username ?? accounts[0].username;
    endpoint.value = login?.url ?? DEFAULT_SHEETS_WEBAPP_URL;
    dialog.showModal();
  };
}
