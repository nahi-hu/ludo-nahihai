import crypto from 'node:crypto';
import {
  COLORS,
  COLOR_META,
  createInitialState,
  getCurrentPlayer,
  rollDice,
  applyMove,
  chooseBestBotMove,
} from './engine.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Human-like pacing defaults for server-driven bots (in ms)
export const ONLINE_BOT_TIMING = {
  rollSpin: 580,
  thinkMin: 950,
  thinkMax: 1350,
  hopPerStep: 210,
  postSkip: 1050,
  postMove: 550,
};

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  throw new Error('Failed to generate unique room code');
}

function generatePlayerId() {
  return crypto.randomBytes(12).toString('hex');
}

function randomThinkMs(timing) {
  const span = Math.max(0, timing.thinkMax - timing.thinkMin);
  return timing.thinkMin + Math.floor(Math.random() * (span + 1));
}

export class RoomManager {
  constructor(options = {}) {
    this.rooms = new Map();
    this.botTiming = { ...ONLINE_BOT_TIMING, ...(options.botTiming || {}) };
    this.autoScheduleBots = options.autoScheduleBots ?? true;
  }

  normalizeCode(code) {
    return String(code || '').trim().toUpperCase();
  }

  getRoom(code) {
    return this.rooms.get(this.normalizeCode(code)) || null;
  }

