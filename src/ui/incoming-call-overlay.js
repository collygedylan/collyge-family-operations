import { icon, iconLabel } from './icons.js';
import { moduleAccess } from '../core/family-auth.js';
import { commsEvents } from '../services/family-comms-client.js';
import { acceptIncomingCall, declineOrHangupCall, toggleMute, toggleVideo } from '../services/webrtc-call-engine.js';
import { callNotice, family, familyName, initFamilySession, toggleNotifications } from '../services/push-notification-service.js';

const css = `
#comms-link,#family-bell{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;
  background:#21161d;border:1px solid #ffffff29;border-radius:9px;padding:0 9px;min-height:34px;font:700 12px system-ui}
#family-bell[aria-pressed=true]{border-color:#fd6878;background:#551b26}
#comms-link b{position:absolute;right:-5px;top:-6px;min-width:17px;text-align:center;border-radius:10px;
  padding:1px 4px;color:white;background:#bd1830;font-size:11px}
#family-feedback{position:fixed;z-index:22;top:calc(var(--header-height) + 5px);right:10px;max-width:calc(100% - 20px);
  padding:12px;border:1px solid #8f3a4a;border-radius:12px;background:#28141c;font-size:14px}
#family-feedback:empty{display:none}
[data-incoming]{width:min(370px,92vw);text-align:center;background:linear-gradient(150deg,#50101f,#161217 65%);
  border:1px solid #f26078;box-shadow:0 16px 80px #000c;padding:28px 18px}
[data-incoming]::backdrop{background:#060507dc}
[data-incoming] h2{padding:0;margin:12px 0 20px;font-size:26px}
[data-incoming] strong{color:#ffc4cc;text-transform:uppercase;font-size:12px;letter-spacing:1.6px}
[data-incoming] button{min-width:42%;font-size:15px}
[data-answer]{background:#137344;border-color:#5cde97}
[data-end]{background:#aa1529;border-color:#f3687b}
#family-call{position:fixed;z-index:20;right:9px;bottom:calc(var(--tabs,0px) + 9px);width:min(355px,calc(100vw - 18px));
  border:1px solid #a33b51;background:#171219;border-radius:18px;box-shadow:0 6px 30px #000b;padding:10px}
#family-call .call-row{display:flex;gap:5px;align-items:center;justify-content:space-between}
#family-call strong{font-size:13px;overflow-wrap:anywhere}
#family-call small{display:block;color:#fcaabb}
#family-call button{font-size:12px;padding:6px 10px;min-height:38px}
#family-call video{display:block;width:100%;height:min(35dvh,240px);object-fit:contain;background:#080709;border-radius:10px}
#family-call [data-local]{position:absolute;right:16px;top:16px;width:22%;height:28%;object-fit:cover;transform:scaleX(-1)}
#family-call .call-row{margin-top:5px}
#family-call [role=status]{color:#ffbbc5;font-size:12px}
@media(max-width:650px){
  #comms-link span{display:none}
  #comms-link,#family-bell{width:33px;padding:0;font-size:15px}
  .bar #member svg,.bar .brand span,.bar [data-brain] span{display:none}
  .bar #member{padding:0 6px;max-width:75px;overflow:hidden}
  .bar [data-brain]{width:33px;padding:0}
  header .bar{gap:4px;padding-inline:7px}
}
@media(max-width:395px){
  .bar #connection{display:none}
  .bar #version-pill span{font-size:10px;padding-inline:5px}
}
@media(max-width:359px){.bar #version-pill{display:none}.bar .brand{margin-right:auto}}
@media print{#comms-link,#family-bell,#family-call,[data-incoming]{display:none}}
`;

function headerControls() {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const member = document.getElementById('member');
  member.insertAdjacentHTML('beforebegin', `
    <a id="comms-link" href="#comms" aria-label="Family Comms">${icon('comms')} <span>Comms</span><b hidden></b></a>
    <button id="family-bell" aria-label="Toggle family notifications">${icon('bell')}</button>`);
  const link = document.getElementById('comms-link');
  const badge = link.querySelector('b');
  const bell = document.getElementById('family-bell');
  const desktop = matchMedia('(min-width: 1100px)');
  const place = () => {
    const target = desktop.matches ? member : document.getElementById('menu-links');
    target.before(link, bell);
  };
  desktop.addEventListener('change', place);
  place();
  const feedback = document.createElement('div');
  feedback.id = 'family-feedback';
  feedback.setAttribute('role', 'status');
  document.body.append(feedback);
  let timer;
  bell.onclick = async () => {
    bell.disabled = true;
    try {
      await toggleNotifications();
      feedback.textContent = family.status;
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      bell.disabled = false;
      clearTimeout(timer);
      timer = setTimeout(() => feedback.replaceChildren(), 4800);
    }
  };
  return (hidden, calling) => {
    link.hidden = bell.hidden = hidden;
    bell.setAttribute('aria-pressed', String(family.enabled));
    bell.title = family.enabled ? 'Turn notifications off' : 'Turn notifications on';
    badge.hidden = !calling && !family.unread.size;
    if (calling) iconLabel(badge, 'phone');
    else badge.textContent = String(family.unread.size);
    link.setAttribute('aria-label', 'Family Comms, ' + (calling ? 'call active' : family.unread.size + ' unread'));
  };
}

