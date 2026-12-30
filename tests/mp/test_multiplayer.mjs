import assert from 'assert';
import WebSocket from 'ws';
import { createMultiplayerServer } from '../../server/src/index.mjs';

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString('utf8'));
      if (waiters.length > 0) {
        const idx = waiters.findIndex((w) => !w.type || w.type === msg.type);
        if (idx >= 0) {
          const w = waiters.splice(idx, 1)[0];
          clearTimeout(w.timer);
          w.resolve(msg);
          return;
        }
      }
      queue.push(msg);
    });

    ws.on('open', () => {
      resolve({
        ws,
        send: (obj) => ws.send(JSON.stringify(obj)),
        waitFor: (type, timeoutMs = 4000) => {
          const idx = queue.findIndex((m) => !type || m.type === type);
          if (idx >= 0) return Promise.resolve(queue.splice(idx, 1)[0]);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error(`Timeout waiting for ${type}`)), timeoutMs);
            waiters.push({ type, resolve: res, timer });
          });
        },
        close: () => ws.close(),
      });
    });
    ws.on('error', reject);
  });
}

async function run() {
  const { server, port } = await createMultiplayerServer(0);
  const url = `ws://127.0.0.1:${port}`;
  console.log(`[MP TEST] Started test server on ${url}`);

  try {
    // 1. Health endpoint check
    const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
    const health = await healthRes.json();
    assert.strictEqual(health.status, 'ok');
    console.log('  [PASS] HTTP /health endpoint');

    // 2. Host creates Private Online Room & 2 Guests join (3-player session)
    const c1 = await connectClient(url);
    const w1 = await c1.waitFor('welcome');
    c1.send({ type: 'create_room', mode: 'online', playerName: 'SardarHost', wrestlerId: 'vektor-kron', matchType: 'triple_threat' });
    const r1 = await c1.waitFor('room_joined');
    const code = r1.room.code;
    assert.strictEqual(code.length, 6);
    console.log(`  [PASS] Created private room ${code}`);

    const c2 = await connectClient(url);
    const w2 = await c2.waitFor('welcome');
    c2.send({ type: 'join_room', code, playerName: 'RivalTwo', wrestlerId: 'marcus-vance' });
    const r2 = await c2.waitFor('room_joined');
    assert.strictEqual(r2.room.players.length, 2);

    const c3 = await connectClient(url);
    await c3.waitFor('welcome');
    c3.send({ type: 'join_room', code, playerName: 'RivalThree', wrestlerId: 'valeria-sterling' });
    const r3 = await c3.waitFor('room_joined');
    assert.strictEqual(r3.room.players.length, 3);
    console.log('  [PASS] 3 players joined private room via code');

    // 3. Ready system & Start Match synchronization
    c2.send({ type: 'update_player', ready: true });
    c3.send({ type: 'update_player', ready: true });
    await c1.waitFor('room_update');
    c1.send({ type: 'start_match' });
    const s1 = await c1.waitFor('match_started');
    const s2 = await c2.waitFor('match_started');
    assert.strictEqual(s1.room.started, true);
    assert.strictEqual(s2.room.code, code);
    console.log('  [PASS] Ready toggle + synchronized match start');

    // 4. Input streaming + Anti-cheat input clamping
    c2.send({ type: 'input', seq: 1, input: { moveX: 999, moveZ: -50, strike: true, grapple: false } });
    const peerIn = await c1.waitFor('peer_input');
    assert.strictEqual(peerIn.input.moveX, 1);
    assert.strictEqual(peerIn.input.moveZ, -1);
    assert.strictEqual(peerIn.input.strike, true);
    console.log('  [PASS] Peer input sync + anti-cheat vector clamping');

    // 5. Server-authoritative state sync + anti-cheat HP jump rejection
    c1.send({ type: 'state_sync', fighters: [{ id: 'f0', x: 1.2, y: 1.05, z: -0.5, rotY: 0.2, hp: 40, stamina: 80, momentum: 50 }] });
    const sync1 = await c2.waitFor('state_sync');
    assert.strictEqual(sync1.fighters[0].hp, 40);

    // Attempt cheat full-heal jump 40 -> 100
    c1.send({ type: 'state_sync', fighters: [{ id: 'f0', x: 1.2, y: 1.05, z: -0.5, rotY: 0.2, hp: 100, stamina: 80, momentum: 50 }] });
    const sync2 = await c2.waitFor('state_sync');
    assert.strictEqual(sync2.fighters[0].hp, 40, 'Anti-cheat should block unauthorized HP spike');
    console.log('  [PASS] Server-authoritative state sync + anti-cheat HP spike guard');

    // 6. Connection Recovery via reconnectToken
    c2.close();
    const c2Re = await connectClient(url);
    await c2Re.waitFor('welcome');
    c2Re.send({ type: 'reconnect', code, reconnectToken: w2.reconnectToken });
    const recon = await c2Re.waitFor('reconnected');
    assert.strictEqual(recon.peerId, w2.peerId);
    console.log('  [PASS] Session reconnect & state recovery via reconnectToken');

    // 7. Quick Matchmaking pairing
    const m1 = await connectClient(url);
    await m1.waitFor('welcome');
    m1.send({ type: 'quick_match', playerName: 'QuickA', wrestlerId: 'zane-morales' });
    await m1.waitFor('matchmaking_waiting');
    const m2 = await connectClient(url);
    await m2.waitFor('welcome');
    m2.send({ type: 'quick_match', playerName: 'QuickB', wrestlerId: 'sora-hayashi' });
    const paired = await m1.waitFor('room_joined');
    assert.strictEqual(paired.room.players.length, 2);
    console.log(`  [PASS] Quick Matchmaking paired 2 players into room ${paired.room.code}`);

    c1.close();
    c2Re.close();
    c3.close();
    m1.close();
    m2.close();
    console.log('\nALL MULTIPLAYER TESTS PASSED!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('MULTIPLAYER TEST FAILED:', err);
  process.exit(1);
});
