import {
  COLORS,
  COLOR_META,
  OUTER_TRACK,
  HOME_STRETCH,
  YARD_SLOTS,
  SAFE_TRACK_INDICES,
  STAR_ONLY_INDICES,
  createInitialState,
  getCurrentPlayer,
  getLegalMoves,
  getTokenCoords,
  rollDice,
  applyMove,
  chooseBestBotMove,
} from './engine.js';
import { sound } from './sound.js';
import { soundManager } from './soundManager.js';

// New Gemstone Palette (mapped cleanly onto engine color IDs)
const COLOR_HEX = {
  red: { fill: '#ff3b6b', light: '#ff8fab', dark: '#9f1239', soft: '#ffe4ec' },
  green: { fill: '#00d28a', light: '#6ee7b7', dark: '#047857', soft: '#d1fae5' },
  yellow: { fill: '#ffaa00', light: '#fde047', dark: '#b45309', soft: '#fef3c7' },
  blue: { fill: '#00b0ff', light: '#7dd3fc', dark: '#1d4ed8', soft: '#e0f2fe' },
};

// Relaxed human-like bot pacing by default
const BOT_SPEED_MS = {
  slow: { think: 1450, rollSpin: 720, hop: 280, postSkip: 1300, postMove: 600 },
  normal: { think: 1050, rollSpin: 580, hop: 215, postSkip: 1000, postMove: 500 },
  fast: { think: 520, rollSpin: 360, hop: 130, postSkip: 550, postMove: 250 },
};

const SESSION_STORAGE_KEY = 'ludo_royal_online_session';
const PROFILE_STORAGE_KEY = 'ludo_royal_profile';

// DOM: Screens
const homeScreen = document.getElementById('home-screen');
const gameScreen = document.getElementById('game-screen');

// DOM: Home Screen
const profilePillBtn = document.getElementById('profile-pill-btn');
const homeAvatar = document.getElementById('home-avatar');
const homePlayerName = document.getElementById('home-player-name');
const statWins = document.getElementById('stat-wins');
const statMatches = document.getElementById('stat-matches');
const homeSoundBtn = document.getElementById('home-sound-btn');

const resumeBanner = document.getElementById('resume-banner');
const resumeTitle = document.getElementById('resume-title');
const resumeSub = document.getElementById('resume-sub');
const resumeGameBtn = document.getElementById('resume-game-btn');
const dismissResumeBtn = document.getElementById('dismiss-resume-btn');

const homeVsAi = document.getElementById('home-vs-ai');
const homePassPlay = document.getElementById('home-pass-play');
const homeCreateRoom = document.getElementById('home-create-room');
const homeJoinRoom = document.getElementById('home-join-room');
const homeQuickDuel = document.getElementById('home-quick-duel');
const homeRulesBtn = document.getElementById('home-rules-btn');
const homeCustomBtn = document.getElementById('home-custom-btn');

// DOM: Board & FX
const boardFrame = document.getElementById('board-frame');
const boardSvg = document.getElementById('board-svg');
const fxLayer = document.getElementById('fx-layer');
const tokensLayer = document.getElementById('tokens-layer');
const previewLayer = document.getElementById('preview-layer');

// DOM: Game HUD
const btnHomeMenu = document.getElementById('btn-home-menu');
const turnPanel = document.getElementById('turn-panel');
const turnColorDot = document.getElementById('turn-color-dot');
const turnPlayerName = document.getElementById('turn-player-name');
const turnPlayerRole = document.getElementById('turn-player-role');
const turnCounter = document.getElementById('turn-counter');

const diceBtn = document.getElementById('dice-btn');
const diceFace = document.getElementById('dice-face');
const statusMessage = document.getElementById('status-message');
const statusSub = document.getElementById('status-sub');
const sixStreakEl = document.getElementById('six-streak');

const automoveChip = document.getElementById('automove-chip');
const botspeedChip = document.getElementById('botspeed-chip');
const toggleAutoMove = document.getElementById('toggle-automove');
const selectBotSpeed = document.getElementById('select-bot-speed');
const playersList = document.getElementById('players-list');
const eventLog = document.getElementById('event-log');

const onlineStatusPill = document.getElementById('online-status-pill');
const topbarRoomCode = document.getElementById('topbar-room-code');
const topbarSeatBadge = document.getElementById('topbar-seat-badge');

const btnSound = document.getElementById('btn-sound');
const soundIcon = document.getElementById('sound-icon');
const btnRules = document.getElementById('btn-rules');
const btnOnline = document.getElementById('btn-online');
const btnNewGame = document.getElementById('btn-new-game');

// DOM: Profile Modal
const profileModal = document.getElementById('profile-modal');
const profileNameInput = document.getElementById('profile-name-input');
const avatarPicker = document.getElementById('avatar-picker');
const saveProfileBtn = document.getElementById('save-profile-btn');

// DOM: Setup, Rules, Victory Modals
const setupModal = document.getElementById('setup-modal');
const playerConfigRows = document.getElementById('player-config-rows');
const optThreeSixes = document.getElementById('opt-three-sixes');
const optAutoMove = document.getElementById('opt-auto-move');
const setupError = document.getElementById('setup-error');

const rulesModal = document.getElementById('rules-modal');
const exitConfirmModal = document.getElementById('exit-confirm-modal');
const exitConfirmMessage = document.getElementById('exit-confirm-message');
const closeExitConfirm = document.getElementById('close-exit-confirm');
const cancelExitBtn = document.getElementById('cancel-exit-btn');
const confirmExitBtn = document.getElementById('confirm-exit-btn');

const victoryModal = document.getElementById('victory-modal');
const confettiLayer = document.getElementById('confetti-layer');
const winnerPawnShowcase = document.getElementById('winner-pawn-showcase');
const victoryTitle = document.getElementById('victory-title');
const victorySubtitle = document.getElementById('victory-subtitle');
const standingsList = document.getElementById('standings-list');
const victorySetupBtn = document.getElementById('victory-setup-btn');
const victoryRematchBtn = document.getElementById('victory-rematch-btn');

// DOM: Online Modal
const onlineModal = document.getElementById('online-modal');
const onlineEntryView = document.getElementById('online-entry-view');
const onlineLobbyView = document.getElementById('online-lobby-view');
const onlinePlayerName = document.getElementById('online-player-name');
const joinRoomCode = document.getElementById('join-room-code');
const createRoomBtn = document.getElementById('create-room-btn');
const joinRoomBtn = document.getElementById('join-room-btn');
const lobbyRoomCode = document.getElementById('lobby-room-code');
const copyCodeBtn = document.getElementById('copy-code-btn');
const copyLinkBtn = document.getElementById('copy-link-btn');
const lobbySeatsList = document.getElementById('lobby-seats-list');
const lobbyThreeSixes = document.getElementById('lobby-three-sixes');
const lobbyHint = document.getElementById('lobby-hint');
const leaveRoomBtn = document.getElementById('leave-room-btn');
const startOnlineBtn = document.getElementById('start-online-btn');
const onlineError = document.getElementById('online-error');

// Profile state
let userProfile = loadProfile();
let selectedAvatarTemp = userProfile.avatar;

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: String(parsed.name || 'Player 1').slice(0, 18),
        avatar: parsed.avatar || '👑',
        wins: Number(parsed.wins) || 0,
        matches: Number(parsed.matches) || 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { name: 'Player 1', avatar: '👑', wins: 0, matches: 0 };
}

function saveProfile() {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(userProfile));
  } catch {
    // ignore
  }
  renderProfileUi();
}

function renderProfileUi() {
  homeAvatar.textContent = userProfile.avatar;
  homePlayerName.textContent = userProfile.name;
  statWins.textContent = String(userProfile.wins);
  statMatches.textContent = String(userProfile.matches);
  if (!onlinePlayerName.value || onlinePlayerName.value === 'Player 1') {
    onlinePlayerName.value = userProfile.name;
  }
}

function getDefaultConfigs() {
  return [
    { color: 'red', name: userProfile.name || 'Player 1', type: 'human' },
    { color: 'green', name: 'Bot Emerald', type: 'ai' },
    { color: 'yellow', name: 'Bot Amber', type: 'ai' },
    { color: 'blue', name: 'Bot Sapphire', type: 'ai' },
  ];
}

// App runtime state
let lastConfigs = getDefaultConfigs();
let lastOptions = { threeSixesForfeit: true, autoMoveSingle: false };
let gameState = createInitialState(lastConfigs, lastOptions);
let localMatchInProgress = false;
let isAnimating = false;
let botTimer = null;
let sessionId = 0;
let celebratedSessionId = null;

// Saved online room metadata for rejoining after exiting to menu
let pendingRejoin = null; // { roomCode, playerId, color, status, turnNumber }

// Online multiplayer runtime state
const online = {
  active: false,
  roomCode: null,
  playerId: null,
  myColor: null,
  room: null,
  eventSource: null,
  queue: Promise.resolve(),
};

const tokenElements = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getSpeed() {
  return BOT_SPEED_MS[selectBotSpeed.value] || BOT_SPEED_MS.normal;
}

function humanThinkDelay() {
  const base = getSpeed().think;
  const jitter = Math.round((Math.random() - 0.5) * Math.min(360, base * 0.35));
  return Math.max(250, base + jitter);
}

function renderResumeBanner() {
  if (pendingRejoin && pendingRejoin.roomCode && pendingRejoin.playerId) {
    resumeBanner.hidden = false;
    const seatLabel = pendingRejoin.color
      ? COLOR_META[pendingRejoin.color]?.label || pendingRejoin.color
      : 'Player';
    if (pendingRejoin.status === 'LOBBY') {
      resumeTitle.textContent = `Room ${pendingRejoin.roomCode} Lobby`;
      resumeSub.textContent = `Seat: ${seatLabel} — rejoin your room lobby`;
      resumeGameBtn.textContent = 'Rejoin Room';
    } else {
      const turnText = pendingRejoin.turnNumber ? ` · Turn ${pendingRejoin.turnNumber}` : '';
      resumeTitle.textContent = `Room ${pendingRejoin.roomCode} Running`;
      resumeSub.textContent = `Seat: ${seatLabel}${turnText} — tap to rejoin match`;
      resumeGameBtn.textContent = 'Rejoin Game';
    }
    return;
  }

  if (localMatchInProgress && gameState && gameState.phase !== 'GAME_OVER') {
    const current = getCurrentPlayer(gameState);
    resumeBanner.hidden = false;
    resumeTitle.textContent = 'Game in Progress';
    resumeSub.textContent = `Turn ${gameState.turnNumber} · ${current.name}'s turn`;
    resumeGameBtn.textContent = 'Resume Game';
    return;
  }

  resumeBanner.hidden = true;
}

