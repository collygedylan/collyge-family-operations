import { normalizeUsername, requireWrite, validateEndpoint } from '../core/family-auth.js';

export const commsEvents = new EventTarget();
let credentials;
let poller;
let microphone;
let recording;
let callSetup = false;
let audioContext;

function notify(type, detail) {
  commsEvents.dispatchEvent(new CustomEvent(type, { detail }));
}

// The host supplies its existing login on demand. Never persist a second credential.
export function configureFamilyComms(getLogin) {
  if (typeof getLogin !== 'function') throw new Error('login_provider_required');
  resetFamilyComms();
  credentials = getLogin;
}

export function resetFamilyComms() {
  poller?.stop();
  notify('reset');
  credentials = undefined;
  cancelPttRecording();
  microphone?.stop();
  microphone = undefined;
}

export function commsUser() {
  return normalizeUsername(credentials?.()?.username);
}

async function request(action, fields, signal) {
  const login = credentials?.();
  if (!login?.session_token) throw new Error('sign_in_required');
  if (['comms_send_message', 'comms_call_signal', 'comms_upload_ptt'].includes(action)) requireWrite('comms');
  const username = normalizeUsername(login.username);
  const deadline = AbortSignal.timeout(25000);
  const response = await fetch(validateEndpoint(login.url), {
    method: 'POST', redirect: 'follow', cache: 'no-store', referrerPolicy: 'no-referrer',
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...fields, action, username, session_token: login.session_token })
  });
  if (!response.ok) throw new Error('comms_http_' + response.status);
  const result = await response.json();
  if (!result.ok) throw new Error(result.error || 'comms_failed');
  if (!credentials || username !== commsUser()) throw new Error('session_changed');
  return result;
}

export const sendMessage = fields => request('comms_send_message', fields);
export const sendCallSignal = fields => request('comms_call_signal', fields);
export const fetchCommsAudio = audioDriveId => request('comms_fetch_audio', { audioDriveId });
export const watchdogHealth = () => request('watchdog_health', {});

export function setCallSetup(active) {
  if (callSetup === active) return;
  callSetup = active;
  poller?.wake();
}

function interval(failures) {
  const normal = document.hidden ? 15000 : callSetup ? 1200 : 3500;
  return Math.min(60000, normal * 2 ** failures);
}

export function startCommsPoller() {
  if (poller) return poller;
  const owner = commsUser();
  const controller = new AbortController();
  const { signal } = controller;
  let flight, timer, cursor, since, failures = 0;
  async function read() {
    if (owner !== commsUser()) throw new Error('session_changed');
    const delta = await request('comms_poll', { cursor, since }, signal);
    if (signal.aborted) return;
    cursor = delta.cursor;
    since = delta.serverTime;
    failures = 0;
    notify('delta', delta);
    return delta;
  }
  function failed(error) {
    if (signal.aborted) return;
    failures = Math.min(6, failures + 1);
    if (['unauthorized', 'session_changed', 'sign_in_required', 'invalid_member'].includes(error.message)) stop();
    notify('error', error);
  }
  function schedule() {
    flight = undefined;
    if (!signal.aborted) timer = setTimeout(wake, interval(failures));
  }
  function wake() {
    if (signal.aborted || flight) return flight;
    clearTimeout(timer);
    flight = read().catch(failed).finally(schedule);
    return flight;
  }
  function stop() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    poller = undefined;
  }
  document.addEventListener('visibilitychange', wake, { signal });
  window.addEventListener('focus', wake, { signal });
  window.addEventListener('pageshow', wake, { signal });
  window.addEventListener('pagehide', event => {
    cancelPttRecording();
    if (!event.persisted) stop();
  }, { signal });
  poller = { wake, stop };
  wake();
  return poller;
}

// Stop callbacks synchronously revoke tracks and invalidate outstanding permission requests.
export function acquireAudioChannel(ownerKey, stopCallback) {
  if (!['PTT', 'CALL', 'BRAIN'].includes(ownerKey) || typeof stopCallback !== 'function') {
    throw new TypeError('invalid_audio_owner');
  }
  const previous = microphone;
  const lease = { ownerKey, stop: stopCallback };
  microphone = lease;
  try {
    previous?.stop();
  } catch (error) {
    if (microphone === lease) microphone = undefined;
    throw error;
  }
  return () => {
    if (microphone === lease) microphone = undefined;
  };
}

export function releaseStream(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

export function playCommsTone(frequency, seconds, delay = 0) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  audioContext ??= new Context();
  const ctx = audioContext;
  if (ctx.state === 'suspended') ctx.resume().catch(error => notify('error', error));
  const at = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(.001, at);
  gain.gain.linearRampToValueAtTime(.075, at + .012);
  gain.gain.exponentialRampToValueAtTime(.001, at + seconds);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + seconds);
  return () => oscillator.stop();
}

function finishClip(clip) {
  clearTimeout(clip.timer);
  if (clip.recorder?.state === 'recording') clip.recorder.stop();
  releaseStream(clip.stream);
  clip.release?.();
  if (clip.started !== undefined) clip.duration ??= Math.max(1, Math.min(15000, Math.round(performance.now() - clip.started)));
}

export function cancelPttRecording() {
  if (!recording) return;
  const clip = recording;
  recording = undefined;
  clip.cancelled = true;
  finishClip(clip);
}

function recorderFor(stream) {
  const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error('ptt_unsupported');
  return new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 16000 });
}

function record(clip) {
  const recorder = recorderFor(clip.stream);
  const chunks = [];
  clip.recorder = recorder;
  clip.done = new Promise(resolve => {
    recorder.ondataavailable = event => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = event => {
      clip.error = event.error || new Error('ptt_failed');
      finishClip(clip);
      resolve();
    };
    recorder.onstop = () => {
      finishClip(clip);
      resolve(new Blob(chunks, { type: recorder.mimeType }));
    };
  });
  recorder.start();
  clip.started = performance.now();
  clip.timer = setTimeout(() => {
    finishClip(clip);
    notify('ptt-limit');
  }, 15000);
}

export async function startPttRecording() {
  cancelPttRecording();
  const clip = { owner: commsUser() };
  clip.release = acquireAudioChannel('PTT', cancelPttRecording);
  recording = clip;
  try {
    playCommsTone(1120, .09);
    clip.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (clip.cancelled) {
      releaseStream(clip.stream);
      return false;
    }
    record(clip);
    return true;
  } catch (error) {
    if (clip.cancelled) return false;
    if (recording === clip) cancelPttRecording();
    throw error;
  }
}

function encodeAudio(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

export async function stopAndSendPttRecording({ channelId, toUser, blockRef }) {
  const clip = recording;
  if (!clip?.recorder) {
    cancelPttRecording();
    throw new Error('ptt_not_started');
  }
  recording = undefined;
  finishClip(clip);
  playCommsTone(750, .12);
  const blob = await clip.done;
  if (clip.error) throw clip.error;
  if (!blob?.size) throw new Error('empty_audio');
  const base64Audio = await encodeAudio(blob);
  if (clip.owner !== commsUser()) throw new Error('session_changed');
  return request('comms_upload_ptt', {
    channelId, toUser, blockRef, base64Audio, mimeType: blob.type, durationMs: clip.duration
  });
}

export async function pttPlaybackBlob(message) {
  const data = message.audio_inline_b64 || (await fetchCommsAudio(message.audio_drive_id)).base64Audio;
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  return new Blob([bytes], { type: message.mime_type });
}
