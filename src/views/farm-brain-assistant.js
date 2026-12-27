import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { canAccess, isManager } from '../core/family-auth.js';
import { askGemini, buildFarmBrainSnapshot, growthLine, patternLine, queryFarmBrain, teachFarmBrain } from '../engine/collyge-farm-brain.js';

const css = `
#farm-brain-launch{position:fixed;z-index:12;right:max(12px,env(safe-area-inset-right));bottom:calc(82px + env(safe-area-inset-bottom));box-shadow:0 6px 20px #0009;
 border:1px solid #f86175;border-radius:28px;background:#92142c;color:#fff;padding:10px 14px;font-size:14px;min-height:44px;font-weight:800}
body:has(dialog[open]) #farm-brain-launch,#farm-brain-launch[hidden],.brain-ui [hidden]{display:none!important}
html:has(.brain-drawer[open]){overflow:hidden}
dialog.brain-drawer{width:min(100%,480px);height:min(92svh,820px);max-width:100%;max-height:96svh;margin:auto 0 0 auto;
 padding:15px 14px max(18px,env(safe-area-inset-bottom));color:#ffeeee;background:#100d12;border:1px solid #652235;border-radius:20px 20px 0 0;
 overscroll-behavior:contain;overflow:auto}
.brain-drawer::backdrop{background:#050407b8}
.brain-ui,.brain-ui form,.brain-col,.brain-box,.brain-lines{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-content:start;min-width:0}
.brain-ui{font:500 14px/1.5 system-ui;overflow-wrap:anywhere;color:#f3e8ef}
.brain-ui .brain-head,.brain-flex{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.brain-head{justify-content:space-between}
.brain-box{border:1px solid #4d2631;background:#19141b;padding:14px;border-radius:16px}
.brain-ui .brain-ask{border-top:3px solid #e03150;background:linear-gradient(145deg,#360f1c,#19151c 65%)}
.brain-ui :is(h2,h3,p,ul,li){margin:0}
.brain-ui h2{font-size:20px}.brain-ui h3{font-size:16px}
.brain-ui small{display:block;color:#d4bac6;font-size:12px}
.brain-ui .brain-caption{color:#ff94a9;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.brain-ui input,.brain-ui textarea{min-width:0;width:100%;max-width:100%;font-size:16px;padding:10px;margin:0;border-radius:9px;background:#100f14;color:#fff;border:1px solid #684251}
.brain-ui button,.brain-ui a{min-height:42px;border-radius:11px;padding:8px 11px;font-size:13px;background:#2c202a;color:#fff;border:1px solid #613442;text-decoration:none;line-height:1.4}
.brain-ui a{display:inline-flex;align-items:center;color:#ffb4c4}
.brain-ui button[type=submit],.brain-ui button[aria-pressed=true]{background:#a11230;border-color:#e64762}
.brain-ui :is(button,a):hover{border-color:#f47790}
.brain-ui details summary{color:#ffd6de;cursor:pointer;padding:6px 0;font-weight:700}
.brain-lines p{font-size:14px;white-space:pre-line;padding:9px 11px;border-radius:9px;background:#100e14;border-left:3px solid #cd3552}
.brain-ui [role=status]{color:#ffc58b}
.brain-ui [role=status]:empty,.brain-ui .brain-lines:empty{display:none}
.brain-ui ul{padding-left:20px}
.brain-ui li+li{margin-top:6px}
.brain-ui [data-reply]{scroll-margin-top:100px}
@media(min-width:850px){.brain-page{grid-template-columns:1.13fr 1fr;align-items:start;gap:16px}.brain-drawer[open]{margin:auto 18px auto auto;border-radius:20px}}
@media print{#farm-brain-launch,.brain-drawer{display:none!important}}
`;

const examples = ['Duke Blueberry cuttings', 'Wave 1 mulch cubic feet', 'Growth', 'Month plan'];

function askBox() {
  return `<section class="brain-box brain-ask">
    <div class="brain-head"><div><small class="brain-caption">AURA-CFO · Local answers</small><h2>Ask COL-BRAIN</h2></div>
      <button type="button" data-mic aria-pressed="false">🎙️ Speak</button></div>
    <form data-ask><label>Farm question<input name="question" maxlength="480" required autocomplete="off" placeholder="Which plants need cuttings?"></label>
    <button type="submit">Ask COL-BRAIN</button></form>
    <div class="brain-flex">${examples.map(q => '<button data-example>' + q + '</button>').join('')}</div>
    <div role="status" data-message></div>
    <section class="brain-col" data-reply hidden><h3></h3><ul></ul><div class="brain-flex"></div></section>
    <details data-deep><summary>✨ Deep Gemini Vision / AI</summary>
      <form data-vision><small>Optional. Sends the question, selected farm facts and your chosen photo to Gemini via the farm service. The family passphrase goes only to that service.</small>
        <label>Plant photo (optional)<input type="file" name="plant" accept="image/*"></label>
        <label>Confirm family passphrase<input name="confirmFamily" type="password" autocomplete="off" required></label>
        <button type="submit">✨ Deep Gemini Vision / AI</button></form></details>
    <div class="brain-lines" data-result></div>
  </section>`;
}