function callElements() {
  const modal = document.createElement('dialog');
  modal.dataset.incoming = '';
  modal.setAttribute('aria-labelledby', 'caller');
  modal.innerHTML = `<strong></strong><h2 id="caller"></h2>
    <button data-answer>${icon('check')} Answer</button> <button data-end>${icon('close')} Decline</button><p role="status"></p>`;
  const bar = document.createElement('aside');
  bar.id = 'family-call';
  bar.hidden = true;
  bar.setAttribute('aria-label', 'Current family call');
  bar.innerHTML = `<video data-remote playsinline autoplay></video><video data-local muted playsinline autoplay></video>
    <div class="call-row"><strong><span></span><small></small></strong>
    <button data-mute>Mute</button><button data-cam>Cam</button><button data-pip>PiP</button><button data-end>End</button></div>
    <button data-listen hidden>Tap to hear call</button><div role="status"></div>`;
  document.body.append(modal, bar);
  return { modal, bar };
}

function media(bar, call) {
  const remote = bar.querySelector('[data-remote]');
  const local = bar.querySelector('[data-local]');
  const listen = bar.querySelector('[data-listen]');
  const video = call?.callMode === 'VIDEO';
  remote.hidden = local.hidden = !video;
  bar.querySelector('[data-cam]').hidden = !video;
  bar.querySelector('[data-pip]').hidden = !video || !document.pictureInPictureEnabled;
  local.srcObject = call?.localStream || null;
  const stream = call?.remoteStream || null;
  if (remote.srcObject === stream && !remote.paused) return;
  remote.srcObject = stream;
  listen.hidden = true;
  if (!stream?.getTracks().length) return;
  remote.play().catch(() => {
    if (remote.srcObject === stream) listen.hidden = false;
  });
}

function bindControls(modal, bar) {
  const problem = error => {
    const host = modal.open ? modal : bar;
    host.querySelector('[role=status]').textContent = error.message;
  };
  const decline = () => declineOrHangupCall().catch(problem);
  modal.oncancel = event => {
    event.preventDefault();
    decline();
  };
  modal.querySelector('[data-end]').onclick = decline;
  modal.querySelector('[data-answer]').onclick = () => acceptIncomingCall().catch(problem);
  bar.querySelector('[data-end]').onclick = decline;
  bar.querySelector('[data-mute]').onclick = event => {
    event.currentTarget.textContent = toggleMute() ? 'Unmute' : 'Mute';
  };
  bar.querySelector('[data-cam]').onclick = event => {
    event.currentTarget.setAttribute('aria-pressed', String(!toggleVideo()));
  };
  const remote = bar.querySelector('[data-remote]');
  const listen = bar.querySelector('[data-listen]');
  listen.onclick = () => remote.play().then(() => { listen.hidden = true; }).catch(problem);
  bar.querySelector('[data-pip]').onclick = () => {
    const action = document.pictureInPictureElement ? document.exitPictureInPicture() : remote.requestPictureInPicture();
    action.catch(problem);
  };
}

function displayCall(modal, bar, call) {
  const ring = call.incoming && call.state === 'RINGING';
  const connected = ['DIALING', 'RINGING', 'CONNECTING', 'CONNECTED'].includes(call.state);
  const name = familyName(call.toUser);
  callNotice(call);
  if (ring) {
    modal.querySelector('strong').textContent = call.callMode === 'VIDEO' ? 'Incoming video call' : 'Incoming voice call';
    modal.querySelector('h2').textContent = name;
    modal.querySelector('p').textContent = '';
    if (!modal.open) modal.showModal();
  } else modal.close();
  bar.hidden = ring || !connected;
  bar.querySelector('span').textContent = name;
  bar.querySelector('small').textContent = call.state.toLowerCase();
  bar.querySelector('[data-mute]').disabled = !call.localStream;
  bar.querySelector('[data-cam]').disabled = !call.localStream;
  if (!connected) {
    bar.querySelector('[data-mute]').textContent = 'Mute';
    bar.querySelector('[data-cam]').removeAttribute('aria-pressed');
    bar.querySelector('[role=status]').textContent = '';
  }
  media(bar, bar.hidden ? null : call);
  return connected;
}

export function initIncomingCallOverlay(state) {
  const renderHeader = headerControls();
  const updateSession = initFamilySession(state);
  const { modal, bar } = callElements();
  bindControls(modal, bar);
  let hidden = false;
  let calling = false;
  const refresh = () => renderHeader(hidden, calling);
  commsEvents.addEventListener('family-update', refresh);
  commsEvents.addEventListener('family-badge', refresh);
  commsEvents.addEventListener('call', ({ detail }) => {
    calling = displayCall(modal, bar, detail);
    refresh();
  });
  return route => {
    hidden = Boolean(route?.public) || !state.username || moduleAccess(state.username, 'comms') === 'HIDDEN';
    updateSession(route);
    refresh();
  };
}
