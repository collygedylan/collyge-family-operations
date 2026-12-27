import { getSnapshot } from '../core/cfo-data-client.js';
import { normalizeUsername } from '../core/family-auth.js';
import {
  acquireAudioChannel, commsEvents, commsUser, playCommsTone, releaseStream,
  sendCallSignal, setCallSetup, startCommsPoller
} from './family-comms-client.js';

let active;
let queue = Promise.resolve();

function iceServers() {
  const servers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const value = getSnapshot()?.App_Settings?.find(row => row.key === 'cfo_turn_servers_json')?.value;
  if (!value) return servers;
  const extra = typeof value === 'string' ? JSON.parse(value) : value;
  if (!Array.isArray(extra)) throw new Error('invalid_turn_servers');
  for (const server of extra) {
    const urls = [server?.urls].flat();
    if (!urls.length || !urls.every(url => typeof url === 'string' && /^turns?:[^\s]+$/i.test(url))) {
      throw new Error('invalid_turn_servers');
    }
    servers.push({ urls, username: server.username, credential: server.credential });
  }
  return servers;
}

function report(error) {
  commsEvents.dispatchEvent(new CustomEvent('error', { detail: error }));
}

function publish(call, state) {
  call.state = state;
  const { callId, toUser, callMode, incoming, localStream, remoteStream } = call;
  const detail = { callId, toUser, callMode, incoming, state, localStream, remoteStream };
  commsEvents.dispatchEvent(new CustomEvent('call', { detail }));
}

function send(call, signalType, payload = {}) {
  const { callId, toUser, callMode } = call;
  if (call.owner !== commsUser()) throw new Error('session_changed');
  return sendCallSignal({ callId, toUser, callMode, signalType, payload });
}

function silence(call) {
  clearTimeout(call.timeout);
  clearTimeout(call.ringTimer);
  call.tones?.forEach(stop => stop?.());
  call.tones = [];
  if (call.vibrating) navigator.vibrate?.(0);
  call.vibrating = false;
}

function close(call, reason) {
  if (active !== call) return;
  active = undefined;
  silence(call);
  clearTimeout(call.iceTimer);
  clearTimeout(call.disconnectTimer);
  call.stopGathering?.();
  call.peer?.close();
  releaseStream(call.localStream);
  releaseStream(call.remoteStream);
  call.release?.();
  setCallSetup(false);
  publish(call, reason);
}

export async function declineOrHangupCall(reason = 'HANGUP') {
  const call = active;
  if (!call) return;
  const durationMs = call.connected ? Date.now() - call.connected : 0;
  close(call, reason);
  return send(call, 'HANGUP', { reason, durationMs });
}

function fail(call, error) {
  if (call !== active) return;
  declineOrHangupCall('FAILED').catch(report);
  report(error);
}

function ring(call) {
  if (active !== call || call.state !== 'RINGING' || document.hidden) return;
  call.tones = [playCommsTone(620, .38), playCommsTone(780, .38, .43)];
  if (call.incoming && navigator.userActivation?.hasBeenActive !== false) {
    call.vibrating = navigator.vibrate?.([320, 120, 320]);
  }
  call.ringTimer = setTimeout(() => ring(call), 3000);
}

function startRing(call, remaining) {
  publish(call, 'RINGING');
  call.timeout = setTimeout(() => {
    if (active !== call || call.state !== 'RINGING') return;
    if (call.incoming) close(call, 'MISSED');
    else declineOrHangupCall('MISSED').catch(report);
  }, remaining);
  ring(call);
}

function connecting(call) {
  silence(call);
  publish(call, 'CONNECTING');
  call.timeout = setTimeout(() => fail(call, new Error('connection_timeout')), 35000);
}

function connected(call) {
  if (active !== call) return;
  clearTimeout(call.disconnectTimer);
  const state = call.peer.connectionState;
  if (state === 'failed') return fail(call, new Error('connection_failed'));
  if (state === 'disconnected') {
    call.disconnectTimer = setTimeout(() => fail(call, new Error('connection_lost')), 12000);
  }
  if (state !== 'connected') return;
  silence(call);
  call.connected ??= Date.now();
  setCallSetup(false);
  publish(call, 'CONNECTED');
}

function scheduleIce(call) {
  if (active !== call || !call.posted || !call.localIce.length || call.iceTimer || call.sending) return;
  call.iceTimer = setTimeout(async () => {
    call.iceTimer = undefined;
    if (active !== call) return;
    call.sending = true;
    try {
      await send(call, 'ICE_BATCH', call.localIce.splice(0, 24));
    } catch (error) {
      fail(call, error);
    } finally {
      call.sending = false;
      scheduleIce(call);
    }
  }, 250);
}

function gather(call) {
  const peer = call.peer;
  if (peer.iceGatheringState === 'complete') return;
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(deadline);
      peer.removeEventListener('icegatheringstatechange', changed);
      call.stopGathering = undefined;
      resolve();
    };
    const changed = () => {
      if (peer.iceGatheringState === 'complete') finish();
    };
    const deadline = setTimeout(finish, 1800);
    call.stopGathering = finish;
    peer.addEventListener('icegatheringstatechange', changed);
  });
}

async function sendDescription(call, type) {
  const peer = call.peer;
  await peer.setLocalDescription(type === 'OFFER' ? await peer.createOffer() : await peer.createAnswer());
  if (active !== call) return;
  await gather(call);
  if (active !== call) return;
  const description = peer.localDescription.toJSON();
  // Candidates already in the SDP need no second round trip.
  call.localIce = call.localIce.filter(ice => !description.sdp.includes(ice.candidate));
  if (type === 'OFFER') startRing(call, 35000);
  await send(call, type, description);
  call.posted = true;
  scheduleIce(call);
}