function dashboard() {
  return `<div class="brain-col">
    <section class="brain-box"><small class="brain-caption">Field priorities</small><h2>Today's Top Brain Alerts</h2>
      <div class="brain-lines" data-alerts></div><div class="brain-flex"><a href="#drive-mode">Drive Mode</a><a href="#schedule">Schedule</a></div></section>
    <section class="brain-box"><h2>Learned From Your Dirt</h2><div class="brain-lines" data-learned></div>
      <details data-teach><summary>+ Teach Brain a Farm Lesson</summary>
        <form><label>What worked, where and when?<textarea name="lesson" maxlength="360" required rows="3"></textarea></label>
        <button type="submit">Save farm lesson</button></form></details>
      <div role="status" data-saved></div></section>
  </div>`;
}

function lines(host, texts) {
  host.replaceChildren(...texts.map(text => {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
  }));
}

function insights(root, state) {
  const data = buildFarmBrainSnapshot(state);
  const slow = data.growth.curves.filter(r => r.slow);
  const waiting = data.catalog.reduce((n, c) => n + c.waitingToPlant, 0);
  const alerts = [data.alerts.length + ' ACTION reports · ' + waiting + ' waiting in pots',
    ...data.alerts.slice(0, 3).map(r => r.name + ' · ' + r.issueType + ' · ' + r.date),
    ...slow.slice(0, 3).map(growthLine),
    data.cuttings.length + ' cultivars need cuttings · ' + data.buy.length + ' need purchases',
    queryFarmBrain('month plan', data).bullets.slice(0, 2).join('\n')];
  const learned = [...data.lessons.slice(0, 5).map(r => r.date + ' · ' + r.lesson),
    ...data.growth.curves.slice(0, 4).map(growthLine), ...data.patterns.slice(0, 3).map(patternLine),
    ...data.resolved.slice(0, 3).map(r => r.name + ' · ' + r.issueType + ' · Closed ' + r.closed)];
  lines(root.querySelector('[data-alerts]'), alerts);
  lines(root.querySelector('[data-learned]'), learned.length ? learned : ['Log two growth readings for one plant, close a scout report or teach a farm lesson.']);
}

function answer(root, state, question) {
  const result = queryFarmBrain(question, state);
  const host = root.querySelector('[data-reply]');
  host.hidden = false;
  host.querySelector('h3').textContent = result.title;
  const list = host.querySelector('ul');
  list.replaceChildren(...result.bullets.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  host.querySelector('.brain-flex').replaceChildren(...result.actions.map(action => {
    const link = document.createElement('a');
    link.href = action.href;
    link.textContent = action.label;
    return link;
  }));
  return !result.private;
}

let mic;

function stopMic() {
  const owner = mic;
  if (!owner) return;
  mic = null;
  owner.button.setAttribute('aria-pressed', 'false');
  owner.button.textContent = '🎙️ Speak';
  owner.recognition.abort();
}

function listen(button, submit, status) {
  const active = mic?.button === button;
  stopMic();
  if (active) return;
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    status.textContent = 'Voice is unavailable here. Type a farm question.';
    return;
  }
  const recognition = new Speech();
  const end = () => {
    if (mic?.recognition !== recognition) return;
    mic = null;
    button.textContent = '🎙️ Speak';
    button.setAttribute('aria-pressed', 'false');
  };
  recognition.lang = 'en-US';
  recognition.onresult = event => {
    if (mic?.recognition !== recognition) return;
    submit(event.results[0][0].transcript);
  };
  recognition.onerror = () => {
    if (mic?.recognition !== recognition) return;
    status.textContent = 'Voice input unavailable. Check microphone access or type your question.';
    end();
  };
  recognition.onend = end;
  mic = { button, recognition };
  try {
    recognition.start();
    button.textContent = 'Stop mic';
    button.setAttribute('aria-pressed', 'true');
  } catch (error) {
    end();
    status.textContent = 'Voice input unavailable · ' + error.message;
  }
}

async function photoData(file) {
  if (!file) return '';
  if (!file.type.startsWith('image/') || file.size > 16000000) throw Error('Choose a plant image under 16 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
  } finally {
    bitmap.close();
  }
}

