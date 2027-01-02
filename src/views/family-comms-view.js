import { icon, iconLabel } from '../ui/icons.js';
import { accounts } from '../core/family-auth.js';
import { areas, resolveZone } from '../core/zone-code-registry.js';
import { getSnapshot } from '../core/cfo-data-client.js';
import {
  commsEvents, sendMessage, startPttRecording, cancelPttRecording, stopAndSendPttRecording, pttPlaybackBlob
} from '../services/family-comms-client.js';
import { startOutgoingCall } from '../services/webrtc-call-engine.js';
import { addMessages, family, familyName, markFamilyRead, nextUnread } from '../services/push-notification-service.js';

const css = `
.radio{--line:#ffffff1c;display:grid;gap:14px;max-width:1260px;margin:auto;font-size:14px;overflow-wrap:anywhere}
.radio *{min-width:0}
.radio .radio-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#18161d;border-radius:15px;padding:4px;gap:3px}
.radio .radio-tabs button{font-size:14px;padding:7px 4px;border-radius:11px}
.radio .radio-tabs button[aria-pressed=false]{background:none;border-color:transparent;color:#cec6d0}
.radio .radio-pane{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:16px;align-items:start}
.radio .station,.radio .feed{display:grid;gap:14px;border:1px solid var(--line);padding:18px;border-radius:18px;background:#131216}
.radio .station{background:linear-gradient(150deg,#24151c,#131216 60%)}
.radio .radio-line{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:7px}
.radio h2{font-size:17px;letter-spacing:-.03em}
.radio small, .radio [data-unread]{color:#c2b5c1;font-size:12px}
.radio [data-status]{color:#ffb0bc}
.radio .roster{display:flex;flex-wrap:wrap;gap:6px}
.radio .roster span{border:1px solid var(--line);border-radius:18px;padding:5px 9px;color:#bdb4be;font-size:12px}
.radio .roster .online{background:#18362a;color:#aeedce}
.radio .switch{display:inline-flex;align-items:center;gap:7px;font-size:13px}
#app .radio input[type=checkbox]{width:19px;min-height:19px;margin:0}
.radio :is(select,textarea){margin:0}
.radio [data-talk]{display:grid;place-content:center;justify-items:center;gap:6px;width:min(100%,250px);aspect-ratio:1;
  margin:6px auto;border-radius:50%;font-size:clamp(14px,3.6vw,17px);white-space:nowrap;letter-spacing:.04em;touch-action:none;user-select:none;-webkit-touch-callout:none;
  background:radial-gradient(circle at 45% 30%,#e82e43,#970f25 70%);border:7px solid #4a1721;
  box-shadow:0 0 0 1px #84313e,inset 0 1px 3px #ff9a9a,0 8px 30px #a500242b}
.radio [data-talk][aria-pressed=true]{background:#ec2839;box-shadow:0 0 0 6px #ff47633b,0 0 48px #c41238a1}
.radio [data-talk] svg{font-size:42px;pointer-events:none}
.radio [data-talk] small{color:white;letter-spacing:0;font-variant-numeric:tabular-nums}
.radio progress{width:100%;height:9px;accent-color:#fc4963}
.radio [data-feed]{display:grid;gap:10px;max-height:62dvh;overflow:auto;overscroll-behavior:contain}
.radio [data-feed]:empty::before{content:attr(data-empty);text-align:center;padding:30px 8px;color:#b7acbc}
.radio .entry,.radio .contact{padding:12px;border-radius:13px;background:#201d25;border:1px solid var(--line)}
.radio .entry.mine{background:#311720;border-color:#64303d}
.radio .entry p{white-space:pre-wrap;margin-top:6px}
.radio .entry a{display:inline-block;color:#ff99aa;margin-top:6px}
.radio .entry button{min-height:34px;margin-top:6px}
.radio .contact{display:grid;gap:9px}
.radio .contact .radio-line :is(button,a){flex:1;font-size:12px;padding:6px;min-height:40px}
.radio .contact a{text-align:center;color:#ff99aa}
.radio form{display:grid;gap:12px}
.radio [data-problem]:empty{display:none}
.radio [data-problem]{color:#ffc0a5}
@media(max-width:900px){.radio .station,.radio .feed{padding:12px}.radio .radio-pane{gap:10px}.radio .radio-tabs button{font-size:12px}}
@media(max-width:767px){.radio .radio-pane{grid-template-columns:minmax(0,1fr)}.radio [data-talk]{width:clamp(155px,25dvh,205px)}
.radio .station{gap:10px}.radio .radio-tabs button{font-size:11px}.radio .contact .radio-line button{font-size:12px}}
`;