function bindPeer(call) {
  const peer = new RTCPeerConnection({ iceServers: iceServers() });
  call.peer = peer;
  call.remoteStream = new MediaStream();
  peer.ontrack = ({ track }) => {
    if (active !== call) return;
    call.remoteStream.addTrack(track);
    publish(call, call.state);
  };
  peer.onicecandidate = ({ candidate }) => {
    if (active !== call || !candidate?.candidate) return;
    call.localIce.push(candidate.toJSON());
    scheduleIce(call);
  };
  peer.onconnectionstatechange = () => connected(call);
  for (const track of call.localStream.getTracks()) peer.addTrack(track, call.localStream);
  publish(call, call.state);
}

async function applyIce(call) {
  if (!call.peer?.remoteDescription || call.applying) return;
  call.applying = true;
  try {
    while (active === call && call.remoteIce.length) {
      await call.peer.addIceCandidate(call.remoteIce.shift());
    }
  } finally {
    call.applying = false;
  }
}

async function openPeer(call) {
  try {
    const preempt = () => declineOrHangupCall('INTERRUPTED').catch(report);
    call.release = acquireAudioChannel('CALL', preempt);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.callMode === 'VIDEO' });
    if (active !== call) return releaseStream(stream);
    call.localStream = stream;
    bindPeer(call);
    if (call.incoming) {
      await call.peer.setRemoteDescription(call.offer);
      await applyIce(call);
    }
    if (active === call) await sendDescription(call, call.incoming ? 'ANSWER' : 'OFFER');
    if (active === call) return call.callId;
  } catch (error) {
    if (active !== call) return;
    fail(call, error);
    throw error;
  }
}

function createCall(callId, toUser, callMode, offer) {
  const owner = commsUser();
  if (owner === toUser || !['AUDIO', 'VOICE', 'VIDEO'].includes(callMode)) throw new Error('invalid_call');
  const call = { callId, owner, toUser, callMode, offer, incoming: Boolean(offer), localIce: [], remoteIce: [] };
  active = call;
  setCallSetup(true);
  return call;
}

export async function startOutgoingCall(toUser, callMode = 'VOICE') {
  if (active) throw new Error('call_in_progress');
  startCommsPoller();
  const call = createCall(crypto.randomUUID(), normalizeUsername(toUser), callMode.toUpperCase());
  publish(call, 'DIALING');
  return openPeer(call);
}

export async function acceptIncomingCall() {
  const call = active;
  if (!call?.incoming || call.state !== 'RINGING') throw new Error('no_incoming_call');
  connecting(call);
  return openPeer(call);
}

function toggle(kind) {
  const tracks = active?.localStream?.getTracks().filter(track => track.kind === kind);
  if (!tracks?.length) throw new Error('track_unavailable');
  const enabled = !tracks[0].enabled;
  for (const track of tracks) track.enabled = enabled;
  return enabled;
}

export const toggleMute = () => !toggle('audio');
export const toggleVideo = () => toggle('video');

function receiveOffer(row, serverTime) {
  const age = Math.max(0, Date.parse(serverTime) - Date.parse(row.created_at));
  if (age >= 35000 || active?.callId === row.call_id) return;
  if (active) {
    sendCallSignal({ callId: row.call_id, callMode: row.call_mode, toUser: row.from_user, signalType: 'BUSY' }).catch(report);
    return;
  }
  const call = createCall(row.call_id, row.from_user, row.call_mode, JSON.parse(row.sdp_or_ice_json));
  startRing(call, 35000 - age);
  send(call, 'RINGING').catch(error => fail(call, error));
}

async function processSignal(row, serverTime) {
  if (row.to_user !== commsUser()) return;
  if (row.signal_type === 'OFFER') return receiveOffer(row, serverTime);
  const call = active;
  if (!call || call.callId !== row.call_id || row.from_user !== call.toUser) return;
  if (['BUSY', 'HANGUP', 'MISSED'].includes(row.signal_type)) return close(call, row.signal_type);
  if (row.signal_type === 'RINGING') return;
  const data = JSON.parse(row.sdp_or_ice_json);
  if (row.signal_type === 'ICE_BATCH') call.remoteIce.push(...data);
  if (row.signal_type === 'ANSWER' && !call.incoming && call.state === 'RINGING') {
    connecting(call);
    await call.peer.setRemoteDescription(data);
  }
  await applyIce(call);
}

export async function handleIncomingSignals({ incomingSignals, serverTime }) {
  const ended = incomingSignals.filter(row => ['BUSY', 'MISSED', 'HANGUP'].includes(row.signal_type));
  for (const row of incomingSignals) {
    if (row.signal_type === 'OFFER' && ended.some(end => end.call_id === row.call_id && end.from_user === row.from_user)) continue;
    try {
      await processSignal(row, serverTime);
    } catch (error) {
      if (active?.callId === row.call_id) fail(active, error);
      else report(error);
    }
  }
}

commsEvents.addEventListener('delta', ({ detail }) => {
  queue = queue.then(() => handleIncomingSignals(detail)).catch(report);
});
commsEvents.addEventListener('reset', () => {
  if (active) close(active, 'RESET');
});
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (active) declineOrHangupCall().catch(report);
  });
  document.addEventListener('visibilitychange', () => {
    if (active?.state !== 'RINGING') return;
    clearTimeout(active.ringTimer);
    if (!document.hidden) ring(active);
  });
}
