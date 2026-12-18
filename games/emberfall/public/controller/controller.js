// Mobile Phone Controller for Emberfall (powered by /shared/controller-kit.js)

import {
  extractRoomCode, vibrate, armWakeLock, toggleFullscreen, createControllerClient,
  bindVirtualStick, bindHoldButton, renderColorSwatches, renderReactionBar,
  bindJoinForm, bindDebouncedNameInput, bindKeyboardFallback,
} from "/shared/controller-kit.js";
import { ARCHER_PALETTES, HATS, ARROW_TYPES, GAME_MODES, REACTIONS } from "../shared/constants.js";

const ARENA_LABELS = [
  { val: "rotate", label: "Rotate All" },
  { val: 0, label: "Twilight Keep" },
  { val: 1, label: "Sunken Sanctum" },
  { val: 2, label: "Cinder Foundry" },
  { val: 3, label: "Frostspire" },
  { val: 4, label: "Astral" },
];

const viewJoin = document.getElementById("view-join");
const viewConnecting = document.getElementById("view-connecting");
const viewLobby = document.getElementById("view-lobby");
const viewPad = document.getElementById("view-pad");

const joinErrorEl = document.getElementById("join-error");
const codeInput = document.getElementById("code-input");
const btnJoinRoom = document.getElementById("btn-join-room");
const connectMsgEl = document.getElementById("connect-msg");

const lobbyRoomTag = document.getElementById("lobby-room-tag");
const btnPractice = document.getElementById("btn-practice");
const avatarPreview = document.getElementById("avatar-preview");
const nameInput = document.getElementById("name-input");
const hatPrev = document.getElementById("hat-prev");
const hatNext = document.getElementById("hat-next");
const hatNameEl = document.getElementById("hat-name");
const swatchesEl = document.getElementById("color-swatches");
const btnReady = document.getElementById("btn-ready");
const vipPanel = document.getElementById("vip-panel");
const vipModeBtn = document.getElementById("vip-mode");
const vipArenaBtn = document.getElementById("vip-arena");
const vipAddBotBtn = document.getElementById("vip-add-bot");
const vipRemBotBtn = document.getElementById("vip-rem-bot");
const vipStartBtn = document.getElementById("vip-start");
const matchEndNote = document.getElementById("match-end-note");

const padSwatch = document.getElementById("pad-swatch");
const padName = document.getElementById("pad-name");
const padScore = document.getElementById("pad-score");
const padBadges = document.getElementById("pad-badges");
const padQuiver = document.getElementById("pad-quiver");
const btnBackCustom = document.getElementById("btn-back-custom");
const btnPadFs = document.getElementById("btn-pad-fs");
const btnDash = document.getElementById("btn-dash");
const btnShoot = document.getElementById("btn-shoot");
const btnJump = document.getElementById("btn-jump");
const deadOverlay = document.getElementById("dead-overlay");
const reactionRow = document.getElementById("reaction-row");

let wantPracticePad = false;
const input = { x: 0, y: 0, j: false, s: false, d: false };
const me = {
  id: null, name: "ARCHER", colorIdx: 0, hatIdx: 0, ready: false, vip: false,
  phase: "lobby", mode: "last_archer", arenaMode: "rotate",
  alive: true, quiver: ["normal", "normal", "normal"], shield: false, wings: false, dashReady: true, hasCrown: false, score: 0,
};

const HAPTICS = {
  shoot: 16, dash: 22, pickup: 14,
  catch: [35, 25, 60], kill: [30, 30, 45], hurt: [55, 35, 55], death: 170,
};

function showView(active) {
  for (const el of [viewJoin, viewConnecting, viewLobby, viewPad]) {
    el.classList.toggle("hidden", el !== active);
  }
}

