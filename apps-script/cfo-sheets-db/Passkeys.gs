const PASSKEY_HOST = 'collygedylan.github.io';

function web64_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function decode64_(value, limit = 8192) {
  grant_(typeof value === 'string' && value.length <= limit && /^[\w-]+$/.test(value));
  const bytes = Utilities.base64DecodeWebSafe(value + '='.repeat((4 - value.length % 4) % 4));
  grant_(web64_(bytes) === value);
  return bytes.map(byte => byte & 255);
}

function signedBytes_(bytes) {
  return bytes.map(byte => byte > 127 ? byte - 256 : byte);
}

function bytesHash_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signedBytes_(bytes)).map(byte => byte & 255);
}

function uint_(bytes) {
  return bytes.reduce((value, byte) => value * 256 + byte, 0);
}

// Definite-length CBOR subset needed for none attestation and the ES256 COSE key.
function unpack_(bytes) {
  let offset = 0;
  function take(count) {
    grant_(offset + count <= bytes.length);
    offset += count;
    return bytes.slice(offset - count, offset);
  }
  function read(depth) {
    grant_(depth <= 3);
    const head = take(1)[0];
    const type = head >> 5;
    const size = head & 31;
    grant_(size <= 26);
    const length = size < 24 ? size : uint_(take(2 ** (size - 24)));
    if (type === 0) return length;
    if (type === 1) return -1 - length;
    if (type === 2) return take(length);
    if (type === 3) return String.fromCharCode(...take(length));
    grant_(type === 5 && length <= 16);
    const result = new Map();
    for (let i = 0; i < length; i++) {
      const key = read(depth + 1);
      grant_(!result.has(key));
      result.set(key, read(depth + 1));
    }
    return result;
  }
  const result = read(0);
  grant_(offset === bytes.length && result instanceof Map);
  return result;
}

function hexNumber_(bytes) {
  return BigInt('0x' + bytes.map(byte => byte.toString(16).padStart(2, '0')).join(''));
}

// Standard P-256 verification only. All point operations use public inputs.
const P256_FIELD = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
const P256_ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const P256_GENERATOR = [
  BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')
];

function field_(value) {
  return (value % P256_FIELD + P256_FIELD) % P256_FIELD;
}

function publicPoint_(bytes) {
  grant_(bytes.length === 64);
  const x = hexNumber_(bytes.slice(0, 32));
  const y = hexNumber_(bytes.slice(32));
  const b = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
  grant_(x < P256_FIELD && y < P256_FIELD);
  grant_(field_(x * x * x - BigInt(3) * x + b) === field_(y * y));
  return [x, y];
}

function inverse_(value, modulus) {
  let a = value;
  let b = modulus;
  let x = BigInt(1);
  let y = BigInt(0);
  while (a) {
    const q = b / a;
    [b, a] = [a, b % a];
    [y, x] = [x, y - q * x];
  }
  grant_(b === BigInt(1));
  return (y + modulus) % modulus;
}

function pointSum_(p, q) {
  if (!p || !q) return p || q;
  const [x, y] = p;
  const [u, v] = q;
  if (x === u && !field_(y + v)) return null;
  const top = x === u ? BigInt(3) * (x * x - BigInt(1)) : v - y;
  const bottom = x === u ? y + y : u - x;
  const slope = field_(top * inverse_(field_(bottom), P256_FIELD));
  const result = field_(slope * slope - x - u);
  return [result, field_(slope * (x - result) - y)];
}

function pointTimes_(point, scalar) {
  let result = null;
  for (const bit of scalar.toString(2)) {
    result = pointSum_(result, result);
    if (bit === '1') result = pointSum_(result, point);
  }
  return result;
}

function signatureParts_(der) {
  grant_(der[0] === 48 && der[1] === der.length - 2);
  let offset = 2;
  function integer() {
    grant_(der[offset++] === 2);
    const size = der[offset++];
    grant_(size > 0 && size <= 33 && der[offset] < 128);
    grant_(der[offset] || (size > 1 && der[offset + 1] >= 128));
    const value = hexNumber_(der.slice(offset, offset + size));
    offset += size;
    grant_(value && value < P256_ORDER);
    return value;
  }
  const parts = [integer(), integer()];
  grant_(offset === der.length);
  return parts;
}

function verifyAssertion_(key, signature, data) {
  const [r, s] = signatureParts_(decode64_(signature, 100));
  const inverse = inverse_(s, P256_ORDER);
  const hash = hexNumber_(bytesHash_(data));
  const first = pointTimes_(P256_GENERATOR, hash * inverse % P256_ORDER);
  const second = pointTimes_(publicPoint_(decode64_(key)), r * inverse % P256_ORDER);
  const point = pointSum_(first, second);
  grant_(point && point[0] % P256_ORDER === r);
}

