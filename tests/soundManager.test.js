import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_FILES, soundManager } from '../src/soundManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('SOUND_FILES uses exact required assets/sounds paths', () => {
  assert.deepEqual(SOUND_FILES, {
    GAME_START: 'assets/sounds/game_start_sound.mp3',
    TOKEN_OPEN: 'assets/sounds/token_opening_sound.mp3',
    TOKEN_CUT: 'assets/sounds/token_cutting_sound.mp3',
    TOKEN_SAFE: 'assets/sounds/token_safe_sound.mp3',
    TURN_PASS: 'assets/sounds/token_pass_sound.mp3',
    TOKEN_HOME: 'assets/sounds/token_home_sound.mp3',
    TOKEN_MOVE: 'assets/sounds/token_move_sound.mp3',
    WINNER: 'assets/sounds/winner_sound.mp3',
  });
});

test('first seven MP3 files exist in assets/sounds/ and winner_sound.mp3 is optional', () => {
  for (const key of ['GAME_START', 'TOKEN_OPEN', 'TOKEN_CUT', 'TOKEN_SAFE', 'TURN_PASS', 'TOKEN_HOME', 'TOKEN_MOVE']) {
    const fullPath = path.join(projectRoot, SOUND_FILES[key]);
    assert.ok(fs.existsSync(fullPath), `Expected file to exist: ${fullPath}`);
    assert.ok(fs.statSync(fullPath).size > 0, `Expected non-empty file: ${fullPath}`);
  }
});

test('soundManager prevents overlapping duplicate calls, respects mute, and handles missing files', () => {
  const created = [];
  const prevAudio = globalThis.Audio;

  globalThis.Audio = class FakeAudio {
    constructor(src) {
      this.src = src;
      this.volume = 1;
      this.currentTime = 0;
      this.paused = true;
      this.ended = false;
      this.listeners = {};
      this.playCount = 0;
      created.push(this);
    }
    addEventListener(evt, fn) {
      this.listeners[evt] = fn;
    }
    pause() {
      this.paused = true;
    }
    play() {
      this.paused = false;
      this.playCount += 1;
      if (this.src.includes('winner_sound.mp3')) {
        return Promise.reject(new Error('404 Not Found'));
      }
      return Promise.resolve();
    }
  };

  try {
    soundManager.reloadSound('TOKEN_OPEN');
    soundManager.reloadSound('WINNER');
    soundManager.lastPlayedAt.clear();
    soundManager.setEnabled(true);

    // First play succeeds
    assert.equal(soundManager.playTokenOpen(), true);
    // Immediate duplicate call is deduplicated by cooldown
    assert.equal(soundManager.playTokenOpen(), false);
    assert.equal(created[0].playCount, 1);

    // Missing winner audio fails gracefully without throwing
    assert.equal(soundManager.playWinner(), true);
    created[1].listeners.error();
    soundManager.lastPlayedAt.delete('WINNER');
    assert.equal(soundManager.playWinner(), false);

    // Mute blocks playback
    soundManager.setEnabled(false);
    soundManager.lastPlayedAt.delete('TOKEN_OPEN');
    assert.equal(soundManager.playTokenOpen(), false);

    // Re-enable works cleanly
    soundManager.setEnabled(true);

    // Home and move sounds trigger cleanly and respect cooldown
    soundManager.reloadSound('TOKEN_HOME');
    soundManager.reloadSound('TOKEN_MOVE');
    soundManager.lastPlayedAt.delete('TOKEN_HOME');
    soundManager.lastPlayedAt.delete('TOKEN_MOVE');
    assert.equal(soundManager.playTokenHome(), true);
    assert.equal(soundManager.playTokenHome(), false);
    assert.equal(soundManager.playTokenMove(), true);
    assert.equal(soundManager.playTokenMove(), false);

    // Move sound priority resolution: CUT > HOME > OPEN > SAFE > MOVE
    const safeSet = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
    assert.equal(
      soundManager.resolveMoveSoundKey({ captures: [], reachedHome: false, spawned: false, targetTrackIndex: 5 }, safeSet),
      'TOKEN_MOVE'
    );
    assert.equal(
      soundManager.resolveMoveSoundKey({ captures: [], reachedHome: false, spawned: false, targetTrackIndex: 8 }, safeSet),
      'TOKEN_SAFE'
    );
    assert.equal(
      soundManager.resolveMoveSoundKey({ captures: [], reachedHome: false, spawned: true, targetTrackIndex: 0 }, safeSet),
      'TOKEN_OPEN'
    );
    assert.equal(
      soundManager.resolveMoveSoundKey({ captures: [], reachedHome: true, spawned: false, targetTrackIndex: null }, safeSet),
      'TOKEN_HOME'
    );
    assert.equal(
      soundManager.resolveMoveSoundKey({ captures: [{ color: 'green' }], reachedHome: false, spawned: false, targetTrackIndex: 8 }, safeSet),
      'TOKEN_CUT'
    );

    // Special event suppresses any currently playing movement sound
    soundManager.reloadSound('TOKEN_CUT');
    soundManager.reloadSound('TOKEN_MOVE');
    soundManager.lastPlayedAt.delete('TOKEN_CUT');
    soundManager.lastPlayedAt.delete('TOKEN_MOVE');
    assert.equal(soundManager.playTokenMove(), true);
    const moveAudio = created.findLast((a) => a.src.includes('token_move_sound.mp3'));
    assert.equal(moveAudio.paused, false);
    assert.equal(soundManager.playTokenCut(), true);
    assert.equal(moveAudio.paused, true);
  } finally {
    globalThis.Audio = prevAudio;
  }
});