function showHomeScreen() {
  homeScreen.hidden = false;
  gameScreen.hidden = true;
  renderProfileUi();
  renderResumeBanner();
}

function showGameScreen() {
  homeScreen.hidden = true;
  gameScreen.hidden = false;
  resumeBanner.hidden = true;
}

function canLocalUserAct() {
  if (isAnimating) return false;
  if (online.active) {
    if (!online.room || online.room.status !== 'PLAYING') return false;
    const current = getCurrentPlayer(gameState);
    return current.color === online.myColor;
  }
  return getCurrentPlayer(gameState).type === 'human';
}

// ==================== BOARD SVG & 3D CROWNED PAWN SVG ====================

function renderBoardSvg() {
  const parts = [];

  // Shared gradients & filters for luxury beveled board
  parts.push(`
    <defs>
      <linearGradient id="boardBed" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#2a1154" />
        <stop offset="50%" stop-color="#190936" />
        <stop offset="100%" stop-color="#120628" />
      </linearGradient>
      <linearGradient id="goldTrim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fef3c7" />
        <stop offset="45%" stop-color="#fbbf24" />
        <stop offset="100%" stop-color="#b45309" />
      </linearGradient>
      <linearGradient id="ivoryTile" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fffdf8" />
        <stop offset="70%" stop-color="#fdf3df" />
        <stop offset="100%" stop-color="#ebd8b8" />
      </linearGradient>
      <radialGradient id="yard-red" cx="35%" cy="30%" r="75%">
        <stop offset="0%" stop-color="#ff6b91" />
        <stop offset="60%" stop-color="#ff3b6b" />
        <stop offset="100%" stop-color="#9f1239" />
      </radialGradient>
      <radialGradient id="yard-green" cx="35%" cy="30%" r="75%">
        <stop offset="0%" stop-color="#4df3b5" />
        <stop offset="60%" stop-color="#00d28a" />
        <stop offset="100%" stop-color="#047857" />
      </radialGradient>
      <radialGradient id="yard-yellow" cx="35%" cy="30%" r="75%">
        <stop offset="0%" stop-color="#fde047" />
        <stop offset="60%" stop-color="#ffaa00" />
        <stop offset="100%" stop-color="#b45309" />
      </radialGradient>
      <radialGradient id="yard-blue" cx="35%" cy="30%" r="75%">
        <stop offset="0%" stop-color="#67d5ff" />
        <stop offset="60%" stop-color="#00b0ff" />
        <stop offset="100%" stop-color="#1d4ed8" />
      </radialGradient>
    </defs>
  `);

  // Deep royal plum board bed
  parts.push('<rect x="0" y="0" width="1500" height="1500" fill="url(#boardBed)" />');

  const drawBevelTile = (row, col, fill, stroke = 'rgba(251,191,36,0.35)') => {
    const x = col * 100 + 4;
    const y = row * 100 + 4;
    parts.push(
      `<rect x="${x}" y="${y + 3}" width="92" height="92" rx="14" fill="rgba(7,3,20,0.55)" />`
    );
    parts.push(
      `<rect x="${x}" y="${y}" width="92" height="92" rx="14" fill="${fill}" stroke="${stroke}" stroke-width="2" />`
    );
  };

  // 52 outer track beveled ivory/colored tiles
  OUTER_TRACK.forEach(([row, col], idx) => {
    let fill = 'url(#ivoryTile)';
    let stroke = 'rgba(180, 140, 80, 0.45)';
    if (idx === COLOR_META.red.startIndex) {
      fill = 'url(#yard-red)';
      stroke = '#fde68a';
    } else if (idx === COLOR_META.green.startIndex) {
      fill = 'url(#yard-green)';
      stroke = '#fde68a';
    } else if (idx === COLOR_META.yellow.startIndex) {
      fill = 'url(#yard-yellow)';
      stroke = '#fde68a';
    } else if (idx === COLOR_META.blue.startIndex) {
      fill = 'url(#yard-blue)';
      stroke = '#fde68a';
    }

    drawBevelTile(row, col, fill, stroke);

    const cx = col * 100 + 50;
    const cy = row * 100 + 50;
    if (
      idx === COLOR_META.red.startIndex ||
      idx === COLOR_META.green.startIndex ||
      idx === COLOR_META.yellow.startIndex ||
      idx === COLOR_META.blue.startIndex
    ) {
      parts.push(starSvg(cx, cy, 24, '#ffffff'));
    } else if (STAR_ONLY_INDICES.has(idx)) {
      parts.push(starSvg(cx, cy, 25, '#f59e0b'));
    }
  });

  // Home entry directional gold chevrons (cells 50, 11, 24, 37)
  parts.push(chevronSvg(50, 750, 0, '#ff3b6b'));
  parts.push(chevronSvg(750, 50, 90, '#00d28a'));
  parts.push(chevronSvg(1450, 750, 180, '#ffaa00'));
  parts.push(chevronSvg(750, 1450, -90, '#00b0ff'));

  // 4 colored home stretches
  for (const color of COLORS) {
    for (const [row, col] of HOME_STRETCH[color]) {
      drawBevelTile(row, col, `url(#yard-${color})`, 'rgba(254,243,199,0.65)');
    }
  }

  // 4 luxury gold-trimmed corner yards with crown emblem
  for (const color of COLORS) {
    const [oy, ox] = COLOR_META[color].yardOrigin;
    const x = ox * 100 + 18;
    const y = oy * 100 + 18;
    const size = 564;

    // Gold outer beveled yard frame
    parts.push(
      `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="56" fill="url(#yard-${color})" stroke="url(#goldTrim)" stroke-width="8" />`
    );
    // Subtle dark inner border
    parts.push(
      `<rect x="${x + 18}" y="${y + 18}" width="${size - 36}" height="${size - 36}" rx="42" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3" />`
    );

    // Golden Crown icon at top center of yard
    parts.push(miniCrownSvg(ox * 100 + 300, oy * 100 + 74, 0.85));

    // 4 glossy circular recessed token pads
    for (const [sr, sc] of YARD_SLOTS[color]) {
      const cx = (sc + 0.5) * 100;
      const cy = (sr + 0.5) * 100 + 14;
      parts.push(
        `<circle cx="${cx}" cy="${cy + 4}" r="54" fill="rgba(10,4,24,0.38)" />`
      );
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="52" fill="${COLOR_HEX[color].soft}" stroke="url(#goldTrim)" stroke-width="4.5" />`
      );
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="38" fill="${COLOR_HEX[color].fill}" opacity="0.28" />`
      );
    }
  }

  // 4 decorative corner dice medallions (inspired by reference board corners)
  const cornerCoords = [
    [42, 42],
    [1458, 42],
    [1458, 1458],
    [42, 1458],
  ];
  for (const [dx, dy] of cornerCoords) {
    parts.push(`<circle cx="${dx}" cy="${dy}" r="36" fill="#1e0f3d" stroke="url(#goldTrim)" stroke-width="4" />`);
    parts.push(`<rect x="${dx - 16}" y="${dy - 16}" width="32" height="32" rx="7" fill="#fffdf8" stroke="#cbd5e1" stroke-width="1.5" />`);
    parts.push(`<circle cx="${dx - 7}" cy="${dy - 7}" r="3" fill="#1e1038" />`);
    parts.push(`<circle cx="${dx + 7}" cy="${dy - 7}" r="3" fill="#1e1038" />`);
    parts.push(`<circle cx="${dx}" cy="${dy}" r="3.2" fill="#ff3b6b" />`);
    parts.push(`<circle cx="${dx - 7}" cy="${dy + 7}" r="3" fill="#1e1038" />`);
    parts.push(`<circle cx="${dx + 7}" cy="${dy + 7}" r="3" fill="#1e1038" />`);
  }

  // Center 3x3 Home triangles
  parts.push(`<polygon points="600,600 750,750 600,900" fill="url(#yard-red)" stroke="url(#goldTrim)" stroke-width="4" />`);
  parts.push(`<polygon points="600,600 900,600 750,750" fill="url(#yard-green)" stroke="url(#goldTrim)" stroke-width="4" />`);
  parts.push(`<polygon points="900,600 900,900 750,750" fill="url(#yard-yellow)" stroke="url(#goldTrim)" stroke-width="4" />`);
  parts.push(`<polygon points="600,900 900,900 750,750" fill="url(#yard-blue)" stroke="url(#goldTrim)" stroke-width="4" />`);

  // Center Royal Circular Medallion ("NAHIHAI")
  parts.push(`<circle cx="750" cy="754" r="106" fill="rgba(7,3,20,0.55)" />`);
  parts.push(`<circle cx="750" cy="750" r="104" fill="#1e0b3d" stroke="url(#goldTrim)" stroke-width="7" />`);
  parts.push(`<circle cx="750" cy="750" r="92" fill="none" stroke="rgba(254,243,199,0.28)" stroke-width="2" />`);
  parts.push(miniCrownSvg(750, 700, 0.72));
  parts.push(`
    <text x="750" y="758" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="33" font-weight="900" letter-spacing="1.5" fill="url(#goldTrim)">NAHIHAI</text>
  `);
  // Center mini die below title
  parts.push(`<rect x="734" y="776" width="32" height="32" rx="7" fill="#fffdf8" stroke="#cbd5e1" stroke-width="1.5" />`);
  parts.push(`<circle cx="743" cy="785" r="2.6" fill="#1e1038" />`);
  parts.push(`<circle cx="757" cy="785" r="2.6" fill="#1e1038" />`);
  parts.push(`<circle cx="750" cy="792" r="2.8" fill="#ff3b6b" />`);
  parts.push(`<circle cx="743" cy="799" r="2.6" fill="#1e1038" />`);
  parts.push(`<circle cx="757" cy="799" r="2.6" fill="#1e1038" />`);

  // Outer gold frame border
  parts.push(`<rect x="2" y="2" width="1496" height="1496" fill="none" stroke="url(#goldTrim)" stroke-width="5" />`);

  boardSvg.innerHTML = parts.join('');
}

