import { accounts, moduleAccess, savedLogin } from '../core/family-auth.js';
import { healthAlerts } from '../engine/gdd-growth-disease-engine.js';
import { getSnapshot, syncNow } from '../core/cfo-data-client.js';
import { refreshQue } from '../engine/que-lifecycle-engine.js';
import { fieldActions, westvilleWeather } from '../engine/weather-gdd-guard-engine.js';
import {
  commsEvents, configureFamilyComms, resetFamilyComms, startCommsPoller
} from './family-comms-client.js';

export const family = {
  user: '', online: [], messages: [], unread: new Set(), live: false, status: '', enabled: false
};
const settingsKey = 'cfo.family.notifications';
const seen = new Set();
let session, registration, poller, weatherCheck;
let nextWeather = 0;
let nextQueue = 0;
let initial = true;

export function familyName(username) {
  return accounts.find(item => item.username === username)?.display_name.split(' ')[0] || 'Family';
}

function changed(arrivals = []) {
  commsEvents.dispatchEvent(new CustomEvent('family-update', { detail: arrivals }));
}

function warning(error) {
  family.status = error.name === 'NotAllowedError' ? 'Allow notifications in browser settings.' : error.message;
  changed();
}

function isEnabled() {
  return Boolean(family.user && globalThis.Notification?.permission === 'granted'
    && localStorage.getItem(settingsKey) === family.user);
}

async function turnOnPush(reg) {
  if (!reg.pushManager) return;
  const current = await reg.pushManager.getSubscription();
  const key = getSnapshot()?.App_Settings?.find(row => row.key === 'cfo_vapid_public_key')?.value;
  if (!family.enabled || (!key && !current)) return;
  const subscription = current || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  commsEvents.dispatchEvent(new CustomEvent('push-subscription', { detail: subscription }));
}

async function configureHooks(enabled) {
  const reg = registration;
  if (!reg) return;
  const prefs = await caches.open('cfo-family-notifications');
  const key = reg.scope + 'enabled';
  if (!enabled) {
    await prefs.delete(key);
    const tags = await reg.periodicSync?.getTags?.();
    if (tags?.includes('cfo-family')) await reg.periodicSync.unregister('cfo-family');
    return;
  }
  await prefs.put(key, new Response('1'));
  const hooks = [turnOnPush(reg)];
  if (reg.periodicSync) hooks.push(reg.periodicSync.register('cfo-family', { minInterval: 900000 }));
  const results = await Promise.allSettled(hooks);
  if (results.some(result => result.status === 'rejected')) {
    family.status = 'Notifications enabled. Background delivery is limited on this browser.';
    changed();
  }
}

export async function toggleNotifications() {
  if (!globalThis.Notification || !navigator.serviceWorker) throw new Error('System notifications unavailable.');
  if (!family.user) throw new Error('Sign in to enable family notifications.');
  const user = family.user;
  if (family.enabled) localStorage.removeItem(settingsKey);
  else {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Allow notifications in browser settings.');
    if (user !== family.user) return;
    localStorage.setItem(settingsKey, user);
  }
  family.enabled = isEnabled();
  family.status = family.enabled ? 'System notifications on' : 'System notifications off';
  changed();
  await configureHooks(family.enabled);
  if (family.enabled) checkOperations();
}

function notice(tag, title, route = 'comms', ringing = false) {
  if (!family.enabled || !registration || seen.has(tag)) return;
  seen.add(tag);
  if (seen.size > 500) seen.delete(seen.values().next().value);
  registration.showNotification(title, {
    tag, data: { route }, requireInteraction: ringing,
    body: route === 'que' ? 'Open Action Que' : 'Open family communications'
  }).catch(error => {
    seen.delete(tag);
    warning(error);
  });
}

export function callNotice(call) {
  if (call.incoming && call.state === 'RINGING') {
    notice('cfo-CALL-' + call.callId, 'Incoming call from ' + familyName(call.toUser), 'comms', true);
    return;
  }
  if (!registration?.getNotifications) return;
  registration.getNotifications().then(items => {
    const tags = ['cfo-CALL-' + call.callId, 'cfo-CALL'];
    for (const item of items) {
      if (tags.includes(item.tag)) item.close();
    }
  }).catch(warning);
}

function messageNotice(message) {
  const audio = message.msg_type === 'PTT_AUDIO';
  if (!audio && !message.urgent && message.msg_type !== 'ALERT') return;
  const title = audio ? 'Voice clip from ' : 'Urgent message from ';
  notice('cfo-msg-' + message.msg_id, title + familyName(message.from_user));
}

function criticalDisease() {
  const alerts = healthAlerts(getSnapshot());
  for (const [block, alert] of alerts) {
    const levels = [alert].flat().map(entry => entry?.severity || entry?.level || entry);
    if (!levels.some(level => /critical|severe|urgent|high/i.test(String(level)))) continue;
    notice('cfo-disease-' + block, 'Critical disease alert in Smart Field', 'que');
  }
}

