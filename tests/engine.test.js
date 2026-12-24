import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OUTER_TRACK,
  SAFE_TRACK_INDICES,
  createInitialState,
  getOuterTrackIndex,
  getLegalMoves,
  rollDice,
  applyMove,
  chooseBestBotMove,
} from '../src/engine.js';

function twoPlayerState(options = {}) {
  return createInitialState(
    [
      { color: 'red', name: 'Red', type: 'human' },
      { color: 'yellow', name: 'Yellow', type: 'human' },
    ],
    options
  );
}

test('board geometry has 52 unique outer track cells and 8 safe squares', () => {
  assert.equal(OUTER_TRACK.length, 52);
  const unique = new Set(OUTER_TRACK.map(([r, c]) => `${r},${c}`));
  assert.equal(unique.size, 52);
  assert.equal(SAFE_TRACK_INDICES.size, 8);
});

test('spawning from yard requires rolling a 6', () => {
  const state = twoPlayerState();
  const r4 = rollDice(state, 4);
  assert.equal(r4.outcome, 'NO_MOVES');
  assert.equal(state.turnIndex, 1);

  const r6 = rollDice(state, 6);
  assert.equal(r6.outcome, 'SELECT_MOVE');
  assert.equal(r6.legalMoves.length, 4);
  assert.ok(r6.legalMoves.every((m) => m.spawned && m.toProgress === 0));

  const moveRes = applyMove(state, 0);
  assert.equal(state.players[1].tokens[0], 0);
  assert.equal(moveRes.bonusTurn, true);
  assert.equal(state.turnIndex, 1);
});

test('exact roll is required to enter center home (progress 56)', () => {
  const state = twoPlayerState();
  state.players[0].tokens = [53, -1, -1, -1];

  const r4 = rollDice(state, 4);
  assert.equal(r4.outcome, 'NO_MOVES');

  // Next turn back to red
  rollDice(state, 2);
  const r3 = rollDice(state, 3);
  assert.equal(r3.outcome, 'SELECT_MOVE');
  assert.equal(r3.legalMoves[0].toProgress, 56);

  const res = applyMove(state, 0);
  assert.equal(state.players[0].tokens[0], 56);
  assert.equal(res.bonusTurn, true);
});

test('capturing an opponent on non-safe square sends them to yard and grants bonus turn', () => {
  const state = twoPlayerState();
  // Red at progress 10 (track 10), Yellow at progress 40 -> (26+40)%52 = 14
  state.players[0].tokens = [10, -1, -1, -1];
  state.players[1].tokens = [40, -1, -1, -1];

  // Confirm track 14 is not safe
  assert.equal(SAFE_TRACK_INDICES.has(14), false);
  assert.equal(getOuterTrackIndex('yellow', 40), 14);

  const roll = rollDice(state, 4);
  assert.equal(roll.legalMoves[0].captures.length, 1);

  const res = applyMove(state, 0);
  assert.equal(state.players[0].tokens[0], 14);
  assert.equal(state.players[1].tokens[0], -1);
  assert.equal(state.players[0].stats.captures, 1);
  assert.equal(res.bonusTurn, true);
  assert.equal(state.turnIndex, 0);
});

test('safe squares protect opponent tokens from capture', () => {
  const state = twoPlayerState();
  // Track index 26 is Yellow start (safe). Red progress 22 -> track 22; +4 = 26.
  state.players[0].tokens = [22, -1, -1, -1];
  state.players[1].tokens = [0, -1, -1, -1]; // Yellow on track 26

  const roll = rollDice(state, 4);
  assert.equal(roll.legalMoves[0].targetTrackIndex, 26);
  assert.equal(roll.legalMoves[0].captures.length, 0);

  const res = applyMove(state, 0);
  assert.equal(state.players[1].tokens[0], 0);
  assert.equal(res.bonusTurn, false);
  assert.equal(state.turnIndex, 1);
});

test('three consecutive 6s forfeit the third roll when enabled', () => {
  const state = twoPlayerState({ threeSixesForfeit: true });
  state.players[0].tokens = [0, 5, -1, -1];

  rollDice(state, 6);
  applyMove(state, 0);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.consecutiveSixes, 1);

  rollDice(state, 6);
  applyMove(state, 0);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.consecutiveSixes, 2);

  const third = rollDice(state, 6);
  assert.equal(third.outcome, 'FORFEIT_THREE_SIXES');
  assert.equal(state.turnIndex, 1);
  assert.equal(state.consecutiveSixes, 0);
});

test('game finishes when 1 active player remains and assigns ranks', () => {
  const state = twoPlayerState();
  state.players[0].tokens = [56, 56, 56, 54];
  state.players[1].tokens = [10, -1, -1, -1];

  rollDice(state, 2);
  const res = applyMove(state, 3);
  assert.equal(res.playerFinished, true);
  assert.equal(res.gameOver, true);
  assert.equal(state.phase, 'GAME_OVER');
  assert.deepEqual(state.winners, ['red', 'yellow']);
  assert.equal(state.players[0].finishedRank, 1);
  assert.equal(state.players[1].finishedRank, 2);
});

test('AI bot prioritizes winning home move or capture over regular advance', () => {
  const state = twoPlayerState();
  // Token 0 can capture yellow on track 14 with roll 4; token 1 just advances safely
  state.players[0].tokens = [10, 2, -1, -1];
  state.players[1].tokens = [40, -1, -1, -1];

  rollDice(state, 4);
  const choice = chooseBestBotMove(state);
  assert.equal(choice.tokenIndex, 0);
});