function chevronSvg(cx, cy, deg, fill) {
  return `<polygon points="-14,-16 16,0 -14,16 -6,0" fill="${fill}" stroke="#ffffff" stroke-width="1.5" transform="translate(${cx},${cy}) rotate(${deg})" />`;
}

function miniCrownSvg(cx, cy, scale = 1) {
  return `
    <g transform="translate(${cx},${cy}) scale(${scale})">
      <path d="M-34 16 L-40 -14 L-16 2 L0 -22 L16 2 L40 -14 L34 16 Z" fill="url(#goldTrim)" stroke="#78350f" stroke-width="2.5" stroke-linejoin="round" />
      <rect x="-35" y="13" width="70" height="9" rx="4" fill="url(#goldTrim)" stroke="#78350f" stroke-width="2" />
      <circle cx="0" cy="-22" r="4.5" fill="#fef3c7" />
      <circle cx="-40" cy="-14" r="3.5" fill="#fef3c7" />
      <circle cx="40" cy="-14" r="3.5" fill="#fef3c7" />
    </g>
  `;
}

function starSvg(cx, cy, outerR, fill) {
  const innerR = outerR * 0.44;
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" />`;
}

// Sculpted Royal Crowned & Caped 3D Pawn SVG (matching reference style)
function buildPawnSvg(color, tokenIndex) {
  const pal = COLOR_HEX[color];
  const gid = `${color}-${tokenIndex}`;
  return `
    <svg class="pawn-svg" viewBox="0 0 80 96" aria-hidden="true">
      <defs>
        <linearGradient id="body-${gid}" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stop-color="${pal.light}" />
          <stop offset="50%" stop-color="${pal.fill}" />
          <stop offset="100%" stop-color="${pal.dark}" />
        </linearGradient>
        <radialGradient id="head-${gid}" cx="34%" cy="28%" r="70%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
          <stop offset="25%" stop-color="${pal.light}" />
          <stop offset="72%" stop-color="${pal.fill}" />
          <stop offset="100%" stop-color="${pal.dark}" />
        </radialGradient>
        <linearGradient id="gold-${gid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fef3c7" />
          <stop offset="45%" stop-color="#fbbf24" />
          <stop offset="100%" stop-color="#b45309" />
        </linearGradient>
      </defs>

      <!-- Ground shadow -->
      <ellipse cx="40" cy="90" rx="25" ry="6" fill="rgba(10, 4, 24, 0.42)" />

      <!-- Flowing royal cape behind pawn -->
      <path d="M27 46 C17 55 10 66 9 76 C15 78 21 75 25 71 L55 71 C59 75 65 78 71 76 C70 66 63 55 53 46 Z"
            fill="${pal.dark}" stroke="${pal.light}" stroke-width="1.6" stroke-linejoin="round" />

      <!-- Ornate Gold-Rimmed Pedestal Base -->
      <ellipse cx="40" cy="83" rx="23" ry="8" fill="url(#gold-${gid})" stroke="#78350f" stroke-width="1.4" />
      <path d="M19 76 C19 82 61 82 61 76 L63 82 C63 88 17 88 17 82 Z" fill="#1e0b3d" stroke="url(#gold-${gid})" stroke-width="1.6" />
      <ellipse cx="40" cy="75" rx="20" ry="6" fill="url(#gold-${gid})" stroke="#78350f" stroke-width="1.2" />
      <!-- Tiny gold stars on base -->
      <circle cx="29" cy="82" r="1.7" fill="#fde68a" />
      <circle cx="40" cy="83.5" r="2" fill="#fde68a" />
      <circle cx="51" cy="82" r="1.7" fill="#fde68a" />

      <!-- Sculpted Jewel Body -->
      <path d="M23 73 C25 58 29 50 32 45 L48 45 C51 50 55 58 57 73 C50 77 30 77 23 73 Z"
            fill="url(#body-${gid})" stroke="rgba(255,255,255,0.72)" stroke-width="1.8" stroke-linejoin="round" />
      <!-- Subtle crown emblem on chest -->
      <path d="M35 64 L34 57 L37.5 60 L40 55 L42.5 60 L46 57 L45 64 Z" fill="rgba(255,255,255,0.45)" />

      <!-- Golden Royal Collar & Clasp -->
      <ellipse cx="40" cy="45" rx="11.5" ry="4" fill="url(#gold-${gid})" stroke="#78350f" stroke-width="1.2" />
      <polygon points="40,42 43,45.5 40,49 37,45.5" fill="#fef3c7" stroke="#b45309" stroke-width="0.8" />

      <!-- Glossy 3D Sphere Head -->
      <circle cx="40" cy="31" r="14.5" fill="url(#head-${gid})" stroke="rgba(255,255,255,0.8)" stroke-width="1.8" />
      <!-- Crown watermark on head -->
      <path d="M33 36 L32 28 L36 31.5 L40 26 L44 31.5 L48 28 L47 36 Z" fill="rgba(255,255,255,0.42)" />
      <!-- Specular highlight -->
      <ellipse cx="33.5" cy="24.5" rx="4.5" ry="2.6" transform="rotate(-28 33.5 24.5)" fill="#ffffff" opacity="0.78" />

      <!-- Golden Royal Crown on Top -->
      <path d="M28 19 L25 8 L33 13 L40 4 L47 13 L55 8 L52 19 Z"
            fill="url(#gold-${gid})" stroke="#78350f" stroke-width="1.5" stroke-linejoin="round" />
      <rect x="27.5" y="17" width="25" height="4.5" rx="2" fill="url(#gold-${gid})" stroke="#78350f" stroke-width="1.2" />
      <!-- Crown jewel matching pawn color -->
      <polygon points="40,10 43,14 40,17.5 37,14" fill="${pal.fill}" stroke="#fff" stroke-width="0.8" />
      <circle cx="25" cy="8" r="2.1" fill="#fef3c7" />
      <circle cx="40" cy="4" r="2.4" fill="#fef3c7" />
      <circle cx="55" cy="8" r="2.1" fill="#fef3c7" />
    </svg>
  `;
}

function syncTokenElements() {
  tokensLayer.innerHTML = '';
  tokenElements.clear();

  for (const player of gameState.players) {
    for (let i = 0; i < 4; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'token';
      btn.dataset.color = player.color;
      btn.dataset.tokenIndex = String(i);
      btn.setAttribute('aria-label', `${player.name} pawn ${i + 1}`);
      btn.innerHTML = buildPawnSvg(player.color, i);

      const tag = document.createElement('span');
      tag.className = 'token-index-tag';
      tag.textContent = String(i + 1);
      btn.appendChild(tag);

      btn.addEventListener('click', () => onTokenClick(player.color, i));
      btn.addEventListener('mouseenter', () => onTokenHover(player.color, i, true));
      btn.addEventListener('mouseleave', () => onTokenHover(player.color, i, false));

      tokensLayer.appendChild(btn);
      tokenElements.set(`${player.color}-${i}`, btn);
    }
  }
}

function getCellOffsetForStack(indexInGroup, groupSize) {
  if (groupSize <= 1) return [0, 0, 1];
  if (groupSize === 2) {
    const dx = indexInGroup === 0 ? -1.25 : 1.25;
    return [dx, 0, 0.82];
  }
  if (groupSize <= 4) {
    const col = indexInGroup % 2 === 0 ? -1 : 1;
    const row = indexInGroup < 2 ? -1 : 1;
    return [col * 1.15, row * 1.15, 0.74];
  }
  const angle = (2 * Math.PI * indexInGroup) / groupSize;
  return [Math.cos(angle) * 1.4, Math.sin(angle) * 1.4, 0.68];
}

function renderTokens(overridePos = null) {
  const current = getCurrentPlayer(gameState);
  const canSelect = gameState.phase === 'MOVE' && canLocalUserAct();
  const legalMoves = canSelect ? getLegalMoves(gameState) : [];
  const legalSet = new Set(legalMoves.map((m) => m.tokenIndex));

  const cellGroups = new Map();
  const entries = [];

  for (const player of gameState.players) {
    for (let i = 0; i < 4; i++) {
      let progress = player.tokens[i];
      if (overridePos && overridePos.color === player.color && overridePos.tokenIndex === i) {
        progress = overridePos.progress;
      }
      const [row, col] = getTokenCoords(player.color, i, progress);
      const key = `${row.toFixed(2)},${col.toFixed(2)}`;
      if (!cellGroups.has(key)) cellGroups.set(key, []);
      const entry = { player, tokenIndex: i, progress, row, col, key };
      cellGroups.get(key).push(entry);
      entries.push(entry);
    }
  }

  for (const entry of entries) {
    const { player, tokenIndex, row, col, key } = entry;
    const el = tokenElements.get(`${player.color}-${tokenIndex}`);
    if (!el) continue;

    const group = cellGroups.get(key);
    const idxInGroup = group.indexOf(entry);
    const [dxPct, dyPct, scale] = getCellOffsetForStack(idxInGroup, group.length);

    const leftPct = ((col + 0.5) / 15) * 100 + dxPct;
    const topPct =
      entry.progress < 0
        ? ((row + 0.5) / 15) * 100 + 0.9 + dyPct
        : ((row + 0.5) / 15) * 100 + dyPct;

    el.style.left = `${leftPct.toFixed(3)}%`;
    el.style.top = `${topPct.toFixed(3)}%`;
    el.style.transform = `translate(-50%, -62%) scale(${scale})`;

    const isSelectable = canSelect && player.color === current.color && legalSet.has(tokenIndex);
    el.classList.toggle('is-selectable', isSelectable);
    el.disabled = !isSelectable;
  }
}

// ==================== BOARD FX & PARTICLES ====================

function spawnStepRipple(color, row, col) {
  const el = document.createElement('div');
  el.className = 'step-ripple';
  el.style.setProperty('--fx-color', COLOR_HEX[color].fill);
  el.style.left = `${((col + 0.5) / 15) * 100}%`;
  el.style.top = `${((row + 0.5) / 15) * 100}%`;
  fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 480);
}

