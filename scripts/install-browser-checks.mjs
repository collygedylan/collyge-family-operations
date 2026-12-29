import { setTimeout as wait } from 'node:timers/promises';

async function verifyInvite(device) {
  const sheet = document.querySelector('#installer[open]');
  if (!sheet.contains(document.activeElement)) throw Error('Invitation focus behind sign-in');
  const qr = sheet.querySelector('.invite-qr svg').getBoundingClientRect();
  if (qr.width < 160 || qr.width !== qr.height || sheet.scrollWidth > sheet.clientWidth) {
    throw Error('Invite geometry on ' + device);
  }
  const field = sheet.querySelector('input');
  if (field.value !== 'https://collygedylan.github.io/collyge-family-operations/?install=1') throw Error('Invite target');
  const ios = sheet.querySelector('#ios-steps');
  const prompt = sheet.querySelector('[data-prompt]');
  const hint = sheet.querySelector('#install-hint');
  const apk = sheet.querySelector('a[download]');
  if (device === 'tablet') {
    if (!ios.offsetWidth || prompt.offsetWidth || apk.offsetWidth || ios.children.length !== 2) throw Error('Safari guide');
  } else {
    if (ios.offsetWidth || !prompt.offsetWidth) throw Error('Missing browser install button');
    if (apk.href !== new URL('./CollygeFamilyOps-latest.apk', location.href).href) throw Error('APK URL');
    let prompts = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => {
      prompts++;
      return { outcome: 'dismissed' };
    };
    window.dispatchEvent(event);
    if (!event.defaultPrevented || hint.offsetHeight) throw Error('Install prompt was not deferred');
    prompt.click();
    await Promise.resolve();
    prompt.click();
    if (prompts !== 1 || !hint.offsetHeight || !hint.textContent.includes('Add to Home screen')) {
      throw Error('Missing menu fallback after dismissing the single-use install prompt');
    }
  }
  window.dispatchEvent(new Event('appinstalled'));
  if (sheet.querySelector('[data-install-options]').offsetHeight || !sheet.querySelector('[data-send]').offsetHeight) {
    throw Error('Installed device should show only invite controls');
  }
  sheet.querySelector('.dismiss').click();
  if (sheet.open || !document.querySelector('#signin[open]')) throw Error('Invite dismissal did not restore sign-in');
}

function inviteVisible(target) {
  return location.href === target && !!document.querySelector('#installer[open]');
}

export async function checkInviteLanding(device, send, run, base) {
  const url = base + '?install=1';
  const agents = { phone: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile', tablet: 'Mozilla/5.0 (iPad) Safari/605' };
  const source = `if (location.href === ${JSON.stringify(url)} && ${Boolean(agents[device])}) {
    Object.defineProperty(navigator, 'userAgent', { value: ${JSON.stringify(agents[device])} });
  }`;
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source });
  try {
    await send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
    await send('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      if (await run(inviteVisible, url)) {
        return await run(verifyInvite, device);
      }
      await wait(50);
    }
    throw Error('Invite sheet did not open on ' + device);
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
}
