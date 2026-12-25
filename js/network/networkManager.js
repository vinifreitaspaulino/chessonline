/**
 * P2P WebRTC Network Layer powered by Trystero (Nostr strategy).
 * Handles room creation/joining, deterministic relay list so both peers
 * always meet on the same relays, strict 2-player limit, heartbeat RTT,
 * silent disconnect detection, and explicit mobile diagnostics.
 */

import { joinRoom as trysteroJoinRoom, getRelaySockets, selfId } from 'trystero/nostr';
import { CONFIG } from '../config.js';
import { debugConsole } from '../core/debugConsole.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Curated public Nostr relays verified fast & reliable (without aggressive rate limits)
const RELIABLE_NOSTR_RELAYS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://nostr.mom',
];

const WS_STATE_NAMES = {
  0: 'CONNECTING',
  1: 'OPEN',
  2: 'CLOSING',
  3: 'CLOSED',
};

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
    this.diagTimer = null;
    this._lastRelaySnapshot = '';
    this._watchedPcs = new WeakSet();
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

  createRoom(nickname, handshakeExtra = {}) {
    const code = generateRoomCode(4);
    this._connect(code, 'host', nickname, handshakeExtra);
    return code;
  }

  joinRoom(rawCode, nickname, handshakeExtra = {}) {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 4) {
      throw new Error('Código inválido. Digite 4 caracteres.');
    }
    this._connect(code, 'guest', nickname, handshakeExtra);
    return code;
  }

  _connect(code, role, nickname, handshakeExtra = {}) {
    this.leaveRoom();

    this.roomCode = code;
    this.role = role;
    this.peerId = null;
    this.connected = false;
    this.pingMs = null;
    this.iceType = '--';
    this._lastRelaySnapshot = '';

    const roomNamespace = `room_${code}`;
    // STUN for direct LAN/WAN + public OpenRelay TURN fallback for mobile 4G/5G CGNAT
    const rtcConfig = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'stun:openrelay.metered.ca:80' },
        {
          urls: 'turn:openrelay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
        {
          urls: 'turn:openrelay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
        {
          urls: 'turn:openrelay.metered.ca:443?transport=tcp',
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
        {
          urls: 'turns:openrelay.metered.ca:443?transport=tcp',
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
      ],
    };

    debugConsole.log(
      'P2P',
      `Iniciando sala "${code}" como ${role.toUpperCase()} | selfId=${String(selfId).slice(0, 8)}`,
      'info'
    );
    debugConsole.log(
      'P2P',
      `Conectando a ${RELIABLE_NOSTR_RELAYS.length} relays Nostr compartilhados...`,
      'info'
    );

    this.room = trysteroJoinRoom(
      {
        appId: CONFIG.APP_ID,
        rtcConfig,
        relayUrls: RELIABLE_NOSTR_RELAYS,
        relayRedundancy: RELIABLE_NOSTR_RELAYS.length,
      },
      roomNamespace
    );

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
        if (this.peerId && fromPeerId !== this.peerId) {
          return;
        }
        if (!data || typeof data !== 'object') {
          debugConsole.log('P2P', `Payload inválido em ${ch}`, 'warn');
          return;
        }
        if (ch === 'match_control') {
          this._handleInternalControl(data, fromPeerId);
        }
        this._emit(ch, data);
      });
    }

    this.room.onPeerJoin((incomingPeerId) => {
      debugConsole.log('P2P', `Peer entrou: ${String(incomingPeerId).slice(0, 10)}`, 'ok');

      if (this.peerId && this.peerId !== incomingPeerId) {
        debugConsole.log('P2P', 'Sala já cheia (2/2). Recusando 3º peer.', 'warn');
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
        ...handshakeExtra,
      });

      this._startHeartbeat();
      this._inspectIceRoute();
      this._emit('peer_connected', { peerId: incomingPeerId, role: this.role });
    });

    this.room.onPeerLeave((leavingPeerId) => {
      debugConsole.log('P2P', `Peer saiu: ${String(leavingPeerId).slice(0, 10)}`, 'warn');
      if (leavingPeerId !== this.peerId) return;
      this._handleDisconnect('O oponente saiu da sala.');
    });

    // Live diagnostics for relays & RTCPeerConnections (crucial for mobile debugging)
    this._startDiagnostics();

    if (role === 'guest') {
      this.joinTimeoutTimer = setTimeout(() => {
        if (!this.connected) {
          const diag = this._buildTimeoutDiagnosis();
          debugConsole.log('TIMEOUT', diag, 'error');
          this._emit('join_timeout', {
            message: `Tempo esgotado. ${diag}`,
          });
        }
      }, CONFIG.JOIN_TIMEOUT_MS);
    }
  }

  _startDiagnostics() {
    clearInterval(this.diagTimer);
    const pollDiag = () => {
      if (!this.room) return;

      // 1. Inspect Nostr relay WebSocket states
      try {
        const sockets = getRelaySockets?.() || {};
        const entries = Object.entries(sockets);
        const openList = [];
        const closedList = [];
        const connectingList = [];

        for (const [url, ws] of entries) {
          const host = url.replace(/^wss?:\/\//, '');
          const st = ws?.readyState;
          if (st === 1) openList.push(host);
          else if (st === 0) connectingList.push(host);
          else closedList.push(`${host}(${WS_STATE_NAMES[st] || st})`);
        }

        const snapshot = `O:${openList.length}|C:${connectingList.length}|X:${closedList.length}`;
        if (snapshot !== this._lastRelaySnapshot) {
          this._lastRelaySnapshot = snapshot;
          debugConsole.log(
            'RELAY',
            `Abertos: ${openList.length}/${entries.length} [${openList.join(', ') || 'nenhum'}]${closedList.length ? ` | Fechados: ${closedList.join(', ')}` : ''}`,
            openList.length > 0 ? 'ok' : 'warn'
          );
        }
      } catch (err) {
        debugConsole.log('RELAY', `Erro ao ler sockets: ${err.message}`, 'warn');
      }

      // 2. Attach ICE/connection state listeners to any active RTCPeerConnections
      try {
        const peers = this.room.getPeers?.() || {};
        for (const [pid, pc] of Object.entries(peers)) {
          if (!pc || this._watchedPcs.has(pc)) continue;
          this._watchedPcs.add(pc);
          const shortId = String(pid).slice(0, 8);
          debugConsole.log(
            'RTC',
            `RTCPeerConnection criado para ${shortId} (ice=${pc.iceConnectionState}, sig=${pc.signalingState})`,
            'info'
          );
          pc.addEventListener('iceconnectionstatechange', () => {
            const lvl = pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected'
              ? 'error'
              : pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed'
                ? 'ok'
                : 'info';
            debugConsole.log('ICE', `Peer ${shortId} iceState -> ${pc.iceConnectionState}`, lvl);
          });
          pc.addEventListener('connectionstatechange', () => {
            const lvl = pc.connectionState === 'failed' ? 'error' : pc.connectionState === 'connected' ? 'ok' : 'info';
            debugConsole.log('RTC', `Peer ${shortId} connState -> ${pc.connectionState}`, lvl);
          });
          pc.addEventListener('icegatheringstatechange', () => {
            debugConsole.log('ICE', `Peer ${shortId} gathering -> ${pc.iceGatheringState}`, 'info');
          });
          pc.addEventListener('icecandidateerror', (ev) => {
            debugConsole.log('ICE_ERR', `Erro STUN/ICE ${ev.errorCode || ''}: ${ev.errorText || ev.url || ''}`, 'warn');
          });
        }
      } catch {
        // ignore
      }
    };

    pollDiag();
    this.diagTimer = setInterval(pollDiag, 2000);
  }

  _buildTimeoutDiagnosis() {
    try {
      const sockets = getRelaySockets?.() || {};
      const all = Object.values(sockets);
      const openCount = all.filter((ws) => ws?.readyState === 1).length;
      const peers = this.room?.getPeers?.() || {};
      const peerEntries = Object.entries(peers);

      if (openCount === 0) {
        return 'Nenhum relay WebSocket abriu (0 relays). Sua rede/operadora pode estar bloqueando WebSockets ou os relays estão inacessíveis.';
      }
      if (peerEntries.length === 0) {
        return `${openCount} relay(s) aberto(s), mas nenhum oponente foi encontrado na sala "${this.roomCode}". Verifique se o outro celular está aberto na mesma sala.`;
      }
      const states = peerEntries.map(([, pc]) => pc.iceConnectionState).join(', ');
      return `Oponente encontrado nos relays, mas WebRTC ICE travou em [${states}]. Rede 4G/CGNAT restrito pode bloquear P2P direto sem servidor TURN.`;
    } catch {
      return 'Verifique o código da sala ou se sua rede bloqueia conexões P2P.';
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
        const prev = this.iceType;
        if (local?.candidateType === 'host') {
          this.iceType = 'LAN (host)';
        } else if (local?.candidateType === 'srflx' || local?.candidateType === 'prflx') {
          this.iceType = 'WAN (STUN)';
        } else if (local?.candidateType === 'relay') {
          this.iceType = 'WAN (TURN)';
        }
        if (this.iceType !== prev && this.iceType !== '--') {
          debugConsole.log('ICE', `Rota selecionada: ${this.iceType}`, 'ok');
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
      debugConsole.log('P2P', `Desconectado: ${reason}`, 'error');
      this._emit('peer_disconnected', { reason });
    }
  }

  send(channel, payload) {
    if (!this.connected || !this.peerId || !this.senders[channel]) return false;
    try {
      this.senders[channel](payload, this.peerId);
      return true;
    } catch (err) {
      debugConsole.log('P2P', `Falha ao enviar em ${channel}: ${err.message}`, 'warn');
      return false;
    }
  }

  leaveRoom() {
    clearInterval(this.heartbeatTimer);
    clearTimeout(this.joinTimeoutTimer);
    clearInterval(this.diagTimer);
    this.heartbeatTimer = null;
    this.joinTimeoutTimer = null;
    this.diagTimer = null;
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