function spawnBurst(color, row, col, calloutText = '') {
  const left = `${((col + 0.5) / 15) * 100}%`;
  const top = `${((row + 0.5) / 15) * 100}%`;

  const burst = document.createElement('div');
  burst.className = 'fx-burst';
  burst.style.setProperty('--fx-color', COLOR_HEX[color].fill);
  burst.style.left = left;
  burst.style.top = top;
  fxLayer.appendChild(burst);
  setTimeout(() => burst.remove(), 700);

  if (calloutText) {
    const label = document.createElement('div');
    label.className = 'fx-callout';
    label.textContent = calloutText;
    label.style.left = left;
    label.style.top = top;
    fxLayer.appendChild(label);
    setTimeout(() => label.remove(), 1100);
  }
}

function triggerBoardShake() {
  boardFrame.classList.remove('is-shake');
  void boardFrame.offsetWidth;
  boardFrame.classList.add('is-shake');
}

function showMovePreview(move) {
  previewLayer.innerHTML = '';
  if (!move) return;
  const player = getCurrentPlayer(gameState);
  const [row, col] = getTokenCoords(player.color, move.tokenIndex, move.toProgress);
  const marker = document.createElement('div');
  marker.className = 'move-preview-marker' + (move.captures.length > 0 ? ' is-capture' : '');
  marker.style.left = `${((col + 0.5) / 15) * 100}%`;
  marker.style.top = `${((row + 0.5) / 15) * 100}%`;
  previewLayer.appendChild(marker);
}

function onTokenHover(color, tokenIndex, entering) {
  if (!entering) {
    previewLayer.innerHTML = '';
    return;
  }
  const current = getCurrentPlayer(gameState);
  if (gameState.phase !== 'MOVE' || !canLocalUserAct() || current.color !== color) {
    return;
  }
  const move = getLegalMoves(gameState).find((m) => m.tokenIndex === tokenIndex);
  showMovePreview(move);
}

// ==================== HUD & LOGGING ====================

function renderHud() {
  const current = getCurrentPlayer(gameState);
  turnPanel.dataset.turnColor = current.color;
  turnColorDot.className = `color-swatch ${current.color}`;
  turnPlayerName.textContent = current.name;

  if (gameState.phase === 'GAME_OVER') {
    turnPlayerRole.textContent = 'Match Finished';
  } else if (online.active) {
    if (current.color === online.myColor) {
      turnPlayerRole.textContent = 'Your Turn (Online)';
    } else if (current.type === 'ai') {
      turnPlayerRole.textContent = 'AI Bot (Online)';
    } else {
      turnPlayerRole.textContent = 'Friend Turn (Online)';
    }
  } else {
    turnPlayerRole.textContent = current.type === 'ai' ? 'AI Bot Thinking...' : 'Human Turn';
  }

  turnCounter.textContent = `Turn ${gameState.turnNumber}`;

  if (gameState.diceValue) {
    diceFace.dataset.value = String(gameState.diceValue);
  }
  const humanCanRoll = gameState.phase === 'ROLL' && canLocalUserAct();
  diceBtn.disabled = !humanCanRoll;
  diceBtn.classList.toggle('can-roll', humanCanRoll);

  if (gameState.consecutiveSixes > 0 && gameState.phase !== 'GAME_OVER') {
    sixStreakEl.hidden = false;
    sixStreakEl.textContent = `Six Streak: ${gameState.consecutiveSixes} / 3`;
  } else {
    sixStreakEl.hidden = true;
  }

  automoveChip.hidden = online.active;
  botspeedChip.hidden = online.active;

  if (online.active && online.roomCode) {
    onlineStatusPill.hidden = false;
    topbarRoomCode.textContent = online.roomCode;
    topbarSeatBadge.textContent = online.myColor ? `You: ${COLOR_META[online.myColor].label}` : '';
  } else {
    onlineStatusPill.hidden = true;
  }

  playersList.innerHTML = '';
  gameState.players.forEach((p, idx) => {
    const card = document.createElement('div');
    card.className = 'player-card' + (idx === gameState.turnIndex && gameState.phase !== 'GAME_OVER' ? ' is-active' : '');
    card.dataset.color = p.color;

    let roleTag;
    if (p.finishedRank) {
      roleTag = ['🥇', '🥈', '🥉', '4th'][p.finishedRank - 1] || `#${p.finishedRank}`;
    } else if (online.active) {
      const seat = online.room?.seats?.find((s) => s.color === p.color);
      if (p.type === 'ai') roleTag = 'BOT';
      else if (p.color === online.myColor) roleTag = 'YOU';
      else roleTag = seat?.connected ? 'ONLINE' : 'AWAY';
    } else {
      roleTag = p.type === 'ai' ? 'BOT' : 'YOU';
    }

    const pipsHtml = p.tokens
      .map((prog) => {
        const cls = prog === 56 ? 'is-home' : prog >= 0 ? 'is-active' : '';
        return `<span class="mini-pip ${p.color} ${cls}"></span>`;
      })
      .join('');

    card.innerHTML = `
      <div class="player-card-top">
        <div class="player-card-id">
          <span class="color-swatch ${p.color}" style="width:12px;height:12px;"></span>
          <span class="player-card-name">${escapeHtml(p.name)}</span>
        </div>
        <span class="player-tag">${roleTag}</span>
      </div>
      <div class="player-pips">
        <div class="mini-tokens">${pipsHtml}</div>
        <span class="player-captures">⚔ ${p.stats.captures}</span>
      </div>
    `;
    playersList.appendChild(card);
  });
}

function setStatus(main, sub = '') {
  statusMessage.textContent = main;
  statusSub.textContent = sub;
}

