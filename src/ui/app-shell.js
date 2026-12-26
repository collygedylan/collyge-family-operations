import { APP_NAME } from '../core/env-config.js';
import { members, setOffline, state, summary, syncSheets } from '../core/state.js';
import { loadView, resolveRoute, workspaces } from '../core/module-registry.js';
import { openKeypad } from './fast-keypad.js';
import { wireInstaller } from './pwa-install-modal.js';

const byId = id => document.getElementById(id);
const home = byId('view-home');
const panel = byId('workspace');
const back = byId('global-header-inline-back');
const member = byId('member');
const badge = byId('connection');
const signin = byId('signin');
const form = byId('credentials');
let active;

function renderLinks() {
  for (const { id, icon, title } of workspaces) {
    const link = document.createElement('a');
    link.href = '#' + id;
    link.innerHTML = '<span class="glyph"><svg><use href="#' + icon
      + '"/></svg></span><span></span><svg><use href="#next"/></svg>';
    link.children[1].textContent = title;
    byId('workspaces').append(link);
  }
}

function renderSummary() {
  const values = summary();
  for (const [id, value] of Object.entries(values)) byId(id).textContent = value;
  const time = state.lastSync?.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const note = time ? 'Last synced at ' + time + '. Dashes indicate unset values.'
    : 'Sync Sheets to load your family’s numbers.';
  byId('sync-note').textContent = state.syncing ? 'Syncing Google Sheets…' : note;
  badge.classList.toggle('live', state.online);
  const status = state.online ? 'Live' : 'Offline';
  badge.querySelector('b').textContent = state.syncing ? 'Syncing' : status;
  badge.setAttribute('aria-label', 'Google Sheets ' + badge.querySelector('b').textContent);
  member.querySelector('span').textContent = state.username ? displayName(state.username) : 'Sign in';
  member.disabled = state.syncing;
  byId('sync').disabled = state.syncing;
}

function displayName(username) {
  return username[0].toUpperCase() + username.split('_')[0].slice(1);
}

function showLogin() {
  form.elements.username.value = state.username || members[0] + '_collyge';
  byId('sync-error').textContent = '';
  signin.showModal();
}

function syncMessage(error) {
  if (error.message === 'unauthorized') return 'Check your family passcode and try again.';
  if (error.message === 'try_later') return 'Too many attempts. Wait a minute and try again.';
  if (error.name === 'TimeoutError') return 'Sheets timed out. Please try again.';
  return 'Could not sync. Check your connection and Google Sheets access.';
}

async function submitSync(event) {
  event.preventDefault();
  if (state.syncing) return;
  const submit = form.querySelector('[type=submit]');
  const fields = form.elements;
  const request = syncSheets(fields.username.value, fields.passcode.value);
  fields.passcode.value = '';
  fields.username.disabled = submit.disabled = true;
  submit.textContent = 'Syncing…';
  byId('sync-error').textContent = '';
  renderSummary();
  try {
    await request;
    signin.close();
    if (home.hidden && !resolveRoute(location.hash)?.public) renderRoute();
  } catch (error) {
    byId('sync-error').textContent = syncMessage(error);
  } finally {
    fields.username.disabled = submit.disabled = false;
    submit.textContent = 'Sync Sheets';
    renderSummary();
    if (!signin.open && byId('sync-error').textContent) {
      byId('sync-note').textContent = byId('sync-error').textContent;
    }
  }
}

function wireSync() {
  for (const name of members) {
    const username = name + '_collyge';
    form.elements.username.add(new Option(displayName(username) + ' Collyge', username));
  }
  member.onclick = showLogin;
  byId('sync').onclick = showLogin;
  signin.onclose = () => { form.elements.passcode.value = ''; };
  form.onsubmit = submitSync;
  window.addEventListener('offline', () => {
    setOffline();
    renderSummary();
  });
}

function showMessage(container, route, message) {
  const card = document.createElement('section');
  card.className = 'pending';
  const heading = document.createElement('h1');
  heading.textContent = route.title;
  const body = document.createElement('p');
  body.textContent = message;
  const link = document.createElement('a');
  link.href = '#home';
  link.textContent = 'Back to Home';
  card.append(heading, body, link);
  container.replaceChildren(card);
}

async function mountRoute(route, signal) {
  const container = document.createElement('div');
  container.textContent = 'Opening ' + route.title + '…';
  panel.replaceChildren(container);
  panel.focus({ preventScroll: true });
  try {
    const mount = await loadView(route);
    if (signal.aborted) return;
    if (!mount) return showMessage(container, route, 'Ready in Next Build Batch');
    container.replaceChildren();
    const ctx = { route, signal, openKeypad };
    if (!route.public) ctx.state = state;
    await mount(container, ctx);
  } catch (error) {
    if (!signal.aborted) showMessage(container, route, 'Could not open this workspace (' + error.name + ').');
  }
}

function renderRoute() {
  active?.abort();
  active = new AbortController();
  const route = resolveRoute(location.hash);
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  document.title = route ? route.title + ' · ' + APP_NAME : APP_NAME;
  home.hidden = Boolean(route);
  panel.hidden = !route;
  back.disabled = !route;
  badge.hidden = member.hidden = Boolean(route?.public);
  panel.replaceChildren();
  window.scrollTo(0, 0);
  if (route) return mountRoute(route, active.signal);
  renderSummary();
}

async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !state.cameraCaptureInFlight) location.reload();
  });
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (error) {
    byId('sync-note').textContent = 'Offline storage unavailable (' + error.name + ').';
  }
}

function start() {
  const date = new Date();
  byId('today').dateTime = date.toISOString();
  byId('today').textContent = date.toLocaleDateString('en-US', { dateStyle: 'full' });
  back.onclick = () => location.replace('#home');
  byId('print').onclick = () => window.print();
  for (const button of document.querySelectorAll('.dismiss')) {
    button.onclick = () => button.closest('dialog').close();
  }
  wireInstaller(byId('install'), byId('installer'));
  wireSync();
  renderLinks();
  window.addEventListener('hashchange', renderRoute);
  renderRoute();
  registerWorker();
}

start();
