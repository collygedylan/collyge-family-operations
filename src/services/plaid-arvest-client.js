const sdk = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
const resumeKey = 'cfo.plaid.oauth';
let loading;

function fetchScript(resolve, reject) {
  const script = document.createElement('script');
  const timeout = setTimeout(fail, 15000);
  function fail() {
    clearTimeout(timeout);
    script.remove();
    loading = undefined;
    reject(Error('Link unavailable'));
  }
  script.src = sdk;
  script.async = true;
  script.onerror = fail;
  script.onload = () => {
    clearTimeout(timeout);
    if (!window.Plaid?.create) return fail();
    resolve(window.Plaid);
  };
  document.head.append(script);
}

function loadPlaid() {
  if (window.Plaid?.create) return Promise.resolve(window.Plaid);
  loading ??= new Promise(fetchScript);
  return loading;
}

export function openArvest(host = window) {
  const android = host.Capacitor?.getPlatform?.() === 'android' || /Android/i.test(host.navigator?.userAgent);
  if (android) {
    host.location.assign('intent://#Intent;package=com.arvest.go;S.browser_fallback_url=https%3A%2F%2Fwww.arvest.com;end');
  } else {
    host.open('https://www.arvest.com', '_blank', 'noopener,noreferrer');
  }
}

export async function invokeBank(scope, signal, action, params = {}) {
  const check = () => {
    signal.throwIfAborted();
    if (scope.signal.aborted || !scope.rights.vault) throw Object.assign(Error('Access ended'), { code: 403 });
  };
  check();
  const { data, error } = await scope.client.functions.invoke('plaid-arvest-sync', {
    body: { ...params, action }, signal: AbortSignal.any([signal, AbortSignal.timeout(action === 'status' ? 8000 : 45000)])
  });
  check();
  if (error || !data) throw Object.assign(Error('Bank connection unavailable'), { code: error?.context?.status });
  return data;
}

function resume(owner, id) {
  const saved = sessionStorage.getItem(resumeKey);
  const url = new URL(location.href);
  if (!saved || !url.searchParams.has('oauth_state_id')) return;
  const flow = JSON.parse(saved);
  if (flow.owner !== owner || flow.id !== id || !(Date.parse(flow.expiration) > Date.now())) return;
  if (url.origin + url.pathname !== flow.redirect_uri) return;
  url.hash = '';
  return { ...flow, receivedRedirectUri: url.href };
}

function closeFlow() {
  sessionStorage.removeItem(resumeKey);
  const url = new URL(location.href);
  if (!url.searchParams.has('oauth_state_id')) return;
  url.searchParams.delete('oauth_state_id');
  history.replaceState(history.state, '', url);
}

function runLink(plaid, flow, signal) {
  return new Promise((resolve, reject) => {
    let handler;
    const abort = () => {
      handler?.destroy();
      reject(signal.reason);
    };
    const finish = (value, error) => {
      signal.removeEventListener('abort', abort);
      handler?.destroy();
      closeFlow();
      if (error) reject(Error('Link incomplete'));
      else resolve(value);
    };
    handler = plaid.create({
      token: flow.link_token, receivedRedirectUri: flow.receivedRedirectUri,
      onSuccess: token => finish(token),
      onExit: error => finish(null, error)
    });
    signal.addEventListener('abort', abort, { once: true });
    handler.open();
  });
}

export async function connectBank(scope, signal, id) {
  const owner = scope.person.user_id;
  let flow = resume(owner, id);
  if (!flow) {
    const result = await invokeBank(scope, signal, 'create_link_token', { update_item_id: id });
    if (result.configured === false) return result;
    if (!result.link_token) throw Error('Link unavailable');
    flow = { ...result, id, owner };
  }
  const plaid = await loadPlaid();
  signal.throwIfAborted();
  if (flow.redirect_uri) sessionStorage.setItem(resumeKey, JSON.stringify(flow));
  const token = await runLink(plaid, flow, signal);
  if (token === null) return;
  if (id) return invokeBank(scope, signal, 'sync_balances', { force: true, update_item_id: id });
  return invokeBank(scope, signal, 'exchange_public_token', { public_token: token });
}