function addLog(text, color = '') {
  const li = document.createElement('li');
  if (color) li.dataset.color = color;
  li.textContent = text;
  eventLog.prepend(li);
  while (eventLog.children.length > 40) {
    eventLog.removeChild(eventLog.lastChild);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==================== 3D PAWN HOP ANIMATION ====================

async function animateTokenHop(color, tokenIndex, fromProgress, toProgress, hopMs, activeCheck) {
  const tokenEl = tokenElements.get(`${color}-${tokenIndex}`);
  if (tokenEl) tokenEl.classList.add('is-hopping');

  if (fromProgress < 0) {
    renderTokens({ color, tokenIndex, progress: 0 });
    const [r, c] = getTokenCoords(color, tokenIndex, 0);
    if (tokenEl) {
      tokenEl.classList.remove('is-hop-pulse');
      void tokenEl.offsetWidth;
      tokenEl.classList.add('is-hop-pulse');
    }
    spawnBurst(color, r, c, 'DEPLOYED!');
    await sleep(Math.max(220, hopMs));
  } else {
    for (let p = fromProgress + 1; p <= toProgress; p++) {
      if (!activeCheck()) return;
      renderTokens({ color, tokenIndex, progress: p });
      const [r, c] = getTokenCoords(color, tokenIndex, p);
      spawnStepRipple(color, r, c);

      if (tokenEl) {
        tokenEl.classList.remove('is-hop-pulse');
        void tokenEl.offsetWidth;
        tokenEl.classList.add('is-hop-pulse');
      }
      await sleep(hopMs);
    }
  }

  if (tokenEl) {
    tokenEl.classList.remove('is-hopping', 'is-hop-pulse');
  }
}

function triggerMoveLandingFx(actorColor, move) {
  const [r, c] = getTokenCoords(actorColor, move.tokenIndex, move.toProgress);
  if (move.captures.length > 0) {
    triggerBoardShake();
    spawnBurst(actorColor, r, c, '⚔ CAPTURED!');
  } else if (move.reachedHome) {
    spawnBurst(actorColor, r, c, '👑 HOME!');
  }
}

// ==================== LOCAL GAME FLOW ====================

async function performLocalRoll() {
  if (isAnimating || gameState.phase !== 'ROLL') return;
  const activeSession = sessionId;
  const player = getCurrentPlayer(gameState);

  isAnimating = true;
  diceBtn.disabled = true;
  diceBtn.classList.remove('can-roll');
  diceBtn.classList.add('is-rolling');
  sound.playDiceRoll();

  setStatus(`${player.name} is rolling...`, '');

  const speed = getSpeed();
  const spinStart = Date.now();
  while (Date.now() - spinStart < speed.rollSpin) {
    if (sessionId !== activeSession || online.active) return;
    diceFace.dataset.value = String(Math.floor(Math.random() * 6) + 1);
    await sleep(65);
  }

  if (sessionId !== activeSession || online.active) return;
  diceBtn.classList.remove('is-rolling');

  const result = rollDice(gameState);
  diceFace.dataset.value = String(result.diceValue);

  if (result.outcome === 'FORFEIT_THREE_SIXES') {
    soundManager.playTurnPass();
    addLog(`${player.name} rolled three 6s in a row — turn forfeited!`, player.color);
    setStatus(`${player.name} rolled three 6s!`, 'Turn forfeited to next player.');
    await sleep(speed.postSkip);
    if (sessionId !== activeSession || online.active) return;
    isAnimating = false;
    promptNextLocalTurn();
    return;
  }

  if (result.outcome === 'NO_MOVES') {
    soundManager.playTurnPass();
    addLog(`${player.name} rolled ${result.diceValue} (no legal moves).`, player.color);
    setStatus(`${player.name} rolled ${result.diceValue}`, 'No legal moves available.');
    await sleep(speed.postSkip);
    if (sessionId !== activeSession || online.active) return;
    isAnimating = false;
    promptNextLocalTurn();
    return;
  }

  const moves = result.legalMoves;
  setStatus(
    `${player.name} rolled a ${result.diceValue}!`,
    player.type === 'human'
      ? `Tap a glowing pawn (${moves.length} option${moves.length > 1 ? 's' : ''}).`
      : 'Bot is choosing a move...'
  );

  isAnimating = false;
  renderHud();
  renderTokens();

  const allFromYard = moves.every((m) => m.spawned);
  if (
    player.type === 'human' &&
    gameState.options.autoMoveSingle &&
    (moves.length === 1 || allFromYard)
  ) {
    await sleep(220);
    if (sessionId !== activeSession || online.active) return;
    await executeLocalMove(moves[0].tokenIndex);
    return;
  }

  if (player.type === 'ai') {
    scheduleBotMove();
  }
}

async function executeLocalMove(tokenIndex) {
  if (isAnimating || gameState.phase !== 'MOVE') return;
  const activeSession = sessionId;
  const player = getCurrentPlayer(gameState);
  const move = getLegalMoves(gameState).find((m) => m.tokenIndex === tokenIndex);
  if (!move) return;

  isAnimating = true;
  previewLayer.innerHTML = '';
  renderHud();

  const speed = getSpeed();
  // Always play token_move_sound.mp3 once when token movement starts (not once per step),
  // regardless of dice number or final outcome. Special events interrupt it on landing.
  if (!move.spawned) {
    soundManager.playTokenMove();
  }

  await animateTokenHop(
    player.color,
    tokenIndex,
    move.fromProgress,
    move.toProgress,
    speed.hop,
    () => sessionId === activeSession && !online.active
  );

  if (sessionId !== activeSession || online.active) return;

  const rolledSteps = gameState.diceValue;
  const outcome = applyMove(gameState, tokenIndex);

  triggerMoveLandingFx(player.color, move);
  logMoveOutcome(player, move, outcome, rolledSteps);

  isAnimating = false;
  renderTokens();
  renderHud();

  if (outcome.gameOver) {
    localMatchInProgress = false;
    recordMatchResult(gameState.winners[0]);
    showVictoryModal();
    return;
  }

  if (outcome.bonusTurn) {
    const reason =
      move.captures.length > 0
        ? 'Capture bonus roll!'
        : move.reachedHome
        ? 'Home arrival bonus roll!'
        : 'Rolled a 6 — bonus roll!';
    setStatus(`${player.name} gets another roll!`, reason);
    if (player.type === 'ai') {
      scheduleBotRoll();
    }
  } else {
    await sleep(speed.postMove);
    if (sessionId !== activeSession || online.active) return;
    promptNextLocalTurn();
  }
}

function logMoveOutcome(player, move, outcome, rolledSteps) {
  const moveSoundKey = soundManager.resolveMoveSoundKey(move, SAFE_TRACK_INDICES);

  // Special event sounds take priority and play once on landing (normal move already played on start).
  if (moveSoundKey !== 'TOKEN_MOVE') {
    soundManager.playMoveSound(move, SAFE_TRACK_INDICES);
  }

  if (move.captures.length > 0) {
    const victimNames = move.captures
      .map((c) => gameState.players[c.playerIndex]?.name || COLOR_META[c.color].label)
      .join(', ');
    addLog(`⚔ ${player.name} captured ${victimNames}! Bonus roll!`, player.color);
  } else if (move.reachedHome) {
    addLog(`🏠 ${player.name} brought a pawn Home!`, player.color);
  } else if (move.spawned) {
    addLog(`${player.name} rolled 6 and deployed a pawn.`, player.color);
  } else if (moveSoundKey === 'TOKEN_SAFE') {
    addLog(`★ ${player.name} reached a safe point (${rolledSteps} step${rolledSteps === 1 ? '' : 's'}).`, player.color);
  } else {
    addLog(`${player.name} moved ${rolledSteps} step${rolledSteps === 1 ? '' : 's'}.`, player.color);
  }

  if (outcome.playerFinished && !outcome.gameOver) {
    addLog(`🏅 ${player.name} finished in place #${player.finishedRank}!`, player.color);
  }
}

function recordMatchResult(winnerColor) {
  userProfile.matches += 1;
  if (online.active) {
    if (winnerColor === online.myColor) userProfile.wins += 1;
  } else {
    const winnerPlayer = gameState.players.find((p) => p.color === winnerColor);
    if (winnerPlayer && winnerPlayer.type === 'human' && winnerColor === 'red') {
      userProfile.wins += 1;
    }
  }
  saveProfile();
}

function promptNextLocalTurn() {
  renderHud();
  renderTokens();
  const next = getCurrentPlayer(gameState);
  if (gameState.phase === 'GAME_OVER') {
    showVictoryModal();
    return;
  }
  if (next.type === 'human') {
    setStatus(`${next.name}'s turn`, 'Tap the dice or press Space to roll.');
  } else {
    setStatus(`${next.name} (Bot) is up`, 'Thinking like a human...');
    scheduleBotRoll();
  }
}

function scheduleBotRoll() {
  clearTimeout(botTimer);
  const activeSession = sessionId;
  botTimer = setTimeout(() => {
    if (sessionId !== activeSession || online.active) return;
    if (gameState.phase === 'ROLL' && getCurrentPlayer(gameState).type === 'ai') {
      performLocalRoll();
    }
  }, humanThinkDelay());
}

function scheduleBotMove() {
  clearTimeout(botTimer);
  const activeSession = sessionId;
  botTimer = setTimeout(() => {
    if (sessionId !== activeSession || online.active) return;
    if (gameState.phase === 'MOVE' && getCurrentPlayer(gameState).type === 'ai') {
      const best = chooseBestBotMove(gameState);
      if (best) {
        executeLocalMove(best.tokenIndex);
      }
    }
  }, humanThinkDelay());
}

function startNewLocalGame(configs, options, navigateToBoard = true) {
  disconnectOnline(false);
  clearTimeout(botTimer);
  sessionId += 1;
  isAnimating = false;
  localMatchInProgress = true;
  lastConfigs = structuredClone(configs);
  lastOptions = { ...options };
  toggleAutoMove.checked = Boolean(options.autoMoveSingle);

  gameState = createInitialState(lastConfigs, lastOptions);
  clearConfetti();
  fxLayer.innerHTML = '';
  eventLog.innerHTML = '';
  previewLayer.innerHTML = '';
  diceFace.dataset.value = '6';

  syncTokenElements();
  renderTokens();
  renderHud();

  const first = getCurrentPlayer(gameState);
  addLog(`Local match started with ${gameState.players.length} players.`, first.color);
  promptNextLocalTurn();

  if (navigateToBoard) {
    showGameScreen();
    soundManager.playGameStart();
  }
}

// ==================== ONLINE MULTIPLAYER FLOW ====================

async function apiRequest(url, method = 'GET', body = null) {
  const opts = { method, headers: {} };
  if (body !== null) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function saveOnlineSession(exitedToMenu = false) {
  if (online.active && online.roomCode && online.playerId) {
    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        roomCode: online.roomCode,
        playerId: online.playerId,
        exitedToMenu: Boolean(exitedToMenu),
      })
    );
  } else if (pendingRejoin && pendingRejoin.roomCode && pendingRejoin.playerId) {
    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        roomCode: pendingRejoin.roomCode,
        playerId: pendingRejoin.playerId,
        exitedToMenu: true,
      })
    );
  } else {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }
}

