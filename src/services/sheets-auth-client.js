import { DEFAULT_SHEETS_WEBAPP_URL } from '../core/env-config.js';

function failed(reason, code) {
  return Object.assign(new Error(reason), { code });
}

async function post(action, fields) {
  let response;
  try {
    response = await fetch(DEFAULT_SHEETS_WEBAPP_URL, {
      method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...fields, action }), signal: AbortSignal.timeout(30000)
    });
  } catch (error) {
    if (error instanceof TypeError || error.name === 'TimeoutError') throw failed('offline', 0);
    throw error;
  }
  if (!response.ok) throw failed('auth_unavailable', response.status);
  let result;
  try {
    result = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw failed('auth_unavailable', response.status);
    throw error;
  }
  if (!result || result.error === 'invalid_action' || result.error === 'provision_required') throw failed('auth_unavailable');
  if (result.ok !== true) throw failed(result.error || 'request_failed', result.code);
  return result;
}

function accepted(result) {
  if (!result.user?.username || typeof result.must_reset_password !== 'boolean' || !result.permissions ||
      !/^[\w-]{43}$/.test(result.session_token) || !(result.expires_at > Date.now())) {
    throw failed('auth_unavailable', 403);
  }
  return Object.freeze({
    ...result, user: Object.freeze(result.user), permissions: Object.freeze(result.permissions)
  });
}

function decodeId(value) {
  const raw = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

function encodeId(value) {
  let binary = '';
  for (const byte of new Uint8Array(value)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function publicKeyOptions(register, options) {
  const parse = register ? 'parseCreationOptionsFromJSON' : 'parseRequestOptionsFromJSON';
  if (PublicKeyCredential[parse]) return PublicKeyCredential[parse](options);
  const key = { ...options, challenge: decodeId(options.challenge) };
  if (register) key.user = { ...options.user, id: decodeId(options.user.id) };
  const list = register ? 'excludeCredentials' : 'allowCredentials';
  if (options[list]) key[list] = options[list].map(item => ({ ...item, id: decodeId(item.id) }));
  return key;
}

async function credentialFor(register, options) {
  const publicKey = publicKeyOptions(register, options);
  const result = register ? await navigator.credentials.create({ publicKey }) : await navigator.credentials.get({ publicKey });
  if (!result) throw failed('passkey_cancelled');
  if (result.toJSON) return result.toJSON();
  const response = { clientDataJSON: encodeId(result.response.clientDataJSON) };
  const fields = register ? ['attestationObject'] : ['authenticatorData', 'signature'];
  for (const field of fields) response[field] = encodeId(result.response[field]);
  return { type: result.type, id: result.id, rawId: encodeId(result.rawId), response };
}

async function loginResult(username, password, passkey) {
  if (!passkey) return post('auth_login', { username, password });
  const { options } = await post('auth_passkey_login_options', { username });
  const credential = await credentialFor(false, options);
  return post('auth_passkey_login_verify', { username, credential });
}

async function register(session, request, label) {
  const active = session();
  const { options } = await request('auth_passkey_register_options');
  const credential = await credentialFor(true, options);
  if (session() !== active) throw failed('session_changed', 403);
  return request('auth_passkey_register_verify', { credential, label });
}

async function resetResult(active, request, new_password) {
  if (typeof new_password !== 'string' || new_password.trim().length < 8 || new_password.length > 512) {
    throw failed('invalid_password');
  }
  let result;
  try {
    result = await request('auth_change_password', { new_password });
  } catch (error) {
    if (active.must_reset_password && error.message === 'FORBIDDEN') throw failed('reset_unavailable', 403);
    throw error;
  }
  if (result.must_reset_password !== false || result.user?.username !== active.user.username) throw failed('reset_unavailable');
  return result;
}

export function createSheetsAuthClient(onDenied = () => {}) {
  let current;
  let revision = 0;

  function logout() {
    current = undefined;
    revision++;
  }

  function session() {
    if (!current || current.expires_at <= Date.now()) {
      logout();
      throw failed('session_expired', 403);
    }
    return current;
  }

  async function request(action, data = {}) {
    const active = session();
    try {
      const result = await post(action, { ...data, session_token: active.session_token });
      if (session() !== active) throw failed('session_changed', 403);
      return result;
    } catch (error) {
      if (error.code === 403 && current === active && action !== 'auth_change_password') {
        logout();
        onDenied();
      }
      throw error;
    }
  }

  async function signIn(username, password, passkey) {
    logout();
    const attempt = revision;
    const result = await loginResult(username, password, passkey);
    if (attempt !== revision) throw failed('session_changed', 403);
    current = accepted(result);
    return current;
  }

  async function changePassword(new_password) {
    const active = session();
    const result = await resetResult(active, request, new_password);
    if (session() !== active) throw failed('session_changed', 403);
    current = accepted(result);
    return current;
  }

  function resume(result) {
    logout();
    current = accepted(result);
  }

  return commands({ session, logout, request, changePassword, resume, signIn });
}

function commands({ session, logout, request, changePassword, resume, signIn }) {
  return Object.freeze({
    session, logout, request, changePassword,
    resume,
    registerPasskey: label => register(session, request, label),
    login: (username, password) => signIn(username, password, false),
    loginPasskey: username => signIn(username, undefined, true),
    resetPassword: target_username => request('auth_admin_reset_password', { target_username }),
    readAccess: () => request('user_role_access_read'),
    setAccess: (subject, module, access) => request('user_role_access_write', { subject, module, access })
  });
}