  createRoom({ hostName = 'Host' } = {}) {
    const code = generateRoomCode(this.rooms);
    const hostId = generatePlayerId();
    const cleanHostName = String(hostName || 'Host').trim().slice(0, 18) || 'Host';

    const seats = [
      {
        color: 'red',
        mode: 'human', // 'human' | 'ai' | 'off'
        playerId: hostId,
        name: cleanHostName,
        connected: false,
      },
      { color: 'green', mode: 'human', playerId: null, name: 'Open Seat', connected: false },
      { color: 'yellow', mode: 'human', playerId: null, name: 'Open Seat', connected: false },
      { color: 'blue', mode: 'human', playerId: null, name: 'Open Seat', connected: false },
    ];

    const room = {
      code,
      hostId,
      status: 'LOBBY', // 'LOBBY' | 'PLAYING' | 'FINISHED'
      seats,
      options: {
        threeSixesForfeit: true,
      },
      gameState: null,
      clients: new Map(), // playerId -> Set<res>
      botTimer: null,
      busyUntil: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.rooms.set(code, room);
    return { roomCode: code, playerId: hostId, color: 'red', room: this.serializeRoom(room) };
  }

  joinRoom(code, { name = 'Friend', playerId = null } = {}) {
    const room = this.getRoom(code);
    if (!room) {
      throw Object.assign(new Error('Room not found. Check the code and try again.'), { status: 404 });
    }

    room.updatedAt = Date.now();

    // Reconnect existing player
    if (playerId) {
      const existingSeat = room.seats.find((s) => s.playerId === playerId);
      if (existingSeat) {
        return {
          roomCode: room.code,
          playerId,
          color: existingSeat.color,
          room: this.serializeRoom(room),
        };
      }
    }

    if (room.status !== 'LOBBY') {
      throw Object.assign(new Error('This match has already started.'), { status: 409 });
    }

    const openSeat = room.seats.find((s) => s.mode === 'human' && !s.playerId);
    if (!openSeat) {
      throw Object.assign(new Error('Room is full. Ask the host to open another seat.'), { status: 409 });
    }

    const newPlayerId = generatePlayerId();
    const cleanName = String(name || 'Friend').trim().slice(0, 18) || 'Friend';
    openSeat.playerId = newPlayerId;
    openSeat.name = cleanName;

    this.broadcast(room, 'room_update', {
      reason: 'player_joined',
      actorName: cleanName,
      actorColor: openSeat.color,
      room: this.serializeRoom(room),
    });

    return {
      roomCode: room.code,
      playerId: newPlayerId,
      color: openSeat.color,
      room: this.serializeRoom(room),
    };
  }

  updateSeat(code, hostId, { color, mode, name }) {
    const room = this.getRoom(code);
    if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
    if (room.hostId !== hostId) {
      throw Object.assign(new Error('Only the room host can change seats.'), { status: 403 });
    }
    if (room.status !== 'LOBBY') {
      throw Object.assign(new Error('Cannot change seats after match starts.'), { status: 409 });
    }

    const seat = room.seats.find((s) => s.color === color);
    if (!seat) throw Object.assign(new Error('Invalid seat color.'), { status: 400 });

    if (seat.playerId === hostId && mode !== 'human') {
      throw Object.assign(new Error('Host seat must remain human.'), { status: 400 });
    }

    if (mode && ['human', 'ai', 'off'].includes(mode)) {
      if (mode !== 'human' && seat.playerId && seat.playerId !== hostId) {
        // Kick occupant if seat is changed away from human
        seat.playerId = null;
        seat.connected = false;
      }
      seat.mode = mode;
      if (mode === 'human' && !seat.playerId) {
        seat.name = 'Open Seat';
      } else if (mode === 'ai') {
        seat.name = name ? String(name).trim().slice(0, 18) : `Bot ${COLOR_META[color].label}`;
      } else if (mode === 'off') {
        seat.name = 'Disabled';
      }
    } else if (typeof name === 'string' && seat.mode === 'ai') {
      seat.name = name.trim().slice(0, 18) || `Bot ${COLOR_META[color].label}`;
    }

    room.updatedAt = Date.now();
    this.broadcast(room, 'room_update', {
      reason: 'seat_updated',
      room: this.serializeRoom(room),
    });
    return this.serializeRoom(room);
  }

  updateOptions(code, hostId, options = {}) {
    const room = this.getRoom(code);
    if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
    if (room.hostId !== hostId) {
      throw Object.assign(new Error('Only the room host can change options.'), { status: 403 });
    }
    if (typeof options.threeSixesForfeit === 'boolean') {
      room.options.threeSixesForfeit = options.threeSixesForfeit;
    }
    room.updatedAt = Date.now();
    this.broadcast(room, 'room_update', {
      reason: 'options_updated',
      room: this.serializeRoom(room),
    });
    return this.serializeRoom(room);
  }

  leaveRoom(code, playerId) {
    const room = this.getRoom(code);
    if (!room) return null;
    const seat = room.seats.find((s) => s.playerId === playerId);
    if (!seat) return this.serializeRoom(room);

    const leftName = seat.name;
    const leftColor = seat.color;

    if (room.status === 'LOBBY') {
      seat.playerId = null;
      seat.name = 'Open Seat';
      seat.connected = false;

      if (room.hostId === playerId) {
        const nextHuman = room.seats.find((s) => s.mode === 'human' && s.playerId);
        if (nextHuman) {
          room.hostId = nextHuman.playerId;
        } else {
          this.destroyRoom(room.code);
          return null;
        }
      }
    } else {
      seat.connected = false;
    }

    room.updatedAt = Date.now();
    this.broadcast(room, 'room_update', {
      reason: 'player_left',
      actorName: leftName,
      actorColor: leftColor,
      room: this.serializeRoom(room),
    });
    return this.serializeRoom(room);
  }

  startMatch(code, hostId) {
    const room = this.getRoom(code);
    if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
    if (room.hostId !== hostId) {
      throw Object.assign(new Error('Only the room host can start the match.'), { status: 403 });
    }

    const readyConfigs = room.seats
      .filter((s) => s.mode === 'ai' || (s.mode === 'human' && s.playerId))
      .map((s) => ({
        color: s.color,
        name: s.name,
        type: s.mode,
      }));

    if (readyConfigs.length < 2) {
      throw Object.assign(new Error('Need at least 2 players (friends or AI bots) to start.'), { status: 400 });
    }

    clearTimeout(room.botTimer);
    room.status = 'PLAYING';
    room.busyUntil = 0;
    room.gameState = createInitialState(readyConfigs, {
      threeSixesForfeit: room.options.threeSixesForfeit,
      autoMoveSingle: false,
    });
    room.updatedAt = Date.now();

    this.broadcast(room, 'match_started', {
      room: this.serializeRoom(room),
    });

    this.maybeScheduleBot(room, 600);
    return this.serializeRoom(room);
  }

  returnToLobby(code, hostId) {
    const room = this.getRoom(code);
    if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
    if (room.hostId !== hostId) {
      throw Object.assign(new Error('Only the room host can reset to lobby.'), { status: 403 });
    }
    clearTimeout(room.botTimer);
    room.status = 'LOBBY';
    room.gameState = null;
    room.busyUntil = 0;
    room.updatedAt = Date.now();

    this.broadcast(room, 'room_update', {
      reason: 'returned_to_lobby',
      room: this.serializeRoom(room),
    });
    return this.serializeRoom(room);
  }

  handleRoll(code, playerId, forcedValue = null) {
    const room = this.getRoom(code);
    if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
    if (room.status !== 'PLAYING' || !room.gameState) {
      throw Object.assign(new Error('Match is not active.'), { status: 409 });
    }
    if (room.gameState.phase !== 'ROLL') {
      throw Object.assign(new Error('Not in roll phase.'), { status: 409 });
    }

    const current = getCurrentPlayer(room.gameState);
    const seat = room.seats.find((s) => s.color === current.color);
    if (!seat || seat.playerId !== playerId) {
      throw Object.assign(new Error('It is not your turn to roll.'), { status: 403 });
    }

    return this._executeRoll(room, current.color, forcedValue);
  }

  handleMove(code, playerId, tokenIndex) {
    const room = this.getRoom(code);
    if (!room) throw Object.assign(new Error('Room not found.'), { status: 404 });
    if (room.status !== 'PLAYING' || !room.gameState) {
      throw Object.assign(new Error('Match is not active.'), { status: 409 });
    }
    if (room.gameState.phase !== 'MOVE') {
      throw Object.assign(new Error('Not in move phase.'), { status: 409 });
    }

    const current = getCurrentPlayer(room.gameState);
    const seat = room.seats.find((s) => s.color === current.color);
    if (!seat || seat.playerId !== playerId) {
      throw Object.assign(new Error('It is not your turn to move.'), { status: 403 });
    }

    return this._executeMove(room, current.color, Number(tokenIndex));
  }

  _executeRoll(room, actorColor, forcedValue = null) {
    const state = room.gameState;
    const result = rollDice(state, forcedValue);
    room.updatedAt = Date.now();

    const animMs =
      this.botTiming.rollSpin +
      (result.outcome === 'SELECT_MOVE' ? 180 : this.botTiming.postSkip);
    room.busyUntil = Date.now() + animMs;

    this.broadcast(room, 'dice_rolled', {
      actorColor,
      diceValue: result.diceValue,
      outcome: result.outcome,
      legalMoves: result.legalMoves,
      room: this.serializeRoom(room),
    });

    this.maybeScheduleBot(room, animMs);
    return { result, room: this.serializeRoom(room) };
  }

  _executeMove(room, actorColor, tokenIndex) {
    const state = room.gameState;
    const player = getCurrentPlayer(state);
    const fromProgress = player.tokens[tokenIndex];
    const rolledSteps = state.diceValue;

    let outcome;
    try {
      outcome = applyMove(state, tokenIndex);
    } catch (err) {
      throw Object.assign(err, { status: 400 });
    }

    room.updatedAt = Date.now();
    if (outcome.gameOver) {
      room.status = 'FINISHED';
    }

    const steps = outcome.move.spawned ? 1 : Math.max(1, outcome.move.toProgress - fromProgress);
    const hopMs = outcome.move.spawned
      ? 260
      : steps * this.botTiming.hopPerStep + this.botTiming.postMove;

    room.busyUntil = Date.now() + hopMs;

    this.broadcast(room, 'token_moved', {
      actorColor,
      tokenIndex,
      fromProgress,
      toProgress: outcome.move.toProgress,
      rolledSteps,
      move: outcome.move,
      outcome,
      room: this.serializeRoom(room),
    });

    if (!outcome.gameOver) {
      this.maybeScheduleBot(room, hopMs);
    }
    return { outcome, room: this.serializeRoom(room) };
  }

  maybeScheduleBot(room, minWaitMs = 0) {
    if (!this.autoScheduleBots) return;
    clearTimeout(room.botTimer);
    if (room.status !== 'PLAYING' || !room.gameState || room.gameState.phase === 'GAME_OVER') {
      return;
    }

    const current = getCurrentPlayer(room.gameState);
    if (!current || current.type !== 'ai') return;

    const delay = minWaitMs + randomThinkMs(this.botTiming);
    room.botTimer = setTimeout(() => {
      if (room.status !== 'PLAYING' || !room.gameState || room.gameState.phase === 'GAME_OVER') {
        return;
      }
      const active = getCurrentPlayer(room.gameState);
      if (!active || active.type !== 'ai') return;

      if (room.gameState.phase === 'ROLL') {
        this._executeRoll(room, active.color);
      } else if (room.gameState.phase === 'MOVE') {
        const best = chooseBestBotMove(room.gameState);
        if (best) {
          this._executeMove(room, active.color, best.tokenIndex);
        }
      }
    }, delay);
  }

  attachClient(code, playerId, res) {
    const room = this.getRoom(code);
    if (!room) return false;
    if (!room.clients.has(playerId)) {
      room.clients.set(playerId, new Set());
    }
    room.clients.get(playerId).add(res);

    const seat = room.seats.find((s) => s.playerId === playerId);
    if (seat) {
      seat.connected = true;
      this.broadcast(room, 'room_update', {
        reason: 'presence',
        room: this.serializeRoom(room),
      });
    }
    return true;
  }

  detachClient(code, playerId, res) {
    const room = this.getRoom(code);
    if (!room) return;
    const set = room.clients.get(playerId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        room.clients.delete(playerId);
        const seat = room.seats.find((s) => s.playerId === playerId);
        if (seat) {
          seat.connected = false;
          this.broadcast(room, 'room_update', {
            reason: 'presence',
            room: this.serializeRoom(room),
          });
        }
      }
    }
  }

  broadcast(room, eventName, payload) {
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const [, resSet] of room.clients) {
      for (const res of resSet) {
        try {
          res.write(serialized);
        } catch {
          // Ignore broken pipe; close listener cleans up
        }
      }
    }
  }

  serializeRoom(room) {
    const hostSeat = room.seats.find((s) => s.playerId === room.hostId);
    return {
      code: room.code,
      hostColor: hostSeat ? hostSeat.color : null,
      status: room.status,
      options: { ...room.options },
      seats: room.seats.map((s) => ({
        color: s.color,
        mode: s.mode,
        occupied: Boolean(s.playerId),
        isHost: s.playerId === room.hostId,
        name: s.name,
        connected: s.connected,
      })),
      gameState: room.gameState,
    };
  }

  destroyRoom(code) {
    const room = this.getRoom(code);
    if (!room) return;
    clearTimeout(room.botTimer);
    this.rooms.delete(room.code);
  }

  pruneExpiredRooms(maxIdleMs = 2 * 60 * 60 * 1000) {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (now - room.updatedAt > maxIdleMs && room.clients.size === 0) {
        this.destroyRoom(code);
      }
    }
  }
}