function disconnectOnline(notifyServer = true, keepRejoin = false) {
  const code = online.roomCode;
  const pid = online.playerId;

  if (keepRejoin && online.active && code && pid && online.room && online.room.status !== 'FINISHED') {
    pendingRejoin = {
      roomCode: code,
      playerId: pid,
      color: online.myColor,
      status: online.room.status,
      turnNumber: online.room.gameState?.turnNumber || null,
    };
  } else if (!keepRejoin) {
    pendingRejoin = null;
  }

  if (online.eventSource) {
    online.eventSource.close();
    online.eventSource = null;
  }

  online.active = false;
  online.roomCode = null;
  online.playerId = null;
  online.myColor = null;
  online.room = null;
  online.queue = Promise.resolve();
  saveOnlineSession(keepRejoin);

  if (notifyServer && code && pid) {
    fetch(`/api/rooms/${code}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: pid }),
    }).catch(() => {});
  }
}

function connectToRoomStream(roomCode, playerId, myColor, room) {
  if (online.eventSource) {
    online.eventSource.close();
  }
  clearTimeout(botTimer);
  sessionId += 1;
  isAnimating = false;
  pendingRejoin = null;

  online.active = true;
  online.roomCode = roomCode;
  online.playerId = playerId;
  online.myColor = myColor;
  online.room = room;
  online.queue = Promise.resolve();
  saveOnlineSession(false);

  const es = new EventSource(
    `/api/rooms/${encodeURIComponent(roomCode)}/events?playerId=${encodeURIComponent(playerId)}`
  );
  online.eventSource = es;

  es.addEventListener('snapshot', (e) => {
    const payload = JSON.parse(e.data);
    enqueueOnlineTask(() => handleOnlineSnapshot(payload.room));
  });

  es.addEventListener('room_update', (e) => {
    const payload = JSON.parse(e.data);
    enqueueOnlineTask(() => handleOnlineRoomUpdate(payload));
  });

  es.addEventListener('match_started', (e) => {
    const payload = JSON.parse(e.data);
    enqueueOnlineTask(() => handleOnlineMatchStarted(payload.room));
  });

  es.addEventListener('dice_rolled', (e) => {
    const payload = JSON.parse(e.data);
    enqueueOnlineTask(() => handleOnlineDiceRolled(payload));
  });

  es.addEventListener('token_moved', (e) => {
    const payload = JSON.parse(e.data);
    enqueueOnlineTask(() => handleOnlineTokenMoved(payload));
  });

  renderOnlineLobby();
  renderHud();
}

function enqueueOnlineTask(fn) {
  const activeSession = sessionId;
  online.queue = online.queue
    .then(() => {
      if (!online.active || sessionId !== activeSession) return;
      return fn();
    })
    .catch((err) => {
      console.error('Online sync error:', err);
    });
}

async function handleOnlineSnapshot(room) {
  online.room = room;
  const mySeat = room.seats.find((s) => s.color === online.myColor);
  if (!mySeat) return;

  if (room.status === 'LOBBY') {
    onlineModal.hidden = false;
    victoryModal.hidden = true;
    renderOnlineLobby();
    renderHud();
  } else if (room.gameState) {
    onlineModal.hidden = true;
    showGameScreen();
    gameState = room.gameState;
    syncTokenElements();
    renderTokens();
    renderHud();
    promptOnlineTurnStatus();
    if (room.status === 'FINISHED') {
      showVictoryModal();
    }
  }
}

async function handleOnlineRoomUpdate(payload) {
  online.room = payload.room;
  if (payload.room.status === 'LOBBY') {
    victoryModal.hidden = true;
    onlineModal.hidden = false;
    renderOnlineLobby();
  } else if (payload.reason === 'player_left' && payload.actorName) {
    addLog(`${payload.actorName} disconnected.`, payload.actorColor || '');
  }
  renderHud();
}

async function handleOnlineMatchStarted(room) {
  online.room = room;
  onlineModal.hidden = true;
  victoryModal.hidden = true;
  showGameScreen();
  isAnimating = false;
  gameState = room.gameState;
  clearConfetti();
  fxLayer.innerHTML = '';
  eventLog.innerHTML = '';
  previewLayer.innerHTML = '';
  diceFace.dataset.value = '6';

  syncTokenElements();
  renderTokens();
  renderHud();

  const first = getCurrentPlayer(gameState);
  addLog(`Online match started in room ${room.code}!`, first.color);
  soundManager.playGameStart();
  promptOnlineTurnStatus();
}

async function handleOnlineDiceRolled(payload) {
  const activeSession = sessionId;
  const actor = gameState.players.find((p) => p.color === payload.actorColor);
  const actorName = actor ? actor.name : COLOR_META[payload.actorColor].label;

  isAnimating = true;
  diceBtn.disabled = true;
  diceBtn.classList.remove('can-roll');
  diceBtn.classList.add('is-rolling');
  sound.playDiceRoll();
  setStatus(`${actorName} is rolling...`, '');

  const spinStart = Date.now();
  while (Date.now() - spinStart < 580) {
    if (!online.active || sessionId !== activeSession) return;
    diceFace.dataset.value = String(Math.floor(Math.random() * 6) + 1);
    await sleep(65);
  }

  if (!online.active || sessionId !== activeSession) return;
  diceBtn.classList.remove('is-rolling');
  diceFace.dataset.value = String(payload.diceValue);

  online.room = payload.room;
  gameState = payload.room.gameState;

  if (payload.outcome === 'FORFEIT_THREE_SIXES') {
    soundManager.playTurnPass();
    addLog(`${actorName} rolled three 6s in a row — turn forfeited!`, payload.actorColor);
    setStatus(`${actorName} rolled three 6s!`, 'Turn forfeited to next player.');
    await sleep(1000);
    if (!online.active || sessionId !== activeSession) return;
    isAnimating = false;
    promptOnlineTurnStatus();
    return;
  }

  if (payload.outcome === 'NO_MOVES') {
    soundManager.playTurnPass();
    addLog(`${actorName} rolled ${payload.diceValue} (no legal moves).`, payload.actorColor);
    setStatus(`${actorName} rolled ${payload.diceValue}`, 'No legal moves available.');
    await sleep(1000);
    if (!online.active || sessionId !== activeSession) return;
    isAnimating = false;
    promptOnlineTurnStatus();
    return;
  }

  const moves = payload.legalMoves || [];
  const isMine = payload.actorColor === online.myColor;
  setStatus(
    `${actorName} rolled a ${payload.diceValue}!`,
    isMine
      ? `Tap a glowing pawn (${moves.length} option${moves.length > 1 ? 's' : ''}).`
      : `${actorName} is choosing a move...`
  );

  isAnimating = false;
  renderHud();
  renderTokens();
}

async function handleOnlineTokenMoved(payload) {
  const activeSession = sessionId;
  const actor = gameState.players.find((p) => p.color === payload.actorColor);
  const actorName = actor ? actor.name : COLOR_META[payload.actorColor].label;

  isAnimating = true;
  previewLayer.innerHTML = '';
  renderHud();

  // Always play token_move_sound.mp3 once when token movement starts (not once per step).
  // Special events interrupt it immediately on landing.
  if (!payload.move.spawned) {
    soundManager.playTokenMove();
  }

  await animateTokenHop(
    payload.actorColor,
    payload.tokenIndex,
    payload.fromProgress,
    payload.toProgress,
    BOT_SPEED_MS.normal.hop,
    () => online.active && sessionId === activeSession
  );

  if (!online.active || sessionId !== activeSession) return;

  online.room = payload.room;
  gameState = payload.room.gameState;

  const updatedActor = gameState.players.find((p) => p.color === payload.actorColor) || {
    name: actorName,
    color: payload.actorColor,
  };
  triggerMoveLandingFx(payload.actorColor, payload.move);
  logMoveOutcome(updatedActor, payload.move, payload.outcome, payload.rolledSteps);

  isAnimating = false;
  renderTokens();
  renderHud();

  if (payload.outcome.gameOver) {
    recordMatchResult(gameState.winners[0]);
    showVictoryModal();
    return;
  }

  if (payload.outcome.bonusTurn) {
    const reason =
      payload.move.captures.length > 0
        ? 'Capture bonus roll!'
        : payload.move.reachedHome
        ? 'Home arrival bonus roll!'
        : 'Rolled a 6 — bonus roll!';
    setStatus(`${updatedActor.name} gets another roll!`, reason);
  } else {
    promptOnlineTurnStatus();
  }
}

function promptOnlineTurnStatus() {
  renderHud();
  renderTokens();
  const next = getCurrentPlayer(gameState);
  if (gameState.phase === 'GAME_OVER') {
    showVictoryModal();
    return;
  }
  if (next.color === online.myColor) {
    setStatus('Your turn!', 'Tap the dice or press Space to roll.');
  } else if (next.type === 'ai') {
    setStatus(`${next.name} (Bot) is up`, 'Thinking like a human...');
  } else {
    setStatus(`${next.name}'s turn`, 'Waiting for your friend to roll...');
  }
}

function renderOnlineLobby() {
  onlineError.hidden = true;
  if (!online.active || !online.room) {
    onlineEntryView.hidden = false;
    onlineLobbyView.hidden = true;
    return;
  }

  onlineEntryView.hidden = true;
  onlineLobbyView.hidden = false;

  const room = online.room;
  const amHost = room.hostColor === online.myColor;
  lobbyRoomCode.textContent = room.code;
  lobbyThreeSixes.checked = Boolean(room.options.threeSixesForfeit);
  lobbyThreeSixes.disabled = !amHost;

  lobbySeatsList.innerHTML = '';
  for (const seat of room.seats) {
    const row = document.createElement('div');
    row.className = 'lobby-seat-row';

    let badgeHtml = '';
    if (seat.isHost) {
      badgeHtml = '<span class="lobby-badge is-host">HOST</span>';
    } else if (seat.mode === 'human' && seat.occupied) {
      badgeHtml = `<span class="lobby-badge ${seat.connected ? 'is-online' : ''}">${
        seat.color === online.myColor ? 'YOU' : seat.connected ? 'JOINED' : 'CONNECTING'
      }</span>`;
    } else if (seat.mode === 'ai') {
      badgeHtml = '<span class="lobby-badge">BOT</span>';
    }

    const displayName =
      seat.mode === 'human' && !seat.occupied
        ? 'Waiting for friend...'
        : seat.mode === 'off'
        ? 'Disabled'
        : seat.name;

    let controlHtml = '';
    if (amHost && !seat.isHost) {
      controlHtml = `
        <select class="lobby-seat-select" data-seat-color="${seat.color}" aria-label="${seat.color} seat mode">
          <option value="human" ${seat.mode === 'human' ? 'selected' : ''}>Friend (Open)</option>
          <option value="ai" ${seat.mode === 'ai' ? 'selected' : ''}>AI Bot</option>
          <option value="off" ${seat.mode === 'off' ? 'selected' : ''}>Off</option>
        </select>
      `;
    } else {
      const label =
        seat.mode === 'ai'
          ? 'AI Bot'
          : seat.mode === 'off'
          ? 'Off'
          : seat.occupied
          ? 'Player'
          : 'Open';
      controlHtml = `<span class="lobby-badge">${label}</span>`;
    }

    row.innerHTML = `
      <span class="color-swatch ${seat.color}" style="width:16px;height:16px;"></span>
      <div class="lobby-seat-info">
        <span class="lobby-seat-name">${escapeHtml(displayName)}</span>
        ${badgeHtml}
      </div>
      ${controlHtml}
    `;
    lobbySeatsList.appendChild(row);
  }

  lobbySeatsList.querySelectorAll('.lobby-seat-select').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        onlineError.hidden = true;
        await apiRequest(`/api/rooms/${online.roomCode}/seat`, 'POST', {
          playerId: online.playerId,
          color: sel.dataset.seatColor,
          mode: sel.value,
        });
      } catch (err) {
        onlineError.textContent = err.message;
        onlineError.hidden = false;
      }
    });
  });

  const readyCount = room.seats.filter((s) => s.mode === 'ai' || (s.mode === 'human' && s.occupied)).length;
  startOnlineBtn.hidden = !amHost;
  startOnlineBtn.disabled = readyCount < 2;
  lobbyHint.textContent = amHost
    ? readyCount < 2
      ? 'Share the room code with a friend or switch a seat to AI Bot (need at least 2 players).'
      : `${readyCount} players ready! Share code ${room.code} with more friends or click Start Match.`
    : `Connected as ${COLOR_META[online.myColor].label}. Waiting for host to start the match...`;
}

// ==================== SHARED INPUT HANDLERS ====================

async function onDiceClick() {
  if (!canLocalUserAct() || gameState.phase !== 'ROLL') return;

  if (online.active) {
    try {
      diceBtn.disabled = true;
      await apiRequest(`/api/rooms/${online.roomCode}/roll`, 'POST', {
        playerId: online.playerId,
      });
    } catch (err) {
      setStatus('Could not roll', err.message);
      renderHud();
    }
    return;
  }

  performLocalRoll();
}

async function onTokenClick(color, tokenIndex) {
  if (!canLocalUserAct() || gameState.phase !== 'MOVE') return;
  const current = getCurrentPlayer(gameState);
  if (current.color !== color) return;
  const legal = getLegalMoves(gameState).some((m) => m.tokenIndex === tokenIndex);
  if (!legal) return;

  previewLayer.innerHTML = '';

  if (online.active) {
    try {
      await apiRequest(`/api/rooms/${online.roomCode}/move`, 'POST', {
        playerId: online.playerId,
        tokenIndex,
      });
    } catch (err) {
      setStatus('Invalid move', err.message);
      renderHud();
    }
    return;
  }

  await executeLocalMove(tokenIndex);
}

// ==================== MODALS & HOME SCREEN EVENTS ====================

function openSetupModal(preset = null) {
  setupError.hidden = true;
  if (preset) {
    applyPreset(preset);
  } else {
    renderSetupRows(lastConfigs);
  }
  optThreeSixes.checked = lastOptions.threeSixesForfeit;
  optAutoMove.checked = lastOptions.autoMoveSingle;
  setupModal.hidden = false;
}

