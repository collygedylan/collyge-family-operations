import { buildQrSvg } from '../services/tag-print-studio.js';

export const inviteUrl = 'https://collygedylan.github.io/collyge-family-operations/?install=1';

export function inviteSvg() {
  return buildQrSvg(inviteUrl).replace('aria-label="Plant QR"', 'aria-label="Scan to install Collyge Family Operations"');
}

export async function shareInvite(device, copyOnly = false) {
  if (!copyOnly && device.share) {
    try {
      await device.share({ title: 'Collyge Family Operations', text: 'Join our family app', url: inviteUrl });
      return 'sent';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await device.clipboard.writeText(inviteUrl);
    return 'copied';
  } catch {
    return 'select';
  }
}

export function inviteCard() {
  return `<section class="invite-card" aria-labelledby="invite-heading">
    <h3 id="invite-heading">Invite family</h3>
    <p>Scan with a phone camera or send the install link.</p>
    <div class="invite-qr">${inviteSvg()}</div>
    <button type="button" data-send><svg aria-hidden="true"><use href="#share"/></svg>Send to Family</button>
    <div class="invite-link">
      <input type="text" readonly aria-label="Family install link" value="${inviteUrl}">
      <button type="button" data-copy>Copy link</button>
    </div>
    <p role="status"></p>
  </section>`;
}

export function wireInvite(card) {
  const field = card.querySelector('input');
  const note = card.querySelector('[role=status]');
  field.onclick = () => field.select();
  async function send(copyOnly) {
    note.textContent = '';
    const result = await shareInvite(navigator, copyOnly);
    if (result === 'copied') note.textContent = 'Link copied. Paste it into a message.';
    if (result === 'select') {
      field.focus();
      field.select();
      note.textContent = 'Copy the selected link and paste it into a message.';
    }
  }
  card.querySelector('[data-send]').onclick = () => send(false);
  card.querySelector('[data-copy]').onclick = () => send(true);
}
