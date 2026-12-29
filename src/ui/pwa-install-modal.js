import { inviteCard, wireInvite } from './install-invite.js';

export function installMode(device, installed) {
  if (installed || device.standalone) return 'invite';
  const ipad = device.platform === 'MacIntel' && device.maxTouchPoints > 1;
  if (ipad || /iPhone|iPad|iPod/.test(device.userAgent)) return 'apple';
  return /Android/i.test(device.userAgent) ? 'android' : 'desktop';
}

function installOptions() {
  return `<section data-install-options>
    <div id="ios-steps">
      <p><svg aria-hidden="true"><use href="#share"/></svg>1. Tap Safari Share</p>
      <p><svg aria-hidden="true"><use href="#plus"/></svg>2. Tap Add to Home Screen</p>
    </div>
    <div data-browser-install>
      <button type="button" class="primary" data-prompt aria-describedby="install-hint">
        Tap to Install App <small>(Recommended — No Security Settings Needed)</small>
      </button>
      <p id="install-hint" role="status" tabindex="-1"></p>
      <a href="./CollygeFamilyOps-latest.apk" download>Direct Android APK Download (No GitHub Login)</a>
    </div>
  </section>`;
}

function setupSheet(dialog) {
  const close = dialog.querySelector('.dismiss[aria-label]');
  dialog.replaceChildren(close);
  dialog.insertAdjacentHTML('beforeend', '<h2 id="install-title"></h2>' + installOptions() + inviteCard());
  wireInvite(dialog.querySelector('.invite-card'));
}

function showOptions(dialog, state) {
  const installed = state.installed || window.Capacitor?.isNativePlatform?.() || state.display.matches;
  const mode = installMode(navigator, installed);
  const invite = mode === 'invite';
  dialog.querySelector('#install-title').textContent = invite ? 'Invite family' : 'Get the app';
  dialog.querySelector('#invite-heading').hidden = invite;
  dialog.querySelector('[data-install-options]').hidden = invite;
  dialog.querySelector('#ios-steps').hidden = mode !== 'apple';
  dialog.querySelector('[data-browser-install]').hidden = mode === 'apple';
  const hint = dialog.querySelector('#install-hint');
  const browser = /SamsungBrowser/i.test(navigator.userAgent) ? 'Samsung Internet ☰' : 'Chrome ⋮';
  const menu = mode === 'android' ? 'Open the ' + browser + ' menu.' : 'Open your browser menu.';
  hint.textContent = state.offer ? '' : menu + '\nChoose Add to Home screen or Install app.';
  dialog.querySelector('[data-prompt]').disabled = state.prompting;
}

async function promptInstall(dialog, state) {
  const hint = dialog.querySelector('#install-hint');
  if (!state.offer) {
    hint.focus();
    return;
  }
  const current = state.offer;
  state.offer = null;
  state.prompting = true;
  try {
    const choice = await current.prompt();
    const result = choice ?? await current.userChoice;
    if (result?.outcome === 'accepted') state.installed = true;
  } catch {
    hint.focus();
  } finally {
    state.prompting = false;
    showOptions(dialog, state);
  }
}

export function openInstaller() {
  const dialog = document.getElementById('installer');
  if (!dialog.open) dialog.showModal();
}

export function wireInstaller(button, dialog) {
  const state = { display: matchMedia('(display-mode: standalone)'), installed: false, prompting: false };
  const render = () => showOptions(dialog, state);
  setupSheet(dialog);
  button.lastChild.textContent = 'Install / Share App';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', dialog.id);
  button.onclick = openInstaller;
  dialog.querySelector('[data-prompt]').onclick = () => promptInstall(dialog, state);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    state.offer = event;
    render();
  });
  window.addEventListener('appinstalled', () => {
    state.offer = null;
    state.installed = true;
    render();
  });
  state.display.addEventListener?.('change', render);
  render();
  if (new URLSearchParams(location.search).get('install') === '1') {
    // Open after the initial route has mounted its sign-in dialog.
    queueMicrotask(() => requestAnimationFrame(openInstaller));
  }
}
