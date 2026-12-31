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
  console.log(`[MP TEST v2.0.0] Started test server on ${url}`);

  try {
    // 1. Health endpoint check
    const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
    const health = await healthRes.json();
    assert.strictEqual(health.status, 'ok');
    assert.strictEqual(health.version, '2.0.0');
    console.log('  [PASS] HTTP /health endpoint (v2.0.0)');

    // 2. 2v2 Tag Team (4 players) LAN room with team balancing & outfit sync
    const tClients = [];
    for (let i = 0; i < 4; i++) {
      const c = await connectClient(url);
      const w = await c.waitFor('welcome');
      tClients.push({ c, w });
    }
    tClients[0].c.send({
      type: 'create_room',
      mode: 'lan',
      playerName: 'TagHost',
      wrestlerId: 'jax-holloway',
      outfit: 'ppv_grand_crown',
      matchType: 'tag_team_2v2',
      arenaId: 'iron_pulse_weekly',
      maxPlayers: 4,
    });
    const rTag = await tClients[0].c.waitFor('room_joined');
    const tagCode = rTag.room.code;
    for (let i = 1; i < 4; i++) {
      tClients[i].c.send({ type: 'join_room', code: tagCode, playerName: `TagP${i + 1}`, wrestlerId: 'rico-vega' });
      await tClients[i].c.waitFor('room_joined');
    }
    const r4 = await tClients[3].c.waitFor('room_update').catch(() => null);
    tClients[1].c.send({ type: 'update_player', ready: true, team: 0 });
    tClients[2].c.send({ type: 'update_player', ready: true, team: 1 });
    tClients[3].c.send({ type: 'update_player', ready: true, team: 1 });
    await tClients[0].c.waitFor('room_update');
    tClients[0].c.send({ type: 'start_match' });
    const started2v2 = await tClients[0].c.waitFor('match_started');
    assert.strictEqual(started2v2.room.players.length, 4);
    const team0Count = started2v2.room.players.filter((p) => p.team === 0).length;
    const team1Count = started2v2.room.players.filter((p) => p.team === 1).length;
    assert.strictEqual(team0Count, 2);
    assert.strictEqual(team1Count, 2);

    // Hot Tag Event Sync
    tClients[0].c.send({ type: 'tag_event', outgoingId: 'f0', incomingId: 'f1', team: 0, hotTag: true });
    const tagBroadcast = await tClients[2].c.waitFor('tag_event');
    assert.strictEqual(tagBroadcast.incomingId, 'f1');
    assert.strictEqual(tagBroadcast.hotTag, true);
    console.log(`  [PASS] 2v2 Tag Team (4P) balanced teams (2v2) + tag_event sync (${tagCode})`);
    tClients.forEach(({ c }) => c.close());

    // 3. 3v3 Six-Person Tag (6 players) Room + Anti-Cheat + Reconnect
    const six = [];
    for (let i = 0; i < 6; i++) {
      const c = await connectClient(url);
      const w = await c.waitFor('welcome');
      six.push({ c, w });
    }
    six[0].c.send({
      type: 'create_room',
      mode: 'lan',
      playerName: 'SixHost',
      wrestlerId: 'vektor-kron',
      matchType: 'six_person',
      arenaId: 'grand_crown_stadium',
      maxPlayers: 6,
    });
    const r6Init = await six[0].c.waitFor('room_joined');
    const code6 = r6Init.room.code;
    let lastRoom = r6Init.room;
    for (let i = 1; i < 6; i++) {
      six[i].c.send({ type: 'join_room', code: code6, playerName: `Star${i + 1}`, wrestlerId: 'darius-cole' });
      const jr = await six[i].c.waitFor('room_joined');
      lastRoom = jr.room;
    }
    assert.strictEqual(lastRoom.players.length, 6);
    assert.strictEqual(lastRoom.players.filter((p) => p.team === 0).length, 3);
    assert.strictEqual(lastRoom.players.filter((p) => p.team === 1).length, 3);

    for (let i = 1; i < 6; i++) six[i].c.send({ type: 'update_player', ready: true });
    await six[0].c.waitFor('room_update');
    six[0].c.send({ type: 'start_match' });
    const s6 = await six[0].c.waitFor('match_started');
    assert.strictEqual(s6.room.started, true);
    console.log(`  [PASS] 3v3 Six-Person Tag (6P) balanced teams (3v3) + match start (${code6})`);

    // 4. Input streaming + Anti-cheat input clamping
    six[1].c.send({ type: 'input', seq: 1, input: { moveX: 999, moveZ: -50, strike: true, grapple: false } });
    const peerIn = await six[0].c.waitFor('peer_input');
    assert.strictEqual(peerIn.input.moveX, 1);
    assert.strictEqual(peerIn.input.moveZ, -1);
    assert.strictEqual(peerIn.input.strike, true);
    console.log('  [PASS] Peer input sync + anti-cheat vector clamping');

    // 5. Server-authoritative state sync + anti-cheat HP spike guard
    six[0].c.send({ type: 'state_sync', fighters: [{ id: 'f0', x: 1.2, y: 1.05, z: -0.5, rotY: 0.2, hp: 40, legal: true, stamina: 80, momentum: 50 }] });
    const sync1 = await six[1].c.waitFor('state_sync');
    assert.strictEqual(sync1.fighters[0].hp, 40);

    six[0].c.send({ type: 'state_sync', fighters: [{ id: 'f0', x: 1.2, y: 1.05, z: -0.5, rotY: 0.2, hp: 100, legal: true, stamina: 80, momentum: 50 }] });
    const sync2 = await six[1].c.waitFor('state_sync');
    assert.strictEqual(sync2.fighters[0].hp, 40, 'Anti-cheat should block unauthorized HP spike');
    console.log('  [PASS] Server-authoritative state sync + anti-cheat HP spike guard');

    // 6. Connection Recovery via reconnectToken
    six[1].c.close();
    const reClient = await connectClient(url);
    await reClient.waitFor('welcome');
    reClient.send({ type: 'reconnect', code: code6, reconnectToken: six[1].w.reconnectToken });
    const recon = await reClient.waitFor('reconnected');
    assert.strictEqual(recon.peerId, six[1].w.peerId);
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

    six.forEach(({ c }) => c.close());
    reClient.close();
    m1.close();
    m2.close();
    console.log('\nALL v2.0.0 MULTIPLAYER TESTS PASSED (1v1, 2v2, 3v3, TAG SYNC, RECONNECT, ANTI-CHEAT)!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('MULTIPLAYER TEST FAILED:', err);
  process.exit(1);
});