function keyOptions_(user, register, keys, token) {
  const challenge = randomToken_();
  const binding = register ? sessionKey_(token) : '';
  const payload = { challenge, username: user.username, generation: user.generation, register, binding, until: Date.now() + 120000 };
  CacheService.getScriptCache().put('webauthn:' + challenge, JSON.stringify(payload), 120);
  const own = keys.filter(key => key.username === user.username && key.generation === user.generation);
  const credentials = own.map(key => ({ id: key.credential, type: 'public-key' }));
  const options = { challenge, timeout: 120000 };
  if (!register) {
    grant_(credentials.length);
    return { options: { ...options, rpId: PASSKEY_HOST, userVerification: 'required', allowCredentials: credentials } };
  }
  return { options: {
    ...options, rp: { name: 'Collyge Family Operations', id: PASSKEY_HOST },
    user: { name: user.username, id: web64_(digest_(user.username)), displayName: user.display_name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }], attestation: 'none',
    authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' }, excludeCredentials: credentials
  } };
}

function checkClient_(user, body, register) {
  const bytes = decode64_(body.credential.response.clientDataJSON);
  const data = JSON.parse(Utilities.newBlob(signedBytes_(bytes)).getDataAsString('UTF-8'));
  grant_(data.origin === 'https://' + PASSKEY_HOST && !data.crossOrigin && !data.topOrigin);
  grant_(data.type === (register ? 'webauthn.create' : 'webauthn.get'));
  grant_(typeof data.challenge === 'string' && /^[\w-]{43}$/.test(data.challenge));
  const cache = CacheService.getScriptCache();
  const id = 'webauthn:' + data.challenge;
  const entry = JSON.parse(cache.get(id) || 'null');
  cache.remove(id);
  grant_(entry && entry.challenge === data.challenge && entry.register === register && Date.now() < entry.until);
  grant_(entry.username === user.username && entry.generation === user.generation);
  if (register) grant_(entry.binding === sessionKey_(body.session_token));
  return bytesHash_(bytes);
}

function authenticator_(response, register) {
  let bytes;
  if (register) {
    const attestation = unpack_(decode64_(response.attestationObject, 16384));
    grant_(attestation.get('fmt') === 'none' && attestation.get('attStmt')?.size === 0);
    bytes = attestation.get('authData');
  } else bytes = decode64_(response.authenticatorData);
  grant_(Array.isArray(bytes) && bytes.length >= 37);
  grant_(web64_(signedBytes_(bytes.slice(0, 32))) === web64_(digest_(PASSKEY_HOST)));
  const flags = bytes[32];
  grant_((flags & 5) === 5 && Boolean(flags & 64) === register && !(flags & 128));
  grant_(!(flags & 16) || flags & 8);
  grant_(register ? bytes.length > 55 : bytes.length === 37);
  return { bytes, counter: uint_(bytes.slice(33, 37)) };
}

function registerKey_(db, user, body, id, auth) {
  const { bytes, counter } = auth;
  const length = uint_(bytes.slice(53, 55));
  const credential = body.credential.id;
  grant_(length && length <= 1023 && web64_(signedBytes_(bytes.slice(55, 55 + length))) === credential);
  const key = unpack_(bytes.slice(55 + length));
  grant_(key.get(1) === 2 && key.get(3) === -7 && key.get(-1) === 1 && !key.has(-4));
  const x = key.get(-2);
  const y = key.get(-3);
  grant_(Array.isArray(x) && Array.isArray(y) && x.length === 32 && y.length === 32);
  publicPoint_(x.concat(y));
  const public_key = web64_(signedBytes_(x.concat(y)));
  const label = String(body.label || 'Passkey').trim().slice(0, 80);
  const { username, generation } = user;
  return adminSave_(db, 'CFO_AUTH_PASSKEYS', [{ id, username, credential, public_key, rp: PASSKEY_HOST, label, counter, generation }]);
}

function passkey_(db, user, body) {
  const { action, credential } = body;
  grant_(user.must_reset_password === false && /^auth_passkey_(register|login)_(options|verify)$/.test(action));
  const register = action.startsWith('auth_passkey_register');
  const keys = adminRows_(db, 'CFO_AUTH_PASSKEYS');
  if (action.endsWith('_options')) return keyOptions_(user, register, keys, body.session_token);
  grant_(credential?.type === 'public-key' && credential.response && credential.id === credential.rawId);
  decode64_(credential.id, 1364);
  const id = web64_(digest_(credential.id));
  const saved = keys.find(key => key.id === id);
  const hash = checkClient_(user, body, register);
  const auth = authenticator_(credential.response, register);
  if (register) {
    grant_(!saved);
    return registerKey_(db, user, body, id, auth);
  }
  grant_(saved && saved.username === user.username && saved.generation === user.generation && saved.rp === PASSKEY_HOST);
  const { userHandle, signature } = credential.response;
  grant_(userHandle == null || userHandle === web64_(digest_(user.username)));
  grant_((!saved.counter && !auth.counter) || auth.counter > saved.counter);
  verifyAssertion_(saved.public_key, signature, auth.bytes.concat(hash));
  if (auth.counter) adminSave_(db, 'CFO_AUTH_PASSKEYS', [{ id, counter: auth.counter }]);
  return issueSession_(db, user);
}