const client = createControllerClient({
  storagePrefix: "emberfall",
  onOpen: () => client.pushInput(input, true),
  onReconnecting: (code, isRetry) => {
    showView(viewConnecting);
    connectMsgEl.textContent = isRetry ? "Reconnecting…" : `Joining room ${code}…`;
  },
  onError: (msg, code) => {
    joinErrorEl.textContent = msg;
    joinErrorEl.classList.remove("hidden");
    codeInput.value = code;
    showView(viewJoin);
  },
  onYou: (m) => {
    Object.assign(me, {
      id: m.id, name: m.name, colorIdx: m.colorIdx, hatIdx: m.hatIdx,
      ready: m.ready, vip: m.vip, phase: m.phase, mode: m.mode, arenaMode: m.arenaMode,
    });
    syncUI();
  },
  onMeta: (m) => {
    me.phase = m.phase; me.mode = m.mode; me.arenaMode = m.arenaMode;
    syncUI();
  },
  onStatus: (m) => {
    me.alive = m.alive;
    me.quiver = m.quiver || [];
    me.shield = Boolean(m.shield);
    me.wings = Boolean(m.wings);
    me.dashReady = m.dashReady !== false;
    me.score = m.score ?? me.score;
    me.hasCrown = Boolean(m.hasCrown);
    if (m.phase) me.phase = m.phase;
    if (m.haptic && HAPTICS[m.haptic]) vibrate(HAPTICS[m.haptic]);
    syncUI();
  },
});

function renderAvatarSvg() {
  const pal = ARCHER_PALETTES[me.colorIdx] || ARCHER_PALETTES[0];
  let hatSvg = "";
  switch (me.hatIdx) {
    case 0: hatSvg = `<path d="M22 36 A18 18 0 0 1 58 36 L16 36 Z" fill="${pal.primary}"/><rect x="34" y="19" width="16" height="4" rx="2" fill="${pal.light}"/>`; break;
    case 1: hatSvg = `<path d="M24 35 A16 16 0 0 1 56 35 Z" fill="#8a96b3"/><path d="M26 30 Q10 20 18 8 L28 24 Z" fill="#f2ede1"/><path d="M54 30 Q70 20 62 8 L52 24 Z" fill="#f2ede1"/>`; break;
    case 2: hatSvg = `<ellipse cx="40" cy="28" rx="24" ry="5" fill="${pal.dark}"/><polygon points="24,28 56,28 34,4" fill="${pal.primary}"/><rect x="25" y="24" width="30" height="4" fill="#ffd43b"/>`; break;
    case 3: hatSvg = `<rect x="24" y="21" width="32" height="17" rx="7" fill="#adb8d1"/><ellipse cx="38" cy="16" rx="16" ry="6" transform="rotate(-12 38 16)" fill="${pal.primary}"/>`; break;
    case 4: hatSvg = `<polygon points="24,30 22,10 36,24" fill="${pal.primary}"/><polygon points="56,30 58,10 44,24" fill="${pal.primary}"/><polygon points="26,28 25,16 33,24" fill="${pal.light}"/><polygon points="54,28 55,16 47,24" fill="${pal.light}"/>`; break;
    case 5: hatSvg = `<path d="M22 34 A18 18 0 0 1 58 34 Z" fill="#2b3042"/><polygon points="40,22 28,8 40,16 52,8" fill="#ffd43b"/>`; break;
    case 6: hatSvg = `<path d="M26 28 Q14 10 24 8 L40 24 Z" fill="${pal.primary}"/><path d="M54 28 Q66 10 56 8 L40 24 Z" fill="${pal.light}"/><circle cx="24" cy="8" r="4" fill="#ffd43b"/><circle cx="56" cy="8" r="4" fill="#ffd43b"/>`; break;
    case 7: hatSvg = `<ellipse cx="40" cy="14" rx="16" ry="4.5" fill="none" stroke="${pal.light}" stroke-width="3.5"/><rect x="25" y="30" width="30" height="7" rx="3" fill="${pal.primary}"/>`; break;
  }
  avatarPreview.innerHTML = `
    <svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
      <circle cx="40" cy="44" r="34" fill="${pal.glow}" opacity="0.35"/>
      <rect x="24" y="45" width="32" height="28" rx="9" fill="${pal.primary}"/>
      <rect x="24" y="57" width="32" height="5" fill="#262230"/>
      <rect x="42" y="56" width="6" height="7" rx="1" fill="#ffd43b"/>
      <circle cx="40" cy="36" r="15" fill="#1c1f2e"/>
      <rect x="36" y="32" width="5" height="6" rx="1.5" fill="#ffffff"/>
      <rect x="45" y="32" width="5" height="6" rx="1.5" fill="#ffffff"/>
      ${hatSvg}
    </svg>
  `;
}

