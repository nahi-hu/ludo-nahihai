// Pure Ludo game engine (ES module, runs in both browser and Node.js)

export const COLORS = ['red', 'green', 'yellow', 'blue'];

export const COLOR_META = {
  red: { label: 'Ruby', startIndex: 0, yardOrigin: [0, 0] },
  green: { label: 'Emerald', startIndex: 13, yardOrigin: [0, 9] },
  yellow: { label: 'Amber', startIndex: 26, yardOrigin: [9, 9] },
  blue: { label: 'Sapphire', startIndex: 39, yardOrigin: [9, 0] },
};

// 52 outer-track coordinates [row, col] on a 15x15 grid, clockwise starting at Red's start (6,1)
export const OUTER_TRACK = [
  // Red arm top (left -> right)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Top arm left (bottom -> top)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // Top turn
  [0, 7], [0, 8],
  // Top arm right (top -> bottom)
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right arm top (left -> right)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // Right turn
  [7, 14], [8, 14],
  // Right arm bottom (right -> left)
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Bottom arm right (top -> bottom)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // Bottom turn
  [14, 7], [14, 6],
  // Bottom arm left (bottom -> top)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left arm bottom (right -> left)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // Left turn
  [7, 0], [6, 0],
];

// Home stretch coordinates (progress 51..55) for each color
export const HOME_STRETCH = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