function layout(root) {
  root.className = 'radio';
  root.innerHTML = `<style>${css}</style>
    <nav class="radio-tabs" aria-label="Communications">
      <button data-tab="ptt">${icon('radio')} Walkie-Talkie PTT</button><button data-tab="chat">${icon('comms')} Messages</button><button data-tab="calls">${icon('phone')} Call Family</button>
    </nav>
    <div class="radio-line"><div class="roster"></div><small data-status></small></div>
    <div class="radio-pane"><section class="station">
      <div class="radio-line"><h2 data-heading></h2><a href="#comms" data-unread></a></div>
      <select data-channel aria-label="Channel or family member"></select>
      <section data-panel="ptt">
        <button data-talk aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/>
          <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg>
          <span>HOLD TO TALK</span><small data-time>0.0 / 15 s</small>
        </button>
        <progress value="0" max="15" aria-label="Recording time"></progress>
        <div class="radio-line"><label class="switch"><input type="checkbox" data-auto>${icon('speaker')} Hands-Free Auto-Play</label>
        <small>Hold space or press and hold</small></div>
      </section>
      <form data-panel="chat" hidden>
        <textarea rows="4" required maxlength="4000" aria-label="Message" placeholder="Write a message…"></textarea>
        <select aria-label="Tag YY.CODE Block" data-block><option value="">Tag YY.CODE Block</option></select>
        <div class="radio-line"><label class="switch"><input type="checkbox" data-urgent>${icon('alert')} Urgent</label>
          <button class="primary" type="submit">Send message</button></div>
      </form>
      <div data-panel="calls" hidden></div>
      <div role="status" data-problem></div>
    </section>
    <section class="feed"><div class="radio-line"><h2 data-history></h2><small data-count></small></div>
      <div data-feed></div><audio controls hidden></audio>
    </section></div>`;
}

const channels = [
  ['#all-family', 'All Family Ch-1'], ['#field-ops', 'Field Ops Ch-2'], ['#stand-orders', 'Stand & Docks Ch-3']
];

