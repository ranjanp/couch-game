// Mobile Flight-Stick Cockpit Controller for Stardrift (powered by /shared/controller-kit.js)

import {
  extractRoomCode, vibrate, armWakeLock, toggleFullscreen, createControllerClient,
  bindVirtualStick, bindHoldButton, renderColorSwatches, renderReactionBar,
  bindJoinForm, bindDebouncedNameInput, bindKeyboardFallback,
} from "/shared/controller-kit.js";
import { SQUAD_PALETTES, SHIP_MODELS, WEAPONS, GAME_MODES, REACTIONS } from "../shared/constants.js";

const SECTOR_LABELS = [
  { val: "rotate", label: "Rotate All" },
  { val: 0, label: "Binary Nebula" },
  { val: 1, label: "Singularity Core" },
  { val: 2, label: "Hypergate" },
  { val: 3, label: "Solar Forge" },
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
const shipPreview = document.getElementById("ship-preview");
const nameInput = document.getElementById("name-input");
const shipPrev = document.getElementById("ship-prev");
const shipNext = document.getElementById("ship-next");
const shipNameEl = document.getElementById("ship-name");
const shipDescEl = document.getElementById("ship-desc");
const swatchesEl = document.getElementById("color-swatches");
const btnReady = document.getElementById("btn-ready");
const vipPanel = document.getElementById("vip-panel");
const vipModeBtn = document.getElementById("vip-mode");
const vipSectorBtn = document.getElementById("vip-sector");
const vipAddBotBtn = document.getElementById("vip-add-bot");
const vipRemBotBtn = document.getElementById("vip-rem-bot");
const vipStartBtn = document.getElementById("vip-start");
const matchEndNote = document.getElementById("match-end-note");

const padSwatch = document.getElementById("pad-swatch");
const padName = document.getElementById("pad-name");
const padScore = document.getElementById("pad-score");
const hullStatusEl = document.getElementById("hull-status");
const hullTextEl = document.getElementById("hull-text");
const ejectBarWrap = document.getElementById("eject-bar-wrap");
const ejectBarFill = document.getElementById("eject-bar-fill");
const weaponPillEl = document.getElementById("weapon-pill");
const btnBackHangar = document.getElementById("btn-back-hangar");
const btnPadFs = document.getElementById("btn-pad-fs");
const btnDash = document.getElementById("btn-dash");
const btnFire = document.getElementById("btn-fire");
const fireIconEl = document.getElementById("fire-icon");
const fireLabelEl = document.getElementById("fire-label");
const fireSubEl = document.getElementById("fire-sub");
const deadOverlay = document.getElementById("dead-overlay");
const reactionRow = document.getElementById("reaction-row");

let wantFlightTest = false;
const input = { x: 0, y: 0, fire: false, dash: false };
const me = {
  id: null, name: "ORION", colorIdx: 0, shipIdx: 0, ready: false, vip: false,
  phase: "lobby", mode: "dogfight", sectorMode: "rotate",
  state: "ship", ejectPct: 0, weapon: null, ammo: 0, shield: false, dashReady: true, score: 0,
};

const HAPTICS = {
  fire: 12, dash: 20, core: 10, pickup: [18, 20, 28],
  deflect: [35, 25, 55], eject: [70, 35, 70], warp: [25, 20, 45], kill: [30, 25, 45], hurt: 45, death: 190,
};

function showView(active) {
  for (const el of [viewJoin, viewConnecting, viewLobby, viewPad]) {
    el.classList.toggle("hidden", el !== active);
  }
}

const client = createControllerClient({
  storagePrefix: "stardrift",
  onOpen: () => client.pushInput(input, true),
  onReconnecting: (code, isRetry) => {
    showView(viewConnecting);
    connectMsgEl.textContent = isRetry ? "Re-linking transponder…" : `Joining sector ${code}…`;
  },
  onError: (msg, code) => {
    joinErrorEl.textContent = msg;
    joinErrorEl.classList.remove("hidden");
    codeInput.value = code;
    showView(viewJoin);
  },
  onYou: (m) => {
    Object.assign(me, {
      id: m.id, name: m.name, colorIdx: m.colorIdx, shipIdx: m.shipIdx,
      ready: m.ready, vip: m.vip, phase: m.phase, mode: m.mode, sectorMode: m.sectorMode,
    });
    syncUI();
  },
  onMeta: (m) => {
    me.phase = m.phase; me.mode = m.mode; me.sectorMode = m.sectorMode;
    syncUI();
  },
  onStatus: (m) => {
    Object.assign(me, {
      state: m.state || "ship",
      ejectPct: m.ejectPct || 0,
      weapon: m.weapon || null,
      ammo: m.ammo || 0,
      shield: Boolean(m.shield),
      dashReady: m.dashReady !== false,
      score: m.score ?? me.score,
    });
    if (m.phase) me.phase = m.phase;
    if (m.mode) me.mode = m.mode;
    if (m.haptic && HAPTICS[m.haptic]) vibrate(HAPTICS[m.haptic]);
    syncUI();
  },
});

function renderShipSvg() {
  const pal = SQUAD_PALETTES[me.colorIdx] || SQUAD_PALETTES[0];
  let hull = "";
  switch (me.shipIdx) {
    case 0:
      hull = `<polygon points="104,40 34,12 46,40 34,68" fill="${pal.primary}" stroke="${pal.light}" stroke-width="3"/>`;
      break;
    case 1:
      hull = `<polygon points="104,40 68,30 42,8 28,16 42,40 28,64 42,72 68,50" fill="${pal.primary}" stroke="${pal.light}" stroke-width="3"/>`;
      break;
    case 2:
      hull = `<polygon points="108,40 30,14 38,31 24,40 38,49 30,66" fill="${pal.primary}" stroke="${pal.light}" stroke-width="3"/>`;
      break;
    case 3:
      hull = `<polygon points="100,26 100,35 80,35 80,45 100,45 100,54 64,68 28,60 28,20 64,12" fill="${pal.primary}" stroke="${pal.light}" stroke-width="3"/>`;
      break;
    case 4:
      hull = `<circle cx="62" cy="40" r="28" fill="${pal.primary}" stroke="${pal.light}" stroke-width="3"/><circle cx="62" cy="40" r="15" fill="${pal.dark}"/><rect x="78" y="34" width="22" height="12" rx="4" fill="${pal.light}"/>`;
      break;
    case 5:
      hull = `<polygon points="102,20 32,14 32,31 68,31 68,49 32,49 32,66 102,60 80,40" fill="${pal.primary}" stroke="${pal.light}" stroke-width="3"/>`;
      break;
  }
  shipPreview.innerHTML = `
    <svg viewBox="0 0 124 80" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="62" cy="40" rx="52" ry="28" fill="${pal.glow}" opacity="0.28"/>
      ${hull}
      <ellipse cx="68" cy="40" rx="11" ry="6.5" fill="#101936"/>
      <circle cx="71" cy="38" r="2.8" fill="#ffffff"/>
    </svg>
  `;
}

function syncUI() {
  const pal = SQUAD_PALETTES[me.colorIdx] || SQUAD_PALETTES[0];
  document.documentElement.style.setProperty("--accent", pal.primary);
  document.documentElement.style.setProperty("--accent-light", pal.light);
  document.documentElement.style.setProperty("--accent-glow", pal.glow);
  padSwatch.style.background = pal.primary;
  renderShipSvg();

  lobbyRoomTag.textContent = client.getRoomCode();
  if (document.activeElement !== nameInput) nameInput.value = me.name;
  const shipObj = SHIP_MODELS[me.shipIdx] || SHIP_MODELS[0];
  shipNameEl.textContent = shipObj.name;
  shipDescEl.textContent = shipObj.desc;
  [...swatchesEl.children].forEach((b, i) => b.classList.toggle("active", i === me.colorIdx));

  btnReady.classList.toggle("is-ready", me.ready);
  btnReady.textContent = me.ready ? "✓ READY FOR LAUNCH!" : "TAP WHEN READY";

  vipPanel.classList.toggle("hidden", !me.vip);
  const gm = GAME_MODES.find((g) => g.id === me.mode);
  vipModeBtn.textContent = `Mode: ${gm ? gm.name : me.mode}`;
  const secObj = SECTOR_LABELS.find((s) => s.val === me.sectorMode) || SECTOR_LABELS[0];
  vipSectorBtn.textContent = me.mode === "boss" ? "Sector: Dreadnought" : `Sector: ${secObj.label}`;
  vipSectorBtn.disabled = me.mode === "boss";
  vipStartBtn.textContent = me.phase === "match_end" ? "LAUNCH AGAIN" : "LAUNCH MISSION";
  matchEndNote.classList.toggle("hidden", me.phase !== "match_end");

  padName.textContent = me.shield ? `🛡️ ${me.name}` : me.name;
  padScore.textContent = me.mode === "heist" ? `💎 ${me.score}` : String(me.score);

  const isEjected = me.state === "pilot";
  hullStatusEl.classList.toggle("ejected", isEjected);
  ejectBarWrap.classList.toggle("hidden", !isEjected);
  if (isEjected) {
    hullTextEl.textContent = me.mode === "boss" ? "⚠️ EJECTED · FLY TO ALLY!" : "⚠️ EJECTED · SURVIVE!";
    ejectBarFill.style.width = `${Math.round(me.ejectPct * 100)}%`;
  } else {
    hullTextEl.textContent = me.shield ? "🛡️ SHIELD ACTIVE" : "HULL ONLINE";
  }

  btnDash.classList.toggle("cooldown", !me.dashReady || isEjected);
  btnFire.classList.toggle("ejected-dim", isEjected);

  if (me.weapon && WEAPONS[me.weapon]) {
    const w = WEAPONS[me.weapon];
    weaponPillEl.textContent = `${w.icon} ${w.short} ×${me.ammo}`;
    weaponPillEl.style.borderColor = w.color;
    weaponPillEl.style.color = w.color;
    btnFire.classList.add("special");
    fireIconEl.textContent = w.icon;
    fireLabelEl.textContent = w.short;
    fireSubEl.textContent = `${me.ammo} LEFT`;
  } else {
    weaponPillEl.textContent = "✦ PLASMA";
    weaponPillEl.style.borderColor = "";
    weaponPillEl.style.color = "";
    btnFire.classList.remove("special");
    fireIconEl.textContent = "✦";
    fireLabelEl.textContent = "FIRE";
    fireSubEl.textContent = isEjected ? "PILOT EJECTED" : "PLASMA CANNON";
  }

  const inMission = me.phase === "countdown" || me.phase === "playing" || me.phase === "round_end";
  if (inMission) {
    wantFlightTest = false;
    showView(viewPad);
    btnBackHangar.classList.add("hidden");
  } else if (wantFlightTest && me.phase === "lobby") {
    showView(viewPad);
    btnBackHangar.classList.remove("hidden");
  } else {
    showView(viewLobby);
  }

  const showDead = me.phase === "playing" && me.state === "dead" && (me.mode === "dogfight" || me.mode === "boss");
  deadOverlay.classList.toggle("hidden", !showDead);
}

// --- Bindings ---

renderColorSwatches(swatchesEl, SQUAD_PALETTES, (idx) => {
  me.colorIdx = idx;
  client.send({ t: "custom", colorIdx: idx });
  syncUI();
});

renderReactionBar(reactionRow, REACTIONS, (emoji) => client.send({ t: "react", emoji }));

shipPrev.onclick = () => {
  vibrate(12);
  me.shipIdx = (me.shipIdx - 1 + SHIP_MODELS.length) % SHIP_MODELS.length;
  client.send({ t: "custom", shipIdx: me.shipIdx });
  syncUI();
};
shipNext.onclick = () => {
  vibrate(12);
  me.shipIdx = (me.shipIdx + 1) % SHIP_MODELS.length;
  client.send({ t: "custom", shipIdx: me.shipIdx });
  syncUI();
};

bindDebouncedNameInput(nameInput, (val) => { me.name = val; client.send({ t: "custom", name: val }); });

btnReady.onclick = () => {
  armWakeLock(); vibrate(22); me.ready = !me.ready;
  client.send({ t: "custom", ready: me.ready }); syncUI();
};
btnPractice.onclick = () => { armWakeLock(); vibrate(15); wantFlightTest = true; syncUI(); };
btnBackHangar.onclick = () => { wantFlightTest = false; syncUI(); };
btnPadFs.onclick = toggleFullscreen;

vipModeBtn.onclick = () => {
  vibrate(15);
  const idx = GAME_MODES.findIndex((g) => g.id === me.mode);
  client.send({ t: "vip", cmd: "mode", value: GAME_MODES[(idx + 1) % GAME_MODES.length].id });
};
vipSectorBtn.onclick = () => {
  vibrate(15);
  const idx = SECTOR_LABELS.findIndex((s) => s.val === me.sectorMode);
  client.send({ t: "vip", cmd: "sector", value: SECTOR_LABELS[(idx + 1) % SECTOR_LABELS.length].val });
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

bindHoldButton(btnFire, (down) => { input.fire = down; client.pushInput(input); });
bindHoldButton(btnDash, (down) => { input.dash = down; client.pushInput(input); });

bindKeyboardFallback([nameInput, codeInput], (kbDown) => {
  const left = kbDown.has("ArrowLeft") || kbDown.has("KeyA");
  const right = kbDown.has("ArrowRight") || kbDown.has("KeyD");
  const up = kbDown.has("ArrowUp") || kbDown.has("KeyW");
  const down = kbDown.has("ArrowDown") || kbDown.has("KeyS");
  input.x = (right ? 1 : 0) - (left ? 1 : 0);
  input.y = (down ? 1 : 0) - (up ? 1 : 0);
  input.fire = kbDown.has("Space") || kbDown.has("KeyX") || kbDown.has("KeyJ");
  input.dash = kbDown.has("ShiftLeft") || kbDown.has("ShiftRight") || kbDown.has("KeyC") || kbDown.has("KeyK");
  btnFire.classList.toggle("down", input.fire);
  btnDash.classList.toggle("down", input.dash);
  client.pushInput(input);
});

const initialCode = extractRoomCode();
if (initialCode) client.connect(initialCode);
else { showView(viewJoin); codeInput.focus(); }