function assignments(user) {
  const actor = accounts.find(item => item.username === user);
  const { cards } = refreshQue({ ...actor, online: true });
  for (const item of cards) {
    if (item.kind !== 'REQUEST' || item.completedAt || item.assigned !== user) continue;
    notice('cfo-que-' + item.id, 'A Que request is assigned to you', 'que');
  }
}

async function criticalAlerts(user) {
  const weather = await westvilleWeather();
  if (family.user !== user || !getSnapshot() || !weather?.forecast?.length) return;
  const alerts = fieldActions(getSnapshot(), weather).filter(item => item.priority <= 1);
  for (const kind of ['frost|freeze', 'disease|blight|fungal|mildew']) {
    const pattern = new RegExp(kind, 'i');
    if (!alerts.some(item => pattern.test(item.title + ' ' + item.notes))) continue;
    const name = kind.startsWith('frost') ? 'Frost' : 'Disease';
    notice('cfo-' + name + '-' + weather.forecast[0].date, name + ' alert in Smart Field', 'que');
  }
}

function checkOperations() {
  if (!family.enabled || !registration || !family.live || !getSnapshot()) return;
  const now = Date.now();
  if (now >= nextQueue) {
    nextQueue = now + 15000;
    assignments(family.user);
    criticalDisease();
  }
  if (weatherCheck || now < nextWeather || !navigator.onLine) return;
  nextWeather = now + 1800000;
  weatherCheck = criticalAlerts(family.user).catch(warning).finally(() => {
    weatherCheck = undefined;
  });
}

export function markFamilyRead(messages) {
  const before = family.unread.size;
  for (const message of messages) family.unread.delete(message.msg_id);
  if (family.unread.size !== before) commsEvents.dispatchEvent(new Event('family-badge'));
}

export function addMessages(messages, incoming = false) {
  const known = new Set(family.messages.map(message => message.msg_id));
  const arrivals = [];
  for (const message of messages) {
    if (known.has(message.msg_id)) continue;
    known.add(message.msg_id);
    family.messages.push(message);
    if (!incoming || message.from_user === family.user) continue;
    family.unread.add(message.msg_id);
    arrivals.push(message);
    messageNotice(message);
  }
  family.messages.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const old = family.messages.splice(0, Math.max(0, family.messages.length - 240));
  markFamilyRead(old);
  changed(arrivals);
}

function delta({ detail }) {
  if (!family.live) return;
  family.online = detail.onlineUsers;
  family.status = 'Live';
  addMessages(detail.messages, !initial);
  initial = false;
  checkOperations();
}

function setSession(user, preview, isPublic) {
  const key = preview ? 'preview' : savedLogin()?.cloud ? 'family:' + user : user;
  if (session === key) return;
  const previous = family.user;
  session = key;
  poller = undefined;
  seen.clear();
  initial = true;
  nextQueue = nextWeather = 0;
  family.online = [];
  family.messages = [];
  family.unread.clear();
  family.user = user;
  family.enabled = isEnabled();
  family.live = Boolean(user);
  if (!isPublic && previous && user !== previous && localStorage.getItem(settingsKey) === previous) {
    localStorage.removeItem(settingsKey);
    configureHooks(false).catch(warning);
  }
  family.status = preview ? 'Offline preview' : 'Sign in to connect';
  if (user) {
    configureFamilyComms(savedLogin);
    family.status = savedLogin()?.cloud ? 'Family sync active' : 'Connecting…';
    if (!savedLogin()?.cloud && moduleAccess(user, 'comms') !== 'HIDDEN') poller = startCommsPoller();
  } else resetFamilyComms();
  changed();
}

export function nextUnread() {
  const last = family.messages.findLast(row => family.unread.has(row.msg_id));
  if (!last) return;
  const tab = last.msg_type === 'PTT_AUDIO' ? 'ptt' : last.msg_type === 'CALL_EVENT' ? 'calls' : 'chat';
  return { tab, channel: last.to_user ? last.from_user : last.channel_id };
}

function workerMessage({ data }, state) {
  if (data?.type === 'cfo-open' && ['#comms', '#que'].includes(data.hash)) location.hash = data.hash;
  if (data?.type === 'cfo-wake' || data?.type === 'cfo-open') poller?.wake();
  if (data?.type === 'cfo-open' && data.hash === '#comms') commsEvents.dispatchEvent(new Event('family-open'));
  if (!family.enabled || data?.type !== 'cfo-wake' || !navigator.onLine || state.syncing || state.cameraCaptureInFlight) return;
  syncNow().then(() => {
    nextQueue = 0;
    checkOperations();
  }).catch(warning);
}

export function initFamilySession(state) {
  commsEvents.addEventListener('delta', delta);
  commsEvents.addEventListener('error', event => warning(event.detail));
  navigator.serviceWorker?.addEventListener('message', event => workerMessage(event, state));
  navigator.serviceWorker?.ready.then(reg => {
    registration = reg;
    if (family.enabled) {
      configureHooks(true).catch(warning);
      checkOperations();
    }
  }).catch(warning);
  return route => {
    const username = state.preview || route?.public ? '' : state.username;
    const user = username && savedLogin()?.username === username ? username : '';
    setSession(user, state.preview && !route?.public, route?.public);
  };
}