function destination(ui) {
  const value = ui.channel.value;
  if (value.startsWith('#')) return { channelId: value };
  return { channelId: 'dm:' + [value, family.user].sort().join(':'), toUser: value };
}
function updateOptions(ui) {
  const peers = accounts.filter(user => user.username !== family.user);
  const options = channels.map(([id, name]) => new Option(name, id));
  for (const peer of peers) options.push(new Option('Direct · ' + peer.display_name, peer.username));
  ui.channel.replaceChildren(...options);
}
function item(tag, text, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
function contact(user) {
  const row = item('section', '', 'contact');
  const title = item('div', '', 'radio-line');
  const online = family.online.includes(user.username);
  title.append(item('strong', user.display_name), item('small', online ? 'Online' : 'Offline'));
  row.append(title);
  if (user.username === family.user) {
    title.firstChild.append(' · You');
    return row;
  }
  const actions = item('div', '', 'radio-line');
  for (const [mode, label] of [['VOICE', 'Voice Call'], ['VIDEO', 'Video Call'], ['PTT', 'Direct PTT']]) {
    const button = iconLabel(item('button'), { VOICE: 'phone', VIDEO: 'camera', PTT: 'radio' }[mode], label);
    button.dataset.mode = mode;
    button.dataset.person = user.username;
    button.disabled = !family.live && mode !== 'PTT';
    actions.append(button);
  }
  const phone = getSnapshot()?.App_Settings?.find(setting => setting.key === 'cfo_phone_' + user.username)?.value;
  if (/^\+?\d{7,15}$/.test(phone)) {
    const link = iconLabel(item('a'), 'phone', 'Carrier Dial');
    link.href = 'tel:' + phone;
    actions.append(link);
  }
  row.append(actions);
  return row;
}
function entry(message) {
  const mine = message.from_user === family.user;
  const row = item('div', '', mine ? 'entry mine' : 'entry');
  const head = item('div', '', 'radio-line');
  const peer = message.msg_type === 'CALL_EVENT' && mine ? message.to_user : message.from_user;
  const time = new Date(message.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  head.append(item('strong', (message.urgent ? 'Urgent · ' : '') + familyName(peer)), item('small', time));
  row.append(head);
  if (message.msg_type === 'PTT_AUDIO') {
    const replay = iconLabel(item('button'), 'play', 'Replay · ' + (message.duration_ms / 1000).toFixed(1) + ' s');
    replay.dataset.clip = message.msg_id;
    row.append(replay);
  } else row.append(item('p', message.body_text));
  if (message.block_ref && resolveZone(message.block_ref)) {
    const tag = iconLabel(item('a'), 'pin', message.block_ref);
    tag.href = '#map-zones/' + encodeURIComponent(message.block_ref);
    row.append(tag);
  }
  return row;
}
function visibleMessages(ui) {
  const { channelId } = destination(ui);
  return family.messages.filter(message => {
    if (ui.tab === 'calls') return message.msg_type === 'CALL_EVENT';
    if (message.channel_id !== channelId) return false;
    return ui.tab === 'ptt' ? message.msg_type === 'PTT_AUDIO' : ['TEXT', 'ALERT'].includes(message.msg_type);
  });
}
function refresh(ui) {
  if (ui.user !== family.user) {
    ui.cancel();
    ui.user = family.user;
    ui.form.reset();
    ui.stopAudio();
    updateOptions(ui);
  }
  ui.q('[data-status]').textContent = family.status;
  const presence = [family.live, family.user, ...family.online].join('|');
  if (ui.presence !== presence) {
    ui.presence = presence;
    ui.q('.roster').replaceChildren(...accounts.map(person => {
      const live = family.online.includes(person.username);
      return item('span', familyName(person.username) + (live ? ' Online' : ''), live ? 'online' : '');
    }));
    ui.calls.replaceChildren(...accounts.map(contact));
  }
  ui.talk.disabled = ui.form.querySelector('button').disabled = !family.live || ui.busy;
  ui.q('textarea').readOnly = ui.busy;
  const messages = visibleMessages(ui);
  const key = [ui.tab, ui.channel.value, ...messages.map(message => message.msg_id)].join('|');
  if (ui.key !== key) {
    ui.key = key;
    ui.feed.replaceChildren(...messages.slice().reverse().map(entry));
    ui.q('[data-count]').textContent = messages.length + ' total';
  }
  if (!document.hidden) markFamilyRead(messages);
  ui.q('[data-unread]').textContent = family.unread.size ? family.unread.size + ' unread · Open' : '';
}
function selectTab(ui, tab) {
  ui.cancel();
  ui.stopAudio();
  ui.tab = tab;
  ui.problem.textContent = '';
  ui.channel.hidden = tab === 'calls';
  for (const button of ui.root.querySelectorAll('[data-tab]')) button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
  for (const panel of ui.root.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== tab;
  ui.q('[data-heading]').textContent = { ptt: 'Radio channel', chat: 'New message', calls: 'Family directory' }[tab];
  ui.q('[data-history]').textContent = { ptt: 'Voice clips', chat: 'Conversation', calls: 'Recent calls' }[tab];
  ui.feed.dataset.empty = { ptt: 'No clips on this channel yet.', chat: 'No messages here yet.', calls: 'No recent calls.' }[tab];
  refresh(ui);
}
function audioPlayer(ui) {
  const audio = ui.q('audio');
  let generation = 0;
  const queued = [];
  ui.stopAudio = () => {
    generation++;
    queued.length = 0;
    audio.pause();
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.removeAttribute('src');
    audio.hidden = true;
  };
  async function play(message) {
    const current = ++generation;
    try {
      const blob = await pttPlaybackBlob(message);
      if (current !== generation) return;
      if (audio.src) URL.revokeObjectURL(audio.src);
      audio.src = URL.createObjectURL(blob);
      audio.hidden = false;
      await audio.play();
    } catch (error) {
      if (current === generation) ui.problem.textContent = error.message;
    }
  }
  audio.onended = () => {
    if (queued.length) play(queued.shift());
    else ui.stopAudio();
  };
  ui.feed.onclick = event => {
    const id = event.target.closest('[data-clip]')?.dataset.clip;
    if (!id) return;
    ui.stopAudio();
    play(family.messages.find(message => message.msg_id === id));
  };
  ui.q('[data-auto]').onchange = ui.stopAudio;
  return arrivals => {
    if (ui.tab !== 'ptt' || !ui.q('[data-auto]').checked || ui.holding) return;
    const visible = visibleMessages(ui);
    for (const message of arrivals) {
      if (visible.includes(message)) queued.push(message);
    }
    if (audio.hidden && queued.length) play(queued.shift());
  };
}

async function submit(ui, send) {
  ui.busy = true;
  ui.problem.textContent = '';
  refresh(ui);
  const owner = family.user;
  try {
    const { message } = await send();
    if (owner !== family.user) return;
    addMessages([message]);
    if (message.msg_type !== 'PTT_AUDIO' && !ui.signal.aborted) ui.form.reset();
  } catch (error) {
    ui.problem.textContent = error.message;
  } finally {
    ui.busy = false;
    if (!ui.signal.aborted) refresh(ui);
  }
}
function bindTalk(ui) {
  const button = ui.talk;
  function progress(seconds) {
    ui.q('progress').value = seconds;
    ui.q('[data-time]').textContent = seconds.toFixed(1) + ' / 15 s';
  }
  function end(send) {
    if (!ui.holding) return;
    ui.holding = false;
    cancelAnimationFrame(ui.frame);
    button.setAttribute('aria-pressed', 'false');
    button.querySelector('span').textContent = 'HOLD TO TALK';
    progress(0);
    if (!send || !ui.ready) return cancelPttRecording();
    submit(ui, () => stopAndSendPttRecording(ui.target));
  }
  async function begin(key) {
    if (button.disabled || ui.holding || ui.tab !== 'ptt') return;
    ui.stopAudio();
    ui.holding = key;
    ui.ready = false;
    ui.target = destination(ui);
    ui.problem.textContent = '';
    try {
      if (!await startPttRecording() || !ui.holding) return;
      ui.ready = true;
      button.setAttribute('aria-pressed', 'true');
      button.querySelector('span').textContent = 'RELEASE TO SEND';
      const start = performance.now();
      const tick = () => {
        progress(Math.min(15, (performance.now() - start) / 1000));
        if (ui.holding) ui.frame = requestAnimationFrame(tick);
      };
      tick();
    } catch (error) {
      end(false);
      ui.problem.textContent = error.message;
    }
  }
  ui.cancel = () => end(false);
  bindHoldEvents(ui, begin, end);
}
function bindHoldEvents(ui, begin, end) {
  const button = ui.talk;
  const options = { signal: ui.signal };
  button.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    begin('pointer');
  };
  button.onpointerup = event => {
    if (event.isPrimary && ui.holding === 'pointer') end(true);
  };
  button.onlostpointercapture = button.onpointercancel = ui.cancel;
  button.oncontextmenu = event => event.preventDefault();
  window.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat || ui.tab !== 'ptt' || document.querySelector('dialog[open]')) return;
    if (event.target !== button && event.target.closest?.('button,input,textarea,select,a,[contenteditable]')) return;
    event.preventDefault();
    begin('keyboard');
  }, options);
  window.addEventListener('keyup', event => {
    if (event.code === 'Space' && ui.holding === 'keyboard') end(true);
  }, options);
  window.addEventListener('blur', ui.cancel, options);
  commsEvents.addEventListener('ptt-limit', () => end(true), options);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ui.cancel();
    else refresh(ui);
  }, options);
}
function bindActions(ui) {
  for (const button of ui.root.querySelectorAll('[data-tab]')) button.onclick = () => selectTab(ui, button.dataset.tab);
  ui.channel.onchange = () => selectTab(ui, ui.tab);
  ui.calls.onclick = event => {
    const action = event.target.closest('[data-mode]');
    if (!action) return;
    const { mode, person } = action.dataset;
    if (mode !== 'PTT') return startOutgoingCall(person, mode).catch(error => { ui.problem.textContent = error.message; });
    ui.channel.value = person;
    selectTab(ui, 'ptt');
  };
  const block = ui.q('[data-block]');
  for (const area of areas) block.add(new Option(area.label, area.code));
  ui.form.onsubmit = event => {
    event.preventDefault();
    const bodyText = ui.q('textarea').value.trim();
    if (!bodyText || ui.busy || !family.live) return;
    const msgType = ui.q('[data-urgent]').checked ? 'ALERT' : 'TEXT';
    submit(ui, () => sendMessage({ ...destination(ui), bodyText, msgType, blockRef: block.value }));
  };
}

export function mountView(container, ctx) {
  const { signal } = ctx;
  const root = document.createElement('div');
  layout(root);
  container.replaceChildren(root);
  const q = selector => root.querySelector(selector);
  const ui = { root, q, signal, feed: q('[data-feed]'), talk: q('[data-talk]'), problem: q('[data-problem]'),
    form: q('form'), channel: q('[data-channel]'), calls: q('[data-panel=calls]'), busy: false };
  const autoplay = audioPlayer(ui);
  bindTalk(ui);
  bindActions(ui);
  updateOptions(ui);
  ui.user = family.user;
  const openUnread = () => {
    const latest = nextUnread();
    if (latest) ui.channel.value = latest.channel;
    selectTab(ui, latest?.tab || 'ptt');
  };
  openUnread();
  q('[data-unread]').onclick = openUnread;
  commsEvents.addEventListener('family-open', openUnread, { signal });
  const stop = () => {
    ui.cancel();
    ui.stopAudio();
  };
  commsEvents.addEventListener('family-update', event => {
    refresh(ui);
    autoplay(event.detail);
  }, { signal });
  commsEvents.addEventListener('call', stop, { signal });
  signal.addEventListener('abort', stop, { once: true });
}
