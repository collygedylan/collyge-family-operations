const endpoint = 'https://api.pwnedpasswords.com/range/';
export const minimumPasswordLength = 12;

async function rangeCheck(secret, request) {
  const bytes = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
  const response = await request(endpoint + hex.slice(0, 5), {
    headers: { 'Add-Padding': 'true' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000)
  });
  if (response.status !== 200) throw Error('range_unavailable');
  const suffix = hex.slice(5);
  const lines = (await response.text()).trim().split(/\r?\n/);
  for (const line of lines) {
    const match = /^([0-9a-f]{35}):(\d+)$/i.exec(line);
    if (!match) throw Error('range_unavailable');
    if (match[1].toUpperCase() === suffix && Number(match[2]) > 0) return true;
  }
  return false;
}

// Run only after confirmation, never for partial keystrokes or a vault passphrase.
export async function guardPassword(secret, request = fetch, online = () => navigator.onLine !== false) {
  if (typeof secret !== 'string' || [...secret].length < minimumPasswordLength || secret.length > 512) {
    throw Error('invalid_password');
  }
  if (!online()) return 'offline';
  let exposed;
  try {
    exposed = await rangeCheck(secret, request);
  } catch {
    if (!online()) return 'offline';
    throw Error('breach_unavailable');
  }
  if (exposed) throw Error('breached_password');
  return 'checked';
}
