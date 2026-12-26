// Centralized Sound Manager for Ludo Nahihai
// All custom MP3 sound paths live here in one place.
// Replace any MP3 in assets/sounds/ using the exact same filename to update the audio with zero code changes.

export const SOUND_BASE_PATH = 'assets/sounds/';

export const SOUND_FILES = {
  GAME_START: `${SOUND_BASE_PATH}game_start_sound.mp3`,
  TOKEN_OPEN: `${SOUND_BASE_PATH}token_opening_sound.mp3`,
  TOKEN_CUT: `${SOUND_BASE_PATH}token_cutting_sound.mp3`,
  TOKEN_SAFE: `${SOUND_BASE_PATH}token_safe_sound.mp3`,
  TURN_PASS: `${SOUND_BASE_PATH}token_pass_sound.mp3`,
  TOKEN_HOME: `${SOUND_BASE_PATH}token_home_sound.mp3`,
  TOKEN_MOVE: `${SOUND_BASE_PATH}token_move_sound.mp3`,
  WINNER: `${SOUND_BASE_PATH}winner_sound.mp3`,
};

class SoundManager {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.unlocked = false;

    // Decoded Web Audio API buffers for instant, autoplay-safe playback
    this.buffers = new Map();
    this.loading = new Map();
    this.activeSources = new Map();

    // Fallback HTMLAudioElement pool
    this.audioPool = new Map();

    this.lastPlayedAt = new Map();
    this.missingFiles = new Set();
    this.playGen = new Map();

