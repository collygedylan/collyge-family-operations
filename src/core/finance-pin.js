const encode = value => new TextEncoder().encode(value);
const random = length => crypto.getRandomValues(new Uint8Array(length));

async function derive(pin, salt) {
  if (!crypto.subtle) throw Error('Open Finance over HTTPS.');
  const password = await crypto.subtle.importKey('raw', encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    password, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function devicePin(username, storage = localStorage) {
  const id = 'cfo.finance.lock.v1.' + username;
  const additionalData = encode(id);
  const configured = () => storage.getItem(id) !== null;

  async function unlock(pin, confirmation, valid) {
    const original = storage.getItem(id);
    const saved = JSON.parse(original);
    if (!/^\d{4}$/.test(pin)) throw Error('Enter four digits.');
    if (!saved && pin !== confirmation) throw Error('PINs must match.');
    if (saved?.until > Date.now()) throw Error('Too many attempts. Try again in a minute.');
    const salt = saved ? Uint8Array.from(saved.salt) : random(16);
    const key = await derive(pin, salt);
    let expected = original;
    function assertCurrent() {
      if (!valid() || storage.getItem(id) !== expected) throw Error('Finance locked. Reopen to continue.');
    }
    async function store(endpoint) {
      const iv = random(12);
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, encode(endpoint));
      assertCurrent();
      const next = JSON.stringify({ salt: [...salt], iv: [...iv], data: [...new Uint8Array(data)] });
      storage.setItem(id, next);
      expected = next;
    }
    let endpoint = '';
    if (saved) {
      const iv = Uint8Array.from(saved.iv);
      try {
        const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, Uint8Array.from(saved.data));
        endpoint = new TextDecoder().decode(data);
      } catch (error) {
        assertCurrent();
        if (error.name !== 'OperationError') throw error;
        const failures = (saved.failures || 0) + 1;
        const until = failures >= 5 ? Date.now() + 60000 : 0;
        storage.setItem(id, JSON.stringify({ ...saved, failures, until }));
        throw Error('Incorrect Admin PIN.');
      }
    }
    assertCurrent();
    if (!saved || saved.failures) await store(endpoint);
    return { endpoint, store };
  }
  return { configured, unlock };
}