function renderSetupRows(configs) {
  playerConfigRows.innerHTML = '';
  for (const color of COLORS) {
    const cfg = configs.find((c) => c.color === color) || {
      color,
      name: COLOR_META[color].label,
      type: 'off',
    };
    const row = document.createElement('div');
    row.className = 'player-config-row';
    row.dataset.color = color;
    row.innerHTML = `
      <span class="color-swatch ${color}"></span>
      <input type="text" class="cfg-name" value="${escapeHtml(cfg.name)}" maxlength="18" aria-label="${color} player name" />
      <select class="cfg-type" aria-label="${color} player type">
        <option value="human" ${cfg.type === 'human' ? 'selected' : ''}>Human</option>
        <option value="ai" ${cfg.type === 'ai' ? 'selected' : ''}>AI Bot</option>
        <option value="off" ${cfg.type === 'off' ? 'selected' : ''}>Off</option>
      </select>
    `;
    playerConfigRows.appendChild(row);
  }
}

function getPresetConfigs(preset) {
  const me = userProfile.name || 'Player 1';
  const presets = {
    '1v3': [
      { color: 'red', name: me, type: 'human' },
      { color: 'green', name: 'Bot Emerald', type: 'ai' },
      { color: 'yellow', name: 'Bot Amber', type: 'ai' },
      { color: 'blue', name: 'Bot Sapphire', type: 'ai' },
    ],
    '1v1': [
      { color: 'red', name: me, type: 'human' },
      { color: 'green', name: 'Emerald', type: 'off' },
      { color: 'yellow', name: 'Bot Amber', type: 'ai' },
      { color: 'blue', name: 'Sapphire', type: 'off' },
    ],
    '2v2bots': [
      { color: 'red', name: me, type: 'human' },
      { color: 'green', name: 'Bot Emerald', type: 'ai' },
      { color: 'yellow', name: 'Player 2', type: 'human' },
      { color: 'blue', name: 'Bot Sapphire', type: 'ai' },
    ],
    pass4: [
      { color: 'red', name: me, type: 'human' },
      { color: 'green', name: 'Player 2', type: 'human' },
      { color: 'yellow', name: 'Player 3', type: 'human' },
      { color: 'blue', name: 'Player 4', type: 'human' },
    ],
  };
  return presets[preset] || null;
}

function applyPreset(preset) {
  const cfgs = getPresetConfigs(preset);
  if (cfgs) {
    renderSetupRows(cfgs);
    setupError.hidden = true;
  }
}

function clearConfetti() {
  if (confettiLayer) {
    confettiLayer.innerHTML = '';
  }
}

function spawnConfetti() {
  if (!confettiLayer) return;
  clearConfetti();
  const colors = ['#ff3b6b', '#00d28a', '#ffaa00', '#00b0ff', '#fde047', '#c084fc', '#ffffff'];
  const shapes = ['', 'is-circle', 'is-ribbon'];
  const count = window.innerWidth < 600 ? 48 : 80;
  const frag = document.createDocumentFragment();

  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    const shape = shapes[i % shapes.length];
    el.className = shape ? `confetti-piece ${shape}` : 'confetti-piece';
    el.style.left = `${(Math.random() * 100).toFixed(2)}%`;
    el.style.background = colors[i % colors.length];
    el.style.setProperty('--dur', `${(3.2 + Math.random() * 2.8).toFixed(2)}s`);
    el.style.setProperty('--delay', `${(Math.random() * 2.4).toFixed(2)}s`);
    el.style.setProperty('--drift', `${(Math.random() * 120 - 60).toFixed(0)}px`);
    el.style.setProperty('--spin', `${(360 + Math.random() * 720).toFixed(0)}deg`);
    frag.appendChild(el);
  }
  confettiLayer.appendChild(frag);
}

function showVictoryModal() {
  // Ensure the winner celebration and sound fire only once per match session
  if (celebratedSessionId === sessionId && !victoryModal.hidden) {
    return;
  }
  const isFirstShow = celebratedSessionId !== sessionId;
  celebratedSessionId = sessionId;

  const winnerColor = gameState.winners[0];
  const winner = gameState.players.find((p) => p.color === winnerColor);
  const isUserWinner = online.active
    ? winnerColor === online.myColor
    : winner?.type === 'human';

  if (victoryTitle) {
    victoryTitle.textContent = isUserWinner
      ? 'Congratulations! You Won!'
      : winner
      ? `${winner.name} Won the Match!`
      : 'Match Complete!';
  }

  victorySubtitle.textContent = winner
    ? `${winner.name} (${COLOR_META[winner.color]?.label || winner.color}) claims 1st Place!`
    : 'All positions settled!';

  if (winnerPawnShowcase) {
    winnerPawnShowcase.innerHTML = winner ? buildPawnSvg(winner.color, 'win') : '';
  }

  const sorted = [...gameState.players].sort((a, b) => (a.finishedRank ?? 99) - (b.finishedRank ?? 99));
  standingsList.innerHTML = sorted
    .map((p, i) => {
      const medal = ['🥇', '🥈', '🥉', '4️⃣'][i] || `#${i + 1}`;
      const rowCls = i === 0 ? 'standing-row is-winner' : 'standing-row';
      return `
        <div class="${rowCls}">
          <div class="standing-left">
            <span>${medal}</span>
            <span class="color-swatch ${p.color}" style="width:14px;height:14px;"></span>
            <strong>${escapeHtml(p.name)}</strong>
          </div>
          <span class="standing-stats">Rolls: ${p.stats.rolls} · 6s: ${p.stats.sixes} · Captures: ${p.stats.captures}</span>
        </div>
      `;
    })
    .join('');

  if (online.active) {
    const amHost = online.room?.hostColor === online.myColor;
    victorySetupBtn.textContent = 'Main Menu';
    victoryRematchBtn.textContent = amHost ? 'Back to Room Lobby' : 'Waiting for Host...';
    victoryRematchBtn.disabled = !amHost;
  } else {
    victorySetupBtn.textContent = 'Main Menu';
    victoryRematchBtn.textContent = 'Play Rematch';
    victoryRematchBtn.disabled = false;
  }

  if (isFirstShow) {
    spawnConfetti();
    // Plays assets/sounds/winner_sound.mp3 if present; gracefully skips if missing
    soundManager.playWinner();
  }

  victoryModal.hidden = false;
}

function toggleSoundState() {
  const next = !sound.enabled;
  sound.setEnabled(next);
  soundManager.setEnabled(next);
  soundIcon.textContent = next ? '🔊' : '🔇';
  homeSoundBtn.querySelector('.sound-emoji').textContent = next ? '🔊' : '🔇';
  btnSound.querySelector('.btn-label').textContent = next ? 'Sound On' : 'Muted';
  btnSound.setAttribute('aria-pressed', String(next));
}

// Home Screen Listeners
resumeGameBtn.addEventListener('click', async () => {
  if (pendingRejoin && pendingRejoin.roomCode && pendingRejoin.playerId) {
    try {
      resumeGameBtn.disabled = true;
      const data = await apiRequest(
        `/api/rooms/${encodeURIComponent(pendingRejoin.roomCode)}/join`,
        'POST',
        { playerId: pendingRejoin.playerId }
      );
      connectToRoomStream(data.roomCode, data.playerId, data.color, data.room);
      if (data.room.status === 'PLAYING' || data.room.status === 'FINISHED') {
        onlineModal.hidden = true;
        showGameScreen();
      } else {
        openOnlineModal();
      }
    } catch (err) {
      pendingRejoin = null;
      saveOnlineSession(false);
      renderResumeBanner();
      onlineError.textContent = err.message || 'Could not rejoin room.';
      onlineError.hidden = false;
      openOnlineModal();
    } finally {
      resumeGameBtn.disabled = false;
    }
    return;
  }

  if (localMatchInProgress && gameState && gameState.phase !== 'GAME_OVER') {
    showGameScreen();
    renderTokens();
    renderHud();
    promptNextLocalTurn();
  }
});

