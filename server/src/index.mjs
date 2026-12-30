import http from 'http';
import crypto from 'crypto';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);

const rooms = new Map();
const clients = new Map();
const matchQueue = [];

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function sanitizeInput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clamp = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);
  return {
    moveX: clamp(raw.moveX),
    moveZ: clamp(raw.moveZ),
    sprint: Boolean(raw.sprint),
    strike: Boolean(raw.strike),
    heavyStrike: Boolean(raw.heavyStrike),
    grapple: Boolean(raw.grapple),
    reverse: Boolean(raw.reverse),
    finisher: Boolean(raw.finisher),
    pin: Boolean(raw.pin),
    taunt: Boolean(raw.taunt),
    contextAction: Boolean(raw.contextAction),
    switchTarget: Boolean(raw.switchTarget),
  };
}

function serializeRoom(room) {
  return {
    code: room.code,
    mode: room.mode,
    matchType: room.matchType,
    arenaId: room.arenaId,
    hostPeerId: room.hostPeerId,
    started: room.started,
    maxPlayers: room.maxPlayers,
    players: Array.from(room.players.values()).map((p) => ({
      peerId: p.peerId,
      name: p.name,
      wrestlerId: p.wrestlerId,
      team: p.team,
      ready: p.ready,
      connected: p.connected,
    })),
  };
}

function broadcastRoom(room, payload, excludePeerId = null) {
  const msg = JSON.stringify(payload);
  for (const p of room.players.values()) {
    if (p.peerId === excludePeerId) continue;
    const sock = clients.get(p.peerId)?.ws;
    if (sock && sock.readyState === 1) {
      sock.send(msg);
    }
  }
}

