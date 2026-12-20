/**
 * Browser-side WebRTC for receiving the camera **from smabo-app** (preview).
 *
 * The phone (smabo-app) runs the vision itself and — only while a web client
 * turns preview ON — sends the camera video to that web client. So the web is
 * a pure viewer here: it never sources frames.
 *
 * Signaling (via the server WebSocket):
 *   web → /webrtc/preview {enabled} : ask the phone to start / stop sending
 *   app → /webrtc/preview/offer         : the phone offers its track (handleServerOffer)
 *   web → /webrtc/preview/answer        : our answer
 *   web → /webrtc/preview/ice_candidate : our ICE candidates
 *   (the phone's ICE candidates are bundled in the offer SDP: it waits for gathering)
 *
 * An offer may reach every open smabo-web, so each tab sends a random `peer`
 * id with preview / answer / ICE, and only takes an offer addressed to it (the
 * phone stamps `peer`) and only while its preview is on.
 */

import type { SessionDescriptionMsg } from '../ws/types';

type PublishFn = (topic: string, msg: Record<string, unknown>) => void;
type StreamCb  = (stream: MediaStream | null) => void;

let _pc: RTCPeerConnection | null = null;
let _publish: PublishFn | null = null;
let _onStream: StreamCb | null = null;
let _wanted = false;
const RETRY_MS = 1000;
const OFFER_TIMEOUT_MS = 10000;   // no offer by then → ask again (request lost, server restarting)
let _offerTimer: ReturnType<typeof setTimeout> | null = null;
const PEER = `web-${Math.random().toString(36).slice(2, 10)}`;

export function init(publish: PublishFn, onStream: StreamCb) {
  _publish  = publish;
  _onStream = onStream;
}

/** Turn the server→web video relay on or off. */
export function setPreview(on: boolean) {
  _wanted = on;
  _publish?.('/webrtc/preview', { enabled: on, peer: PEER });
  _clearOfferTimer();
  if (on) {
    _offerTimer = setTimeout(() => {
      _offerTimer = null;
      if (_wanted) setPreview(true);
    }, OFFER_TIMEOUT_MS);
  } else {
    _close();
    _onStream?.(null);
  }
}

/** Server offered the relayed camera track → answer it. */
export async function handleServerOffer(data: SessionDescriptionMsg) {
  if (!_wanted || data.peer !== PEER) return;  // not ours
  _clearOfferTimer();
  _close();

  _pc = new RTCPeerConnection({ iceServers: [] });

  _pc.ontrack = (ev) => {
    _onStream?.(ev.streams[0] ?? null);
  };

  _pc.onicecandidate = (ev) => {
    if (ev.candidate && _publish) {
      _publish('/webrtc/preview/ice_candidate', {
        candidate: ev.candidate.candidate,
        sdp_mid: ev.candidate.sdpMid ?? '',
        sdp_mline_index: ev.candidate.sdpMLineIndex ?? 0,
        peer: PEER,
      });
    }
  };

  const pc = _pc;
  pc.onconnectionstatechange = () => {
    if (pc !== _pc) return;   // superseded by a newer offer
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      _onStream?.(null);
      // The server drops a preview whose connection failed; while ours is still
      // on, ask again (a new app stream is re-offered by the server by itself).
      if (_wanted) setTimeout(() => {
        if (_wanted && pc === _pc) setPreview(true);
      }, RETRY_MS);
    }
  };

  await pc.setRemoteDescription(new RTCSessionDescription({ sdp: data.sdp, type: data.type }));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  if (pc !== _pc) return;

  _publish?.('/webrtc/preview/answer', { type: answer.type, sdp: answer.sdp, peer: PEER });
}

/** Called on server disconnect: drop the peer (store resets previewOn). */
export function close() {
  _wanted = false;
  _clearOfferTimer();
  _close();
  _onStream?.(null);
}

function _clearOfferTimer() {
  if (_offerTimer !== null) clearTimeout(_offerTimer);
  _offerTimer = null;
}

function _close() {
  _pc?.close();
  _pc = null;
}