dismissResumeBtn.addEventListener('click', () => {
  if (pendingRejoin && pendingRejoin.roomCode && pendingRejoin.playerId) {
    const { roomCode, playerId } = pendingRejoin;
    pendingRejoin = null;
    saveOnlineSession(false);
    fetch(`/api/rooms/${encodeURIComponent(roomCode)}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId }),
    }).catch(() => {});
  } else {
    localMatchInProgress = false;
  }
  renderResumeBanner();
});

homeVsAi.addEventListener('click', () => {
  startNewLocalGame(getPresetConfigs('1v3'), lastOptions, true);
});

homeQuickDuel.addEventListener('click', () => {
  startNewLocalGame(getPresetConfigs('1v1'), lastOptions, true);
});

homePassPlay.addEventListener('click', () => {
  openSetupModal('pass4');
});

homeCustomBtn.addEventListener('click', () => {
  openSetupModal();
});

homeRulesBtn.addEventListener('click', () => {
  rulesModal.hidden = false;
});

homeSoundBtn.addEventListener('click', toggleSoundState);

homeCreateRoom.addEventListener('click', async () => {
  onlinePlayerName.value = userProfile.name || 'Player 1';
  openOnlineModal();
  if (!online.active) {
    createRoomBtn.click();
  }
});

homeJoinRoom.addEventListener('click', () => {
  onlinePlayerName.value = userProfile.name || 'Player 1';
  openOnlineModal();
  setTimeout(() => joinRoomCode.focus(), 50);
});

// Profile Modal
profilePillBtn.addEventListener('click', () => {
  profileNameInput.value = userProfile.name;
  selectedAvatarTemp = userProfile.avatar;
  avatarPicker.querySelectorAll('.avatar-opt').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.avatar === selectedAvatarTemp);
  });
  profileModal.hidden = false;
});

document.getElementById('close-profile').addEventListener('click', () => {
  profileModal.hidden = true;
});

avatarPicker.querySelectorAll('.avatar-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedAvatarTemp = btn.dataset.avatar;
    avatarPicker.querySelectorAll('.avatar-opt').forEach((b) => {
      b.classList.toggle('is-selected', b === btn);
    });
  });
});

saveProfileBtn.addEventListener('click', () => {
  userProfile.name = profileNameInput.value.trim().slice(0, 18) || 'Player 1';
  userProfile.avatar = selectedAvatarTemp || '👑';
  saveProfile();
  onlinePlayerName.value = userProfile.name;
  profileModal.hidden = true;
});

// Game Screen Listeners
function performExitToMenu() {
  exitConfirmModal.hidden = true;
  clearTimeout(botTimer);
  sessionId += 1;
  isAnimating = false;

  if (online.active) {
    const isFinished = !online.room || online.room.status === 'FINISHED';
    // Keep seat alive on server so player can rejoin the running room from the Home Screen
    disconnectOnline(isFinished, !isFinished);
  } else if (gameState.phase === 'GAME_OVER') {
    localMatchInProgress = false;
  }
  // If local game is still running, localMatchInProgress stays true so user can Resume

  showHomeScreen();
}

btnHomeMenu.addEventListener('click', () => {
  const onlineRunning =
    online.active && online.room && online.room.status === 'PLAYING' && gameState.phase !== 'GAME_OVER';
  const localRunning =
    !online.active && localMatchInProgress && gameState && gameState.phase !== 'GAME_OVER';

  if (onlineRunning) {
    exitConfirmMessage.innerHTML =
      `Room <strong>${escapeHtml(online.roomCode)}</strong> is still running. ` +
      `Do you want to exit to the main menu? You can rejoin the running game anytime from the menu.`;
    exitConfirmModal.hidden = false;
    return;
  }

  if (localRunning) {
    exitConfirmMessage.textContent =
      'You have a game in progress. Do you want to exit to the main menu? You can resume it anytime from the menu.';
    exitConfirmModal.hidden = false;
    return;
  }

  performExitToMenu();
});

closeExitConfirm.addEventListener('click', () => {
  exitConfirmModal.hidden = true;
});
cancelExitBtn.addEventListener('click', () => {
  exitConfirmModal.hidden = true;
});
confirmExitBtn.addEventListener('click', performExitToMenu);

diceBtn.addEventListener('click', onDiceClick);

toggleAutoMove.addEventListener('change', () => {
  gameState.options.autoMoveSingle = toggleAutoMove.checked;
  lastOptions.autoMoveSingle = toggleAutoMove.checked;
});

btnSound.addEventListener('click', toggleSoundState);

btnRules.addEventListener('click', () => {
  rulesModal.hidden = false;
});
document.getElementById('close-rules').addEventListener('click', () => {
  rulesModal.hidden = true;
});
document.getElementById('ok-rules').addEventListener('click', () => {
  rulesModal.hidden = true;
});

btnNewGame.addEventListener('click', () => openSetupModal());
document.getElementById('close-setup').addEventListener('click', () => {
  setupModal.hidden = true;
});
document.getElementById('cancel-setup').addEventListener('click', () => {
  setupModal.hidden = true;
});

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
});

document.getElementById('start-match-btn').addEventListener('click', () => {
  const configs = [];
  playerConfigRows.querySelectorAll('.player-config-row').forEach((row) => {
    const color = row.dataset.color;
    const name = row.querySelector('.cfg-name').value.trim() || COLOR_META[color].label;
    const type = row.querySelector('.cfg-type').value;
    configs.push({ color, name, type });
  });

  const activeCount = configs.filter((c) => c.type !== 'off').length;
  if (activeCount < 2) {
    setupError.hidden = false;
    return;
  }

  setupModal.hidden = true;
  victoryModal.hidden = true;
  startNewLocalGame(configs, {
    threeSixesForfeit: optThreeSixes.checked,
    autoMoveSingle: optAutoMove.checked,
  }, true);
});

// Online Modal Events
function openOnlineModal() {
  onlineError.hidden = true;
  renderOnlineLobby();
  onlineModal.hidden = false;
}

btnOnline.addEventListener('click', openOnlineModal);
onlineStatusPill.addEventListener('click', openOnlineModal);
document.getElementById('close-online').addEventListener('click', () => {
  onlineModal.hidden = true;
});

createRoomBtn.addEventListener('click', async () => {
  try {
    onlineError.hidden = true;
    createRoomBtn.disabled = true;
    const hostName = onlinePlayerName.value.trim() || userProfile.name || 'Host';
    const data = await apiRequest('/api/rooms', 'POST', { hostName });
    connectToRoomStream(data.roomCode, data.playerId, data.color, data.room);
  } catch (err) {
    onlineError.textContent = err.message;
    onlineError.hidden = false;
  } finally {
    createRoomBtn.disabled = false;
  }
});

joinRoomBtn.addEventListener('click', async () => {
  try {
    onlineError.hidden = true;
    const code = joinRoomCode.value.trim().toUpperCase();
    if (!code || code.length < 4) {
      throw new Error('Please enter a valid room code.');
    }
    joinRoomBtn.disabled = true;
    const name = onlinePlayerName.value.trim() || userProfile.name || 'Friend';
    const data = await apiRequest(`/api/rooms/${encodeURIComponent(code)}/join`, 'POST', { name });
    connectToRoomStream(data.roomCode, data.playerId, data.color, data.room);
  } catch (err) {
    onlineError.textContent = err.message;
    onlineError.hidden = false;
  } finally {
    joinRoomBtn.disabled = false;
  }
});

joinRoomCode.addEventListener('input', () => {
  joinRoomCode.value = joinRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});

lobbyThreeSixes.addEventListener('change', async () => {
  if (!online.active) return;
  try {
    await apiRequest(`/api/rooms/${online.roomCode}/options`, 'POST', {
      playerId: online.playerId,
      threeSixesForfeit: lobbyThreeSixes.checked,
    });
  } catch (err) {
    onlineError.textContent = err.message;
    onlineError.hidden = false;
  }
});

startOnlineBtn.addEventListener('click', async () => {
  if (!online.active) return;
  try {
    onlineError.hidden = true;
    await apiRequest(`/api/rooms/${online.roomCode}/start`, 'POST', {
      playerId: online.playerId,
    });
  } catch (err) {
    onlineError.textContent = err.message;
    onlineError.hidden = false;
  }
});

leaveRoomBtn.addEventListener('click', () => {
  onlineModal.hidden = true;
  disconnectOnline(true);
  showHomeScreen();
});

async function copyWithFeedback(btn, text) {
  const original = btn.textContent;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied!';
  } catch {
    btn.textContent = text;
  }
  setTimeout(() => {
    btn.textContent = original;
  }, 1500);
}

copyCodeBtn.addEventListener('click', () => {
  if (online.roomCode) copyWithFeedback(copyCodeBtn, online.roomCode);
});

copyLinkBtn.addEventListener('click', () => {
  if (online.roomCode) {
    const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(online.roomCode)}`;
    copyWithFeedback(copyLinkBtn, inviteUrl);
  }
});

victoryRematchBtn.addEventListener('click', async () => {
  if (online.active) {
    try {
      await apiRequest(`/api/rooms/${online.roomCode}/lobby`, 'POST', {
        playerId: online.playerId,
      });
    } catch (err) {
      setStatus('Error', err.message);
    }
    return;
  }
  victoryModal.hidden = true;
  clearConfetti();
  startNewLocalGame(lastConfigs, lastOptions, true);
});

victorySetupBtn.addEventListener('click', () => {
  victoryModal.hidden = true;
  clearConfetti();
  localMatchInProgress = false;
  if (online.active) {
    disconnectOnline(true, false);
  }
  showHomeScreen();
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (
    !setupModal.hidden ||
    !rulesModal.hidden ||
    !victoryModal.hidden ||
    !onlineModal.hidden ||
    !profileModal.hidden ||
    !exitConfirmModal.hidden
  ) {
    if (e.key === 'Escape') {
      setupModal.hidden = true;
      rulesModal.hidden = true;
      onlineModal.hidden = true;
      profileModal.hidden = true;
      exitConfirmModal.hidden = true;
    }
    return;
  }
  if (gameScreen.hidden) return;
  if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (!canLocalUserAct()) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (gameState.phase === 'ROLL') {
      onDiceClick();
    }
  } else if (['1', '2', '3', '4'].includes(e.key) && gameState.phase === 'MOVE') {
    const idx = Number(e.key) - 1;
    const legal = getLegalMoves(gameState).some((m) => m.tokenIndex === idx);
    if (legal) {
      onTokenClick(getCurrentPlayer(gameState).color, idx);
    }
  }
});

// Initialize app
async function init() {
  renderBoardSvg();
  renderProfileUi();
  showHomeScreen();

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room')?.trim().toUpperCase();

  const savedRaw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (savedRaw) {
    try {
      const saved = JSON.parse(savedRaw);
      if (saved.roomCode && saved.playerId && (!urlRoom || urlRoom === saved.roomCode)) {
        if (saved.exitedToMenu) {
          // Verify room still exists and is running/lobby before showing Rejoin banner
          const info = await apiRequest(`/api/rooms/${encodeURIComponent(saved.roomCode)}`);
          const room = info.room;
          if (room && room.status !== 'FINISHED') {
            pendingRejoin = {
              roomCode: saved.roomCode,
              playerId: saved.playerId,
              color: null,
              status: room.status,
              turnNumber: room.gameState?.turnNumber || null,
            };
            renderResumeBanner();
          } else {
            sessionStorage.removeItem(SESSION_STORAGE_KEY);
          }
          return;
        }
        const data = await apiRequest(
          `/api/rooms/${encodeURIComponent(saved.roomCode)}/join`,
          'POST',
          { playerId: saved.playerId }
        );
        connectToRoomStream(data.roomCode, data.playerId, data.color, data.room);
        return;
      }
    } catch {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  }

  if (urlRoom) {
    joinRoomCode.value = urlRoom;
    onlinePlayerName.value = userProfile.name === 'Player 1' ? 'Friend' : userProfile.name;
    openOnlineModal();
  }
}

// Unlock Web Audio API on the first user gesture so MP3 sounds play reliably
// even after async dice/hop animations, during AI bot turns, and over online SSE.
function setupAudioUnlock() {
  const unlockOnce = () => {
    soundManager.unlock();
  };
  document.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
  document.addEventListener('keydown', unlockOnce, { once: true, passive: true });
  document.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
}

setupAudioUnlock();
init();