export function createMultiplayerServer(port = PORT) {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ status: 'ok', game: 'IRON CROWN: WRESTLING REVOLUTION', rooms: rooms.size, clients: clients.size }));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    const peerId = `peer_${crypto.randomBytes(4).toString('hex')}`;
    const reconnectToken = crypto.randomBytes(8).toString('hex');
    const clientState = {
      ws,
      peerId,
      reconnectToken,
      roomCode: null,
      name: 'Wrestler',
      msgWindowStart: Date.now(),
      msgCount: 0,
    };
    clients.set(peerId, clientState);

    ws.send(JSON.stringify({ type: 'welcome', peerId, reconnectToken }));

    ws.on('message', (buf) => {
      // Anti-cheat rate limiting (max 70 packets/sec)
      const now = Date.now();
      if (now - clientState.msgWindowStart > 1000) {
        clientState.msgWindowStart = now;
        clientState.msgCount = 0;
      }
      clientState.msgCount++;
      if (clientState.msgCount > 70) {
        ws.send(JSON.stringify({ type: 'error', reason: 'rate_limit_exceeded' }));
        return;
      }

      let msg;
      try {
        msg = JSON.parse(buf.toString('utf8'));
      } catch {
        return;
      }

      switch (msg.type) {
        case 'create_room': {
          const code = genCode();
          const room = {
            code,
            mode: msg.mode === 'lan' ? 'lan' : 'online',
            matchType: typeof msg.matchType === 'string' ? msg.matchType : 'one_on_one',
            arenaId: typeof msg.arenaId === 'string' ? msg.arenaId : 'iron_crown_grand',
            hostPeerId: peerId,
            maxPlayers: Math.max(2, Math.min(4, Number(msg.maxPlayers || 4))),
            started: false,
            players: new Map(),
            lastSnapshotHash: '',
            lastStateValidation: new Map(),
          };
          clientState.name = String(msg.playerName || 'Player 1').slice(0, 24);
          clientState.roomCode = code;
          room.players.set(peerId, {
            peerId,
            reconnectToken,
            name: clientState.name,
            wrestlerId: String(msg.wrestlerId || 'vektor-kron'),
            team: 0,
            ready: false,
            connected: true,
          });
          rooms.set(code, room);
          ws.send(JSON.stringify({ type: 'room_joined', room: serializeRoom(room), peerId }));
          break;
        }

        case 'join_room': {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'error', reason: 'room_not_found' }));
            return;
          }
          if (room.players.size >= room.maxPlayers) {
            ws.send(JSON.stringify({ type: 'error', reason: 'room_full' }));
            return;
          }
          if (room.started) {
            ws.send(JSON.stringify({ type: 'error', reason: 'match_already_started' }));
            return;
          }
          clientState.name = String(msg.playerName || `Player ${room.players.size + 1}`).slice(0, 24);
          clientState.roomCode = code;
          room.players.set(peerId, {
            peerId,
            reconnectToken,
            name: clientState.name,
            wrestlerId: String(msg.wrestlerId || 'marcus-vance'),
            team: room.players.size % 2,
            ready: false,
            connected: true,
          });
          ws.send(JSON.stringify({ type: 'room_joined', room: serializeRoom(room), peerId }));
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) }, peerId);
          break;
        }

        case 'reconnect': {
          const code = String(msg.code || '').toUpperCase().trim();
          const tok = String(msg.reconnectToken || '');
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'error', reason: 'room_not_found' }));
            return;
          }
          let matched = null;
          for (const p of room.players.values()) {
            if (p.reconnectToken === tok) {
              matched = p;
              break;
            }
          }
          if (!matched) {
            ws.send(JSON.stringify({ type: 'error', reason: 'invalid_token' }));
            return;
          }
          matched.connected = true;
          clients.delete(peerId);
          clientState.peerId = matched.peerId;
          clientState.roomCode = code;
          clients.set(matched.peerId, clientState);
          ws.send(JSON.stringify({ type: 'reconnected', peerId: matched.peerId, room: serializeRoom(room) }));
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
          break;
        }

        case 'quick_match': {
          clientState.name = String(msg.playerName || 'Contender').slice(0, 24);
          const wrestlerId = String(msg.wrestlerId || 'tariq-al-mansoor');
          if (matchQueue.length > 0) {
            const waiting = matchQueue.shift();
            if (waiting && clients.has(waiting.peerId) && waiting.peerId !== peerId) {
              const code = genCode();
              const room = {
                code,
                mode: 'online',
                matchType: 'one_on_one',
                arenaId: 'iron_crown_grand',
                hostPeerId: waiting.peerId,
                maxPlayers: 2,
                started: false,
                players: new Map(),
                lastStateValidation: new Map(),
              };
              const waitClient = clients.get(waiting.peerId);
              waitClient.roomCode = code;
              clientState.roomCode = code;
              room.players.set(waiting.peerId, {
                peerId: waiting.peerId,
                reconnectToken: waitClient.reconnectToken,
                name: waitClient.name,
                wrestlerId: waiting.wrestlerId,
                team: 0,
                ready: true,
                connected: true,
              });
              room.players.set(peerId, {
                peerId,
                reconnectToken,
                name: clientState.name,
                wrestlerId,
                team: 1,
                ready: true,
                connected: true,
              });
              rooms.set(code, room);
              broadcastRoom(room, { type: 'room_joined', room: serializeRoom(room) });
              return;
            }
          }
          matchQueue.push({ peerId, wrestlerId });
          ws.send(JSON.stringify({ type: 'matchmaking_waiting' }));
          break;
        }

        case 'update_player': {
          const room = rooms.get(clientState.roomCode);
          if (!room) return;
          const p = room.players.get(clientState.peerId);
          if (!p) return;
          if (typeof msg.wrestlerId === 'string') p.wrestlerId = msg.wrestlerId;
          if (typeof msg.ready === 'boolean') p.ready = msg.ready;
          if (typeof msg.team === 'number') p.team = msg.team % 2;
          if (clientState.peerId === room.hostPeerId) {
            if (typeof msg.matchType === 'string') room.matchType = msg.matchType;
            if (typeof msg.arenaId === 'string') room.arenaId = msg.arenaId;
          }
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
          break;
        }

        case 'start_match': {
          const room = rooms.get(clientState.roomCode);
          if (!room || room.hostPeerId !== clientState.peerId) return;
          const allReady = Array.from(room.players.values()).every((p) => p.ready || p.peerId === room.hostPeerId);
          if (room.players.size < 2 || !allReady) {
            ws.send(JSON.stringify({ type: 'error', reason: 'players_not_ready' }));
            return;
          }
          room.started = true;
          broadcastRoom(room, { type: 'match_started', room: serializeRoom(room), serverTime: Date.now() });
          break;
        }

        case 'input': {
          const room = rooms.get(clientState.roomCode);
          if (!room || !room.started) return;
          const clean = sanitizeInput(msg.input);
          if (!clean) return;
          broadcastRoom(room, { type: 'peer_input', peerId: clientState.peerId, input: clean, seq: Number(msg.seq || 0) }, clientState.peerId);
          break;
        }

        case 'state_sync': {
          // Server-authoritative anti-cheat bounds validation on host combat snapshots
          const room = rooms.get(clientState.roomCode);
          if (!room || !room.started || room.hostPeerId !== clientState.peerId) return;
          const fighters = Array.isArray(msg.fighters) ? msg.fighters : [];
          const validated = fighters.map((f) => {
            const hp = Math.max(0, Math.min(200, Number(f.hp ?? 100)));
            const prevHp = room.lastStateValidation.get(f.id);
            // Anti-cheat: reject instantaneous unauthorized full-heal spikes
            const safeHp = prevHp !== undefined && hp > prevHp + 45 ? prevHp : hp;
            room.lastStateValidation.set(f.id, safeHp);
            return {
              id: String(f.id),
              x: Math.max(-12, Math.min(12, Number(f.x ?? 0))),
              y: Math.max(0, Math.min(8, Number(f.y ?? 1.05))),
              z: Math.max(-24, Math.min(12, Number(f.z ?? 0))),
              rotY: Number(f.rotY ?? 0),
              hp: safeHp,
              stamina: Math.max(0, Math.min(100, Number(f.stamina ?? 100))),
              momentum: Math.max(0, Math.min(100, Number(f.momentum ?? 0))),
              state: String(f.state ?? 'idle'),
              animClip: String(f.animClip ?? 'idle'),
            };
          });
          broadcastRoom(room, { type: 'state_sync', fighters: validated, serverTime: Date.now() }, clientState.peerId);
          break;
        }

        case 'leave_room': {
          handleLeave(clientState);
          break;
        }
      }
    });

    ws.on('close', () => {
      const idx = matchQueue.findIndex((q) => q.peerId === clientState.peerId);
      if (idx >= 0) matchQueue.splice(idx, 1);

      const room = rooms.get(clientState.roomCode);
      if (room) {
        const p = room.players.get(clientState.peerId);
        if (p) {
          p.connected = false;
          if (!room.started) {
            room.players.delete(clientState.peerId);
            if (room.players.size === 0) rooms.delete(room.code);
            else {
              if (room.hostPeerId === clientState.peerId) {
                room.hostPeerId = Array.from(room.players.keys())[0];
              }
              broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
            }
          } else {
            broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
          }
        }
      }
      clients.delete(clientState.peerId);
    });
  });

  function handleLeave(clientState) {
    const room = rooms.get(clientState.roomCode);
    clientState.roomCode = null;
    if (!room) return;
    room.players.delete(clientState.peerId);
    if (room.players.size === 0) {
      rooms.delete(room.code);
    } else {
      if (room.hostPeerId === clientState.peerId) {
        room.hostPeerId = Array.from(room.players.keys())[0];
      }
      broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
    }
  }

  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      const addr = server.address();
      resolve({ server, wss, port: typeof addr === 'object' && addr ? addr.port : port });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createMultiplayerServer(PORT).then(({ port }) => {
    console.log(`[IRON CROWN MP SERVER] Listening on ws://0.0.0.0:${port}`);
  });
}
