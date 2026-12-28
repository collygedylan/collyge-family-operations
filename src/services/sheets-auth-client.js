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
  if (!response.ok) throw failed('request_failed', response.status);
  const result = await response.json();
  if (result.ok !== true) throw failed(result.error || 'request_failed', result.code);
  return result;
}

function accepted(result) {
  if (!result.user?.username || !/^[\w-]{43}$/.test(result.session_token) || !(result.expires_at > Date.now())) {
    throw failed('invalid_session', 403);
  }
  return Object.freeze({
    ...result, user: Object.freeze(result.user), permissions: Object.freeze(result.permissions)
  });
}

async function credentialFor(register, options) {
  const publicKey = register ? PublicKeyCredential.parseCreationOptionsFromJSON(options)
    : PublicKeyCredential.parseRequestOptionsFromJSON(options);
  const result = register ? await navigator.credentials.create({ publicKey }) : await navigator.credentials.get({ publicKey });
  if (!result) throw failed('passkey_cancelled');
  return result.toJSON();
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

export function createSheetsAuthClient() {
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
      if (error.code === 403 && current === active) logout();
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

  async function changePassword(new_password, activation_code) {
    const active = session();
    const result = await request('auth_change_password', { new_password, activation_code });
    if (session() !== active) throw failed('session_changed', 403);
    current = accepted(result);
    return current;
  }

  return Object.freeze({
    session, logout, request, changePassword,
    registerPasskey: label => register(session, request, label),
    login: (username, password) => signIn(username, password, false),
    loginPasskey: username => signIn(username, undefined, true),
    resetPassword: target_username => request('auth_admin_reset_password', { target_username }),
    readAccess: () => request('user_role_access_read'),
    setAccess: (subject, module, access) => request('user_role_access_write', { subject, module, access })
  });
}