function vision(root, state, submit, signal) {
  const form = root.querySelector('[data-vision]');
  const result = root.querySelector('[data-result]');
  const button = form.querySelector('button');
  const questionInput = root.querySelector('[name=question]');
  form.onsubmit = async event => {
    event.preventDefault();
    const question = questionInput.value.trim();
    const passcode = form.elements.confirmFamily.value;
    form.elements.confirmFamily.value = '';
    if (!question || button.disabled || !submit(question)) return;
    button.disabled = true;
    lines(result, ['Checking deep analysis…']);
    try {
      const base64 = await photoData(form.elements.plant.files[0]);
      const response = await askGemini({ state, question, passcode, base64, signal });
      if (questionInput.value === question) lines(result, [response || 'Deep analysis unavailable. Showing the local answer above.']);
    } catch (error) {
      if (!signal.aborted) lines(result, ['Local answer retained · ' + error.message]);
    } finally {
      button.disabled = false;
    }
  };
}

function bindQuestions(root, state, signal) {
  const input = root.querySelector('[name=question]');
  const status = root.querySelector('[data-message]');
  const button = root.querySelector('[data-mic]');
  const submit = question => {
    stopMic();
    status.textContent = '';
    input.value = question;
    root.querySelector('[data-result]').replaceChildren();
    try {
      if (!question.trim()) throw Error('Enter a farm question.');
      return answer(root, state, question);
    } catch (error) {
      status.textContent = error.message;
      return false;
    }
  };
  root.querySelector('[data-ask]').onsubmit = event => {
    event.preventDefault();
    submit(input.value);
  };
  button.onclick = () => listen(button, submit, status);
  for (const example of root.querySelectorAll('[data-example]')) example.onclick = () => submit(example.textContent);
  signal.addEventListener('abort', () => {
    if (mic?.button === button) stopMic();
    root.querySelector('[data-vision]').reset();
  }, { once: true });
  vision(root, state, submit, signal);
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page brain-ui brain-page';
  root.innerHTML = askBox() + dashboard();
  container.replaceChildren(root);
  const { signal, state } = ctx;
  connectBrain(state);
  bindQuestions(root, state, signal);
  const form = root.querySelector('[data-teach] form');
  const saved = root.querySelector('[data-saved]');
  const refresh = () => {
    if (!getSnapshot() || signal.aborted) return;
    try {
      insights(root, state);
    } catch (error) {
      saved.textContent = error.message;
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    try {
      teachFarmBrain(state, form.elements.lesson.value);
      form.reset();
      saved.textContent = 'Lesson saved on this device.';
    } catch (error) {
      saved.textContent = error.message;
    }
  };
  if (!isManager(state.username) || state.preview) {
    form.querySelector('button').disabled = true;
    form.append('Sign in as a farm manager to save lessons.');
  }
  refresh();
  signal.addEventListener('abort', subscribe(refresh), { once: true });
}

let session;
let updateLauncher;

export function connectBrain(state) {
  session = state;
  updateLauncher?.();
}

function openDrawer(state) {
  stopMic();
  const dialog = document.createElement('dialog');
  dialog.className = 'brain-drawer';
  dialog.setAttribute('aria-label', 'COL-BRAIN');
  dialog.innerHTML = `<div class="brain-ui">
    <div class="brain-head"><a href="#farm-brain">🧠 Learning hub</a><button aria-label="Close Brain">✕</button></div>
    ${askBox()}</div>`;
  const controller = new AbortController();
  const close = () => dialog.close();
  dialog.querySelector('button').onclick = close;
  dialog.addEventListener('click', event => {
    if (event.target.closest('a')) close();
  });
  dialog.onclose = () => {
    controller.abort();
    dialog.remove();
  };
  window.addEventListener('hashchange', close, { signal: controller.signal });
  bindQuestions(dialog, state, controller.signal);
  document.body.append(dialog);
  dialog.showModal();
}

function installLauncher() {
  if (document.getElementById('farm-brain-launch')) return;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const button = document.createElement('button');
  button.id = 'farm-brain-launch';
  button.textContent = '🧠 Brain';
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = () => {
    if (!session) location.hash = 'farm-brain';
    else openDrawer(session);
  };
  updateLauncher = () => {
    if (!getSnapshot()) session = null;
    const restricted = /^#(shop|manual|household)/.test(location.hash);
    const allowed = !session?.username || session.preview || canAccess(session.username, 'view_agronomy');
    button.hidden = restricted || !getSnapshot() || !allowed;
    if (button.hidden) document.querySelector('.brain-drawer[open]')?.close();
  };
  document.body.append(button);
  subscribe(updateLauncher);
  window.addEventListener('hashchange', updateLauncher);
  window.addEventListener('pagehide', stopMic);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopMic();
  });
  updateLauncher();
}

if (typeof document !== 'undefined') {
  if (document.body) installLauncher();
  else document.addEventListener('DOMContentLoaded', installLauncher, { once: true });
}