function syncUI() {
  const pal = ARCHER_PALETTES[me.colorIdx] || ARCHER_PALETTES[0];
  document.documentElement.style.setProperty("--accent", pal.primary);
  document.documentElement.style.setProperty("--accent-light", pal.light);
  document.documentElement.style.setProperty("--accent-glow", pal.glow);
  padSwatch.style.background = pal.primary;
  renderAvatarSvg();

  lobbyRoomTag.textContent = client.getRoomCode();
  if (document.activeElement !== nameInput) nameInput.value = me.name;
  hatNameEl.textContent = HATS[me.hatIdx]?.name || "Archer";
  [...swatchesEl.children].forEach((b, i) => b.classList.toggle("active", i === me.colorIdx));

  btnReady.classList.toggle("is-ready", me.ready);
  btnReady.textContent = me.ready ? "✓ READY!" : "TAP WHEN READY";

  vipPanel.classList.toggle("hidden", !me.vip);
  const modeObj = GAME_MODES.find((g) => g.id === me.mode);
  vipModeBtn.textContent = `Mode: ${modeObj ? modeObj.name : me.mode}`;
  const arenaObj = ARENA_LABELS.find((a) => a.val === me.arenaMode) || ARENA_LABELS[0];
  vipArenaBtn.textContent = `Arena: ${arenaObj.label}`;
  vipStartBtn.textContent = me.phase === "match_end" ? "PLAY AGAIN" : "START MATCH";
  matchEndNote.classList.toggle("hidden", me.phase !== "match_end");

  padName.textContent = me.name;
  padScore.textContent = String(me.score);
  padBadges.textContent = `${me.hasCrown ? "👑" : ""}${me.shield ? "🛡️" : ""}${me.wings ? "🪽" : ""}`;
  btnDash.classList.toggle("cooldown", !me.dashReady);

  if (me.quiver.length === 0) {
    padQuiver.innerHTML = `<span class="quiver-empty">EMPTY · PICK UP ARROWS!</span>`;
  } else {
    padQuiver.replaceChildren(...me.quiver.map((type, idx) => {
      const info = ARROW_TYPES[type] || ARROW_TYPES.normal;
      const pip = document.createElement("span");
      pip.className = `quiver-pip${idx === me.quiver.length - 1 ? " next" : ""}`;
      pip.style.borderColor = info.color;
      pip.style.color = info.color;
      pip.textContent = info.icon;
      return pip;
    }));
  }

  const inMatch = me.phase === "countdown" || me.phase === "playing" || me.phase === "round_end";
  if (inMatch) {
    wantPracticePad = false;
    showView(viewPad);
    btnBackCustom.classList.add("hidden");
  } else if (wantPracticePad && me.phase === "lobby") {
    showView(viewPad);
    btnBackCustom.classList.remove("hidden");
  } else {
    showView(viewLobby);
  }

  const showDead = me.phase === "playing" && !me.alive && me.mode === "last_archer";
  deadOverlay.classList.toggle("hidden", !showDead);
}

// --- Bindings ---

renderColorSwatches(swatchesEl, ARCHER_PALETTES, (idx) => {
  me.colorIdx = idx;
  client.send({ t: "custom", colorIdx: idx });
  syncUI();
});

