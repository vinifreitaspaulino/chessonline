/**
 * P2P WebRTC Network Layer powered by Trystero (Nostr strategy).
 * Handles room creation/joining, strict 2-player limit, heartbeat RTT,
 * silent disconnect detection, and ICE LAN/WAN diagnostics.
 */

import { joinRoom as trysteroJoinRoom } from 'trystero/nostr';
import { CONFIG } from '../config.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 4) {
  let code = '';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

export class NetworkManager {
  constructor() {
    this.room = null;
    this.roomCode = null;
    this.role = null; // 'host' | 'guest'
    this.peerId = null;
    this.connected = false;
    this.pingMs = null;
    this.iceType = '--';

    this.senders = {};
    this.listeners = new Map();
    this.heartbeatTimer = null;
    this.lastPongAt = 0;
    this.joinTimeoutTimer = null;
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.listeners.get(event)?.delete(handler);
  }

  _emit(event, payload) {
    const handlers = this.listeners.get(event);
    if (!handlers) return;
    for (const fn of handlers) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[Network] listener(${event}) error:`, err);
      }
    }
  }

  createRoom(nickname) {
    const code = generateRoomCode(4);
    this._connect(code, 'host', nickname);
    return code;
  }

  joinRoom(rawCode, nickname) {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 4) {
      throw new Error('Código inválido. Digite 4 caracteres.');
    }
    this._connect(code, 'guest', nickname);
    return code;
  }

  _connect(code, role, nickname) {
    this.leaveRoom();

    this.roomCode = code;
    this.role = role;
    this.peerId = null;
    this.connected = false;
    this.pingMs = null;
    this.iceType = '--';

    const roomNamespace = `room_${code}`;
    const rtcConfig = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
    };

    this.room = trysteroJoinRoom({ appId: CONFIG.APP_ID, rtcConfig }, roomNamespace);

    // Setup 6 named channels per Section 8 contract (wire IDs <= 12 bytes for Trystero)
    const channelWireMap = {
      handshake: 'handshake',
      chess_move: 'chess_move',
      duel_lifecycle: 'duel_life',
      duel_state: 'duel_state',
      duel_event: 'duel_event',
      match_control: 'match_ctrl',
    };

    for (const [ch, wireId] of Object.entries(channelWireMap)) {
      const [send, receive] = this.room.makeAction(wireId);
      this.senders[ch] = send;
      receive((data, fromPeerId) => {
        // Strict 2-player guard: ignore any messages from a 3rd peer
        if (this.peerId && fromPeerId !== this.peerId) {
          return;
        }
        if (!data || typeof data !== 'object') {
          console.warn(`[Network] Malformed payload on ${ch}`);
          return;
        }
        if (ch === 'match_control') {
          this._handleInternalControl(data, fromPeerId);
        }
        this._emit(ch, data);
      });
    }

    this.room.onPeerJoin((incomingPeerId) => {
      // Room already full -> reject 3rd peer
      if (this.peerId && this.peerId !== incomingPeerId) {
        try {
          this.senders.match_control({ type: 'ROOM_FULL' }, incomingPeerId);
        } catch {
          // ignore
        }
        return;
      }

      this.peerId = incomingPeerId;
      this.connected = true;
      this.lastPongAt = performance.now();
      clearTimeout(this.joinTimeoutTimer);

      this.send('handshake', {
        nickname: nickname || 'Jogador',
        protocolVersion: CONFIG.PROTOCOL_VERSION,
        role: this.role,
      });

      this._startHeartbeat();
      this._inspectIceRoute();
      this._emit('peer_connected', { peerId: incomingPeerId, role: this.role });
    });

    this.room.onPeerLeave((leavingPeerId) => {
      if (leavingPeerId !== this.peerId) return;
      this._handleDisconnect('O oponente saiu da sala.');
    });

    // Connection timeout warning for guest or waiting host
    if (role === 'guest') {
      this.joinTimeoutTimer = setTimeout(() => {
        if (!this.connected) {
          this._emit('join_timeout', {
            message: 'Tempo esgotado. Verifique o código da sala ou se sua rede bloqueia conexões P2P.',
          });
        }
      }, CONFIG.JOIN_TIMEOUT_MS);
    }
  }

  _handleInternalControl(data) {
    if (data.type === 'PING' && typeof data.t === 'number') {
      this.send('match_control', { type: 'PONG', t: data.t });
    } else if (data.type === 'PONG' && typeof data.t === 'number') {
      this.lastPongAt = performance.now();
      this.pingMs = Math.max(1, Math.round(performance.now() - data.t));
      this._emit('ping_update', { pingMs: this.pingMs, iceType: this.iceType });
    } else if (data.type === 'ROOM_FULL') {
      this._handleDisconnect('Esta sala já está cheia (máximo 2 jogadores).');
    }
  }

  _startHeartbeat() {
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.connected || !this.peerId) return;
      const elapsed = performance.now() - this.lastPongAt;
      if (elapsed > CONFIG.PEER_TIMEOUT_MS) {
        this._handleDisconnect('Conexão perdida (timeout de resposta).');
        return;
      }
      this.send('match_control', { type: 'PING', t: performance.now() });
      this._inspectIceRoute();
    }, CONFIG.HEARTBEAT_INTERVAL_MS);
  }

  async _inspectIceRoute() {
    try {
      if (!this.room || typeof this.room.getPeers !== 'function') return;
      const peers = this.room.getPeers();
      const pc = peers?.[this.peerId];
      if (!pc || typeof pc.getStats !== 'function') return;
      const stats = await pc.getStats();
      let selectedPair = null;
      const candidates = new Map();
      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && (report.selected || report.state === 'succeeded')) {
          selectedPair = report;
        }
        if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
          candidates.set(report.id, report);
        }
      });
      if (selectedPair) {
        const local = candidates.get(selectedPair.localCandidateId);
        if (local?.candidateType === 'host') {
          this.iceType = 'LAN (host)';
        } else if (local?.candidateType === 'srflx' || local?.candidateType === 'prflx') {
          this.iceType = 'WAN (STUN)';
        } else if (local?.candidateType === 'relay') {
          this.iceType = 'WAN (TURN)';
        }
      }
    } catch {
      // Optional diagnostic only
    }
  }

  _handleDisconnect(reason) {
    if (!this.connected && !this.room) return;
    const wasConnected = this.connected;
    this.connected = false;
    this.peerId = null;
    clearInterval(this.heartbeatTimer);
    clearTimeout(this.joinTimeoutTimer);
    if (wasConnected) {
      this._emit('peer_disconnected', { reason });
    }
  }

  send(channel, payload) {
    if (!this.connected || !this.peerId || !this.senders[channel]) return false;
    try {
      this.senders[channel](payload, this.peerId);
      return true;
    } catch (err) {
      console.warn(`[Network] Failed to send on ${channel}:`, err);
      return false;
    }
  }

  leaveRoom() {
    clearInterval(this.heartbeatTimer);
    clearTimeout(this.joinTimeoutTimer);
    this.heartbeatTimer = null;
    this.joinTimeoutTimer = null;
    if (this.room) {
      try {
        this.room.leave();
      } catch {
        // ignore
      }
      this.room = null;
    }
    this.senders = {};
    this.peerId = null;
    this.connected = false;
    this.roomCode = null;
    this.role = null;
    this.pingMs = null;
    this.iceType = '--';
  }
}