// Yard slot coordinates (centers in grid units, 0-based cell coords)
export const YARD_SLOTS = {
  red: [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
  green: [[1.5, 10.5], [1.5, 12.5], [3.5, 10.5], [3.5, 12.5]],
  yellow: [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
  blue: [[10.5, 1.5], [10.5, 3.5], [12.5, 1.5], [12.5, 3.5]],
};

// Center home triangle target coordinates (in 15x15 grid coordinates)
export const HOME_TARGET = {
  red: [7, 6.22],
  green: [6.22, 7],
  yellow: [7, 7.78],
  blue: [7.78, 7],
};

// 8 safe track indices (4 start squares + 4 star squares)
export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_ONLY_INDICES = new Set([8, 21, 34, 47]);

export function getOuterTrackIndex(color, progress) {
  if (progress < 0 || progress > 50) return null;
  return (COLOR_META[color].startIndex + progress) % 52;
}

export function getTokenCoords(color, tokenIndex, progress) {
  if (progress < 0) {
    return YARD_SLOTS[color][tokenIndex];
  }
  if (progress <= 50) {
    const idx = getOuterTrackIndex(color, progress);
    return OUTER_TRACK[idx];
  }
  if (progress <= 55) {
    return HOME_STRETCH[color][progress - 51];
  }
  return HOME_TARGET[color];
}

export function createInitialState(playerConfigs, options = {}) {
  // playerConfigs: array of { color, name, type: 'human' | 'ai' | 'off' }
  const activeConfigs = (playerConfigs || [
    { color: 'red', name: 'Player 1', type: 'human' },
    { color: 'green', name: 'Bot Green', type: 'ai' },
    { color: 'yellow', name: 'Bot Yellow', type: 'ai' },
    { color: 'blue', name: 'Bot Blue', type: 'ai' },
  ]).filter((p) => p.type !== 'off');

  if (activeConfigs.length < 2) {
    throw new Error('At least 2 active players are required.');
  }

  const players = activeConfigs.map((cfg) => ({
    color: cfg.color,
    name: cfg.name || COLOR_META[cfg.color].label,
    type: cfg.type,
    tokens: [-1, -1, -1, -1], // -1 = yard, 0..55 = board, 56 = home
    finishedRank: null,
    stats: {
      rolls: 0,
      sixes: 0,
      captures: 0,
      capturedCount: 0,
    },
  }));

  return {
    players,
    turnIndex: 0,
    phase: 'ROLL', // 'ROLL' | 'MOVE' | 'GAME_OVER'
    diceValue: null,
    consecutiveSixes: 0,
    winners: [], // array of colors in finishing order
    options: {
      threeSixesForfeit: options.threeSixesForfeit ?? true,
      autoMoveSingle: options.autoMoveSingle ?? false,
    },
    turnNumber: 1,
    lastEvent: null,
  };
}

export function getCurrentPlayer(state) {
  return state.players[state.turnIndex];
}

export function getActivePlayersRemaining(state) {
  return state.players.filter((p) => p.finishedRank === null);
}

export function isMoveLegal(progress, diceValue) {
  if (diceValue < 1 || diceValue > 6) return false;
  if (progress === 56) return false;
  if (progress === -1) return diceValue === 6;
  return progress + diceValue <= 56;
}

export function getLegalMoves(state, playerIndex = state.turnIndex, diceValue = state.diceValue) {
  if (diceValue == null) return [];
  const player = state.players[playerIndex];
  if (!player || player.finishedRank !== null) return [];

  const moves = [];
  for (let i = 0; i < 4; i++) {
    const fromProgress = player.tokens[i];
    if (!isMoveLegal(fromProgress, diceValue)) continue;
    const toProgress = fromProgress === -1 ? 0 : fromProgress + diceValue;
    const targetTrackIndex = getOuterTrackIndex(player.color, toProgress);
    const captures = findCaptures(state, playerIndex, targetTrackIndex);
    moves.push({
      tokenIndex: i,
      fromProgress,
      toProgress,
      spawned: fromProgress === -1,
      reachedHome: toProgress === 56,
      targetTrackIndex,
      captures,
    });
  }
  return moves;
}

function findCaptures(state, movingPlayerIndex, targetTrackIndex) {
  if (targetTrackIndex === null || SAFE_TRACK_INDICES.has(targetTrackIndex)) {
    return [];
  }
  const captures = [];
  state.players.forEach((p, pIdx) => {
    if (pIdx === movingPlayerIndex || p.finishedRank !== null) return;
    p.tokens.forEach((prog, tIdx) => {
      if (prog >= 0 && prog <= 50) {
        if (getOuterTrackIndex(p.color, prog) === targetTrackIndex) {
          captures.push({ playerIndex: pIdx, color: p.color, tokenIndex: tIdx });
        }
      }
    });
  });
  return captures;
}

export function advanceTurn(state) {
  const remaining = getActivePlayersRemaining(state);
  if (remaining.length <= 1) {
    // Award last remaining player final rank if game ends
    if (remaining.length === 1) {
      const last = remaining[0];
      last.finishedRank = state.winners.length + 1;
      state.winners.push(last.color);
    }
    state.phase = 'GAME_OVER';
    return state;
  }

  let nextIdx = (state.turnIndex + 1) % state.players.length;
  let guard = 0;
  while (state.players[nextIdx].finishedRank !== null && guard < state.players.length) {
    nextIdx = (nextIdx + 1) % state.players.length;
    guard++;
  }
  state.turnIndex = nextIdx;
  state.phase = 'ROLL';
  state.diceValue = null;
  state.consecutiveSixes = 0;
  state.turnNumber += 1;
  return state;
}

export function rollDice(state, forcedValue = null) {
  if (state.phase !== 'ROLL') {
    throw new Error(`Cannot roll in phase ${state.phase}`);
  }
  const value = forcedValue ?? (Math.floor(Math.random() * 6) + 1);
  if (value < 1 || value > 6) {
    throw new Error(`Invalid dice value: ${value}`);
  }

  const player = getCurrentPlayer(state);
  player.stats.rolls += 1;
  if (value === 6) {
    player.stats.sixes += 1;
  }

  state.diceValue = value;
  const nextSixes = value === 6 ? state.consecutiveSixes + 1 : 0;
  state.consecutiveSixes = nextSixes;

  if (state.options.threeSixesForfeit && nextSixes >= 3) {
    const forfeitedPlayer = player.color;
    state.lastEvent = {
      type: 'THREE_SIXES_FORFEIT',
      color: forfeitedPlayer,
      diceValue: value,
    };
    advanceTurn(state);
    return {
      outcome: 'FORFEIT_THREE_SIXES',
      diceValue: value,
      legalMoves: [],
      forfeitedColor: forfeitedPlayer,
    };
  }

  const legalMoves = getLegalMoves(state, state.turnIndex, value);
  if (legalMoves.length === 0) {
    const skippedColor = player.color;
    state.lastEvent = {
      type: 'NO_LEGAL_MOVES',
      color: skippedColor,
      diceValue: value,
    };
    advanceTurn(state);
    return {
      outcome: 'NO_MOVES',
      diceValue: value,
      legalMoves: [],
      skippedColor,
    };
  }

  state.phase = 'MOVE';
  state.lastEvent = {
    type: 'ROLLED',
    color: player.color,
    diceValue: value,
    legalMoves,
  };
  return {
    outcome: 'SELECT_MOVE',
    diceValue: value,
    legalMoves,
  };
}

export function applyMove(state, tokenIndex) {
  if (state.phase !== 'MOVE') {
    throw new Error(`Cannot move in phase ${state.phase}`);
  }
  const legalMoves = getLegalMoves(state);
  const move = legalMoves.find((m) => m.tokenIndex === tokenIndex);
  if (!move) {
    throw new Error(`Illegal move for token ${tokenIndex}`);
  }

  const player = getCurrentPlayer(state);
  player.tokens[tokenIndex] = move.toProgress;

  // Apply captures
  for (const cap of move.captures) {
    const victim = state.players[cap.playerIndex];
    victim.tokens[cap.tokenIndex] = -1;
    victim.stats.capturedCount += 1;
    player.stats.captures += 1;
  }

  // Check if player finished all 4 tokens
  const allHome = player.tokens.every((p) => p === 56);
  let playerFinished = false;
  if (allHome) {
    playerFinished = true;
    player.finishedRank = state.winners.length + 1;
    state.winners.push(player.color);
  }

  const rolledSix = state.diceValue === 6;
  const capturedAny = move.captures.length > 0;
  const reachedHome = move.reachedHome;

  const remaining = getActivePlayersRemaining(state);
  if (remaining.length <= 1) {
    if (remaining.length === 1) {
      const last = remaining[0];
      last.finishedRank = state.winners.length + 1;
      state.winners.push(last.color);
    }
    state.phase = 'GAME_OVER';
    state.lastEvent = {
      type: 'GAME_OVER',
      color: player.color,
      move,
      winners: [...state.winners],
    };
    return {
      move,
      playerFinished,
      bonusTurn: false,
      gameOver: true,
    };
  }

  // Bonus turn on rolling 6, capturing an opponent, or reaching home (if player still has tokens left)
  const bonusTurn = !playerFinished && (rolledSix || capturedAny || reachedHome);

  if (bonusTurn) {
    state.phase = 'ROLL';
    state.diceValue = null;
    if (!rolledSix) {
      state.consecutiveSixes = 0;
    }
  } else {
    advanceTurn(state);
  }

  state.lastEvent = {
    type: 'MOVED',
    color: player.color,
    move,
    bonusTurn,
    playerFinished,
  };

  return {
    move,
    playerFinished,
    bonusTurn,
    gameOver: false,
  };
}

// Heuristic AI move selector
export function chooseBestBotMove(state) {
  const legalMoves = getLegalMoves(state);
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) return legalMoves[0];

  const player = getCurrentPlayer(state);
  const myIndex = state.turnIndex;

  let bestMove = legalMoves[0];
  let bestScore = -Infinity;

  for (const move of legalMoves) {
    let score = 0;

    // 1. Reaching Home is huge
    if (move.reachedHome) score += 120;

    // 2. Capturing an opponent token is huge
    if (move.captures.length > 0) {
      score += 110 * move.captures.length;
    }

    // 3. Spawning from yard gets another piece in play
    if (move.spawned) score += 75;

    // 4. Entering home stretch safely (away from capture forever)
    if (move.fromProgress <= 50 && move.toProgress >= 51 && move.toProgress < 56) {
      score += 65;
    }

    // 5. Landing on a safe square
    if (move.targetTrackIndex !== null && SAFE_TRACK_INDICES.has(move.targetTrackIndex)) {
      score += 40;
    }

    // 6. Leaving a safe square when an opponent is right behind? Slight penalty
    const fromTrack = getOuterTrackIndex(player.color, move.fromProgress);
    if (fromTrack !== null && SAFE_TRACK_INDICES.has(fromTrack)) {
      score -= 10;
    }

    // 7. Danger evaluation: check if destination is within 1..6 steps ahead of an opponent
    if (move.targetTrackIndex !== null && !SAFE_TRACK_INDICES.has(move.targetTrackIndex)) {
      const danger = countThreateningOpponents(state, myIndex, move.targetTrackIndex);
      score -= danger * 32;
    }

    // 8. Escape danger: if current position is threatened by an opponent, reward moving away
    if (fromTrack !== null && !SAFE_TRACK_INDICES.has(fromTrack)) {
      const currentDanger = countThreateningOpponents(state, myIndex, fromTrack);
      score += currentDanger * 28;
    }

    // 9. General forward progress preference (advance lead tokens carefully)
    score += move.toProgress * 0.45;

    // Slight tie-breaker jitter so bots don't feel robotic
    score += Math.random() * 0.5;

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

function countThreateningOpponents(state, myIndex, trackIndex) {
  let threats = 0;
  state.players.forEach((p, idx) => {
    if (idx === myIndex || p.finishedRank !== null) return;
    p.tokens.forEach((prog) => {
      if (prog < 0 || prog > 50) return;
      const oppTrack = getOuterTrackIndex(p.color, prog);
      const dist = (trackIndex - oppTrack + 52) % 52;
      if (dist >= 1 && dist <= 6 && prog + dist <= 50) {
        threats += 1;
      }
    });
  });
  return threats;
}