renderReactionBar(reactionRow, REACTIONS, (emoji) => client.send({ t: "react", emoji }));

hatPrev.onclick = () => {
  vibrate(12);
  me.hatIdx = (me.hatIdx - 1 + HATS.length) % HATS.length;
  client.send({ t: "custom", hatIdx: me.hatIdx });
  syncUI();
};
hatNext.onclick = () => {
  vibrate(12);
  me.hatIdx = (me.hatIdx + 1) % HATS.length;
  client.send({ t: "custom", hatIdx: me.hatIdx });
  syncUI();
};

bindDebouncedNameInput(nameInput, (val) => {
  me.name = val;
  client.send({ t: "custom", name: val });
});

btnReady.onclick = () => {
  armWakeLock();
  vibrate(25);
  me.ready = !me.ready;
  client.send({ t: "custom", ready: me.ready });
  syncUI();
};
btnPractice.onclick = () => { armWakeLock(); vibrate(15); wantPracticePad = true; syncUI(); };
btnBackCustom.onclick = () => { wantPracticePad = false; syncUI(); };
btnPadFs.onclick = toggleFullscreen;

vipModeBtn.onclick = () => {
  vibrate(15);
  const idx = GAME_MODES.findIndex((g) => g.id === me.mode);
  client.send({ t: "vip", cmd: "mode", value: GAME_MODES[(idx + 1) % GAME_MODES.length].id });
};
vipArenaBtn.onclick = () => {
  vibrate(15);
  const idx = ARENA_LABELS.findIndex((a) => a.val === me.arenaMode);
  client.send({ t: "vip", cmd: "arena", value: ARENA_LABELS[(idx + 1) % ARENA_LABELS.length].val });
};
vipAddBotBtn.onclick = () => { vibrate(15); client.send({ t: "vip", cmd: "addBot" }); };
vipRemBotBtn.onclick = () => { vibrate(15); client.send({ t: "vip", cmd: "removeBot" }); };
vipStartBtn.onclick = () => { armWakeLock(); vibrate([25, 25, 45]); client.send({ t: "vip", cmd: "start" }); };

bindJoinForm({ codeInput, joinBtn: btnJoinRoom, errorEl: joinErrorEl, onSubmit: (code) => client.connect(code) });

bindVirtualStick({
  zoneEl: document.getElementById("stick-zone"),
  baseEl: document.getElementById("stick-base"),
  knobEl: document.getElementById("stick-knob"),
  onChange: (x, y) => { input.x = x; input.y = y; client.pushInput(input); },
});

bindHoldButton(btnJump, (down) => { input.j = down; client.pushInput(input); });
bindHoldButton(btnShoot, (down) => { input.s = down; client.pushInput(input); });
bindHoldButton(btnDash, (down) => { input.d = down; client.pushInput(input); });

bindKeyboardFallback([nameInput, codeInput], (kbDown) => {
  const left = kbDown.has("ArrowLeft") || kbDown.has("KeyA");
  const right = kbDown.has("ArrowRight") || kbDown.has("KeyD");
  const up = kbDown.has("ArrowUp") || kbDown.has("KeyW");
  const down = kbDown.has("ArrowDown") || kbDown.has("KeyS");
  input.x = (right ? 1 : 0) - (left ? 1 : 0);
  input.y = (down ? 1 : 0) - (up ? 1 : 0);
  input.j = kbDown.has("Space") || kbDown.has("KeyZ");
  input.s = kbDown.has("KeyX") || kbDown.has("KeyJ") || kbDown.has("ShiftLeft") || kbDown.has("ShiftRight");
  input.d = kbDown.has("KeyC") || kbDown.has("KeyK");
  btnJump.classList.toggle("down", input.j);
  btnShoot.classList.toggle("down", input.s);
  btnDash.classList.toggle("down", input.d);
  client.pushInput(input);
});

const initialCode = extractRoomCode();
if (initialCode) client.connect(initialCode);
else { showView(viewJoin); codeInput.focus(); }