    // Minimum cooldown per sound key to prevent duplicate triggers for a single event
    this.minCooldownMs = {
      GAME_START: 1000,
      TOKEN_OPEN: 250,
      TOKEN_CUT: 250,
      TOKEN_SAFE: 250,
      TURN_PASS: 250,
      TOKEN_HOME: 400,
      TOKEN_MOVE: 250,
      WINNER: 1000,
    };
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  // Call synchronously inside a user gesture (click / pointerdown / keydown)
  // so sounds can play reliably after async animations, bot turns, or SSE events.
  unlock() {
    const ctx = this._ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      this.unlocked = true;
      this.preloadAll();
    }
  }

  preloadAll() {
    if (typeof fetch === 'undefined') return;
    for (const key of Object.keys(SOUND_FILES)) {
      this._loadBuffer(key);
    }
  }

  async _loadBuffer(key) {
    if (this.buffers.has(key) || this.missingFiles.has(key)) {
      return this.buffers.get(key) || null;
    }
    if (this.loading.has(key)) {
      return this.loading.get(key);
    }

    const src = SOUND_FILES[key];
    const ctx = this._ensureContext();
    if (!src || !ctx || typeof fetch === 'undefined') return null;

    const promise = fetch(src, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) {
          this.missingFiles.add(key);
          return null;
        }
        return res.arrayBuffer();
      })
      .then((arr) => {
        if (!arr) return null;
        return ctx.decodeAudioData(arr);
      })
      .then((buffer) => {
        if (buffer) {
          this.buffers.set(key, buffer);
        }
        return buffer;
      })
      .catch(() => {
        // Missing file or decode failure — fail silently without crashing the game
        return null;
      })
      .finally(() => {
        this.loading.delete(key);
      });

    this.loading.set(key, promise);
    return promise;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.stopAll();
    } else {
      this.unlock();
    }
  }

  isEnabled() {
    return this.enabled;
  }

  _playBuffer(key, buffer, volume, preventOverlap) {
    const ctx = this._ensureContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (preventOverlap) {
      this.stop(key);
    } else if (this.activeSources.has(key)) {
      return false;
    }

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(ctx.destination);

    this.activeSources.set(key, source);
    source.onended = () => {
      if (this.activeSources.get(key) === source) {
        this.activeSources.delete(key);
      }
    };

    source.start(0);
    return true;
  }

  _playHtmlAudioFallback(key, volume, preventOverlap) {
    const src = SOUND_FILES[key];
    if (!src || typeof Audio === 'undefined') return false;
    if (this.missingFiles.has(key)) return false;

    let audio = this.audioPool.get(key);
    if (!audio) {
      audio = new Audio(src);
      audio.preload = 'auto';
      audio.addEventListener('error', () => {
        this.missingFiles.add(key);
      });
      this.audioPool.set(key, audio);
    }

    try {
      if (preventOverlap) {
        audio.pause();
        audio.currentTime = 0;
      } else if (!audio.paused && !audio.ended) {
        return false;
      }

      audio.volume = Math.max(0, Math.min(1, volume));
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  play(key, { volume = 0.88, preventOverlap = true } = {}) {
    if (!this.enabled) return false;
    if (!Object.prototype.hasOwnProperty.call(SOUND_FILES, key)) return false;
    if (this.missingFiles.has(key)) return false;

    const now = Date.now();
    const cooldown = this.minCooldownMs[key] ?? 200;
    const prev = this.lastPlayedAt.get(key) || 0;
    if (now - prev < cooldown) {
      return false;
    }
    this.lastPlayedAt.set(key, now);

    // 1. Prefer Web Audio API decoded buffer (reliable across async animations & bot turns)
    const buffer = this.buffers.get(key);
    if (buffer) {
      try {
        return this._playBuffer(key, buffer, volume, preventOverlap);
      } catch {
        // Fall through to HTMLAudioElement
      }
    }

    // 2. Kick off buffer load for next time; if Web Audio context exists, play once loaded
    //    unless this key was stopped/interrupted while loading.
    const ctx = this._ensureContext();
    if (ctx && typeof fetch !== 'undefined') {
      const gen = (this.playGen.get(key) || 0) + 1;
      this.playGen.set(key, gen);
      this._loadBuffer(key).then((loaded) => {
        if (!loaded || !this.enabled) return;
        if (this.playGen.get(key) !== gen) return;
        try {
          this._playBuffer(key, loaded, volume, preventOverlap);
        } catch {
          // ignore
        }
      });
      return true;
    }

    // 3. Fallback to HTMLAudioElement (e.g., environments without AudioContext)
    return this._playHtmlAudioFallback(key, volume, preventOverlap);
  }

  playGameStart() {
    this.stopAll();
    return this.play('GAME_START', { volume: 0.9 });
  }

  playTokenOpen() {
    this.stopAll();
    return this.play('TOKEN_OPEN', { volume: 0.85 });
  }

  playTokenCut() {
    this.stopAll();
    return this.play('TOKEN_CUT', { volume: 0.92 });
  }

  playTokenSafe() {
    this.stopAll();
    return this.play('TOKEN_SAFE', { volume: 0.82 });
  }

  playTurnPass() {
    this.stopAll();
    return this.play('TURN_PASS', { volume: 0.82 });
  }

  playTokenHome() {
    this.stopAll();
    return this.play('TOKEN_HOME', { volume: 0.9 });
  }

  playTokenMove() {
    return this.play('TOKEN_MOVE', { volume: 0.78 });
  }

  playWinner() {
    this.stopAll();
    return this.play('WINNER', { volume: 0.94 });
  }

  // Determine the single highest-priority sound key for a move outcome.
  // Priority: TOKEN_CUT > TOKEN_HOME > TOKEN_OPEN > TOKEN_SAFE > TOKEN_MOVE
  resolveMoveSoundKey(move, safeIndices = null) {
    if (!move) return 'TOKEN_MOVE';
    if (Array.isArray(move.captures) && move.captures.length > 0) {
      return 'TOKEN_CUT';
    }
    if (move.reachedHome) {
      return 'TOKEN_HOME';
    }
    if (move.spawned) {
      return 'TOKEN_OPEN';
    }
    if (
      safeIndices &&
      move.targetTrackIndex !== null &&
      move.targetTrackIndex !== undefined &&
      safeIndices.has(move.targetTrackIndex)
    ) {
      return 'TOKEN_SAFE';
    }
    return 'TOKEN_MOVE';
  }

  // Play exactly one sound for a move based on priority.
  playMoveSound(move, safeIndices = null) {
    const key = this.resolveMoveSoundKey(move, safeIndices);
    if (key === 'TOKEN_CUT') return this.playTokenCut();
    if (key === 'TOKEN_HOME') return this.playTokenHome();
    if (key === 'TOKEN_OPEN') return this.playTokenOpen();
    if (key === 'TOKEN_SAFE') return this.playTokenSafe();
    return this.playTokenMove();
  }

  stop(key) {
    // Bump generation so any in-flight async buffer load for this key won't start after stop()
    this.playGen.set(key, (this.playGen.get(key) || 0) + 1);

    const src = this.activeSources.get(key);
    if (src) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      this.activeSources.delete(key);
    }

    const audio = this.audioPool.get(key);
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  stopAll() {
    for (const key of Object.keys(SOUND_FILES)) {
      this.stop(key);
    }
  }

  // Clear cached audio for a key so a replaced file loads fresh without page reload
  reloadSound(key) {
    this.missingFiles.delete(key);
    this.buffers.delete(key);
    this.loading.delete(key);
    this.stop(key);
    this.audioPool.delete(key);
  }
}

export const soundManager = new SoundManager();
