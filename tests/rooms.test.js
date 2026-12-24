import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { RoomManager } from '../src/rooms.js';
import { createAppServer } from '../server.js';

test('RoomManager creates room, joins friend by code, and updates seats', () => {
  const rm = new RoomManager({ autoScheduleBots: false });
  const created = rm.createRoom({ hostName: 'Alice' });

  assert.equal(created.roomCode.length, 6);
  assert.equal(created.color, 'red');
  assert.equal(created.room.seats[0].name, 'Alice');

  const joined = rm.joinRoom(created.roomCode.toLowerCase(), { name: 'Bob' });
  assert.equal(joined.roomCode, created.roomCode);
  assert.equal(joined.color, 'green');
  assert.equal(joined.room.seats[1].name, 'Bob');

  // Non-host cannot update seats
  assert.throws(
    () => rm.updateSeat(created.roomCode, joined.playerId, { color: 'yellow', mode: 'ai' }),
    /Only the room host/
  );

  // Host sets yellow to AI and blue to Off
  const updated = rm.updateSeat(created.roomCode, created.playerId, { color: 'yellow', mode: 'ai' });
  assert.equal(updated.seats[2].mode, 'ai');
  const updated2 = rm.updateSeat(created.roomCode, created.playerId, { color: 'blue', mode: 'off' });
  assert.equal(updated2.seats[3].mode, 'off');

  // Starting match includes Alice (red), Bob (green), Bot Yellow (yellow)
  const started = rm.startMatch(created.roomCode, created.playerId);
  assert.equal(started.status, 'PLAYING');
  assert.equal(started.gameState.players.length, 3);
  assert.deepEqual(
    started.gameState.players.map((p) => p.color),
    ['red', 'green', 'yellow']
  );

  // New player cannot join after match started, but Bob can reconnect with his playerId
  assert.throws(() => rm.joinRoom(created.roomCode, { name: 'Charlie' }), /already started/);
  const reconnected = rm.joinRoom(created.roomCode, { playerId: joined.playerId });
  assert.equal(reconnected.color, 'green');
});

test('RoomManager enforces authoritative turn ownership on roll and move', () => {
  const rm = new RoomManager({ autoScheduleBots: false });
  const host = rm.createRoom({ hostName: 'Alice' });
  const friend = rm.joinRoom(host.roomCode, { name: 'Bob' });
  rm.updateSeat(host.roomCode, host.playerId, { color: 'yellow', mode: 'off' });
  rm.updateSeat(host.roomCode, host.playerId, { color: 'blue', mode: 'off' });
  rm.startMatch(host.roomCode, host.playerId);

  // Red (host) goes first — Bob cannot roll
  assert.throws(() => rm.handleRoll(host.roomCode, friend.playerId), /not your turn/);

  // Host rolls a 6 -> enters MOVE phase -> moves token 0 -> gets bonus turn
  const r6 = rm.handleRoll(host.roomCode, host.playerId, 6);
  assert.equal(r6.result.outcome, 'SELECT_MOVE');
  assert.equal(r6.room.gameState.phase, 'MOVE');

  assert.throws(() => rm.handleMove(host.roomCode, friend.playerId, 0), /not your turn/);

  const move = rm.handleMove(host.roomCode, host.playerId, 0);
  assert.equal(move.outcome.bonusTurn, true);
  assert.equal(move.room.gameState.players[0].tokens[0], 0);
});

test('HTTP + SSE server delivers real-time room updates to connected friends', async () => {
  const rm = new RoomManager({ autoScheduleBots: false });
  const server = createAppServer(rm);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Host creates room
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostName: 'HostOne' }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();

    // Open SSE stream for host
    const events = [];
    const ssePromise = new Promise((resolve, reject) => {
      const req = http.get(
        `${baseUrl}/api/rooms/${created.roomCode}/events?playerId=${created.playerId}`,
        (res) => {
          assert.equal(res.statusCode, 200);
          let buf = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            buf += chunk;
            if (buf.includes('event: match_started')) {
              req.destroy();
              resolve(buf);
            }
          });
          res.on('error', reject);
        }
      );
      req.on('error', (err) => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
    });

    // Wait briefly so SSE attaches
    await new Promise((r) => setTimeout(r, 50));

    // Friend joins via HTTP API
    const joinRes = await fetch(`${baseUrl}/api/rooms/${created.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'FriendTwo' }),
    });
    assert.equal(joinRes.status, 200);
    const joined = await joinRes.json();
    assert.equal(joined.color, 'green');

    // Host starts match
    const startRes = await fetch(`${baseUrl}/api/rooms/${created.roomCode}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: created.playerId }),
    });
    assert.equal(startRes.status, 200);

    const ssePayload = await ssePromise;
    events.push(ssePayload);
    assert.ok(ssePayload.includes('event: snapshot'));
    assert.ok(ssePayload.includes('event: room_update'));
    assert.ok(ssePayload.includes('FriendTwo'));
    assert.ok(ssePayload.includes('event: match_started'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
