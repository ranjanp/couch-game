// Mobile phone controller for Bento Blades (powered by /shared/controller-kit.js)

import {
  extractRoomCode, vibrate, armWakeLock, toggleFullscreen, createControllerClient,
  bindVirtualStick, bindHoldButton, renderColorSwatches, renderReactionBar,
  bindJoinForm, bindDebouncedNameInput, bindKeyboardFallback,
} from "/shared/controller-kit.js";
import { PALETTES, FOOD_CHARS, POWERUP_MAP, REACTIONS } from "../shared/constants.js";
import { renderFoodSvg } from "../shared/art.js";

const viewJoin = document.getElementById("view-join");
const viewConnecting = document.getElementById("view-connecting");
const viewLobby = document.getElementById("view-lobby");
const viewPad = document.getElementById("view-pad");

const codeInput = document.getElementById("code-input");
const joinBtn = document.getElementById("join-btn");
const joinError = document.getElementById("join-error");
const connectMsg = document.getElementById("connect-msg");

const roomTag = document.getElementById("room-tag");
const btnPractice = document.getElementById("btn-practice");
const btnFsLobby = document.getElementById("btn-fs-lobby");
const btnFsPad = document.getElementById("btn-fs-pad");
const btnBackLobby = document.getElementById("btn-back-lobby");
const btnVipPause = document.getElementById("btn-vip-pause");

const foodPreview = document.getElementById("food-preview");
const charNameEl = document.getElementById("char-name");
const btnPrevChar = document.getElementById("btn-prev-char");
const btnNextChar = document.getElementById("btn-next-char");
const nameInput = document.getElementById("name-input");
const swatchesEl = document.getElementById("color-swatches");
const btnReady = document.getElementById("btn-ready");

const vipPanel = document.getElementById("vip-panel");
const guestPanel = document.getElementById("guest-panel");
const guestInfo = document.getElementById("guest-info");
const vipModeBtn = document.getElementById("vip-mode");
const vipArenaBtn = document.getElementById("vip-arena");
const vipAddBot = document.getElementById("vip-add-bot");
const vipRemBot = document.getElementById("vip-rem-bot");
const vipBotsEl = document.getElementById("vip-bots");
const vipStart = document.getElementById("vip-start");

const padAvatar = document.getElementById("pad-avatar");
const padName = document.getElementById("pad-name");
const padScore = document.getElementById("pad-score");
const padPowers = document.getElementById("pad-powers");
const stickZone = document.getElementById("stick-zone");
const stickBase = document.getElementById("stick-base");
const stickKnob = document.getElementById("stick-knob");

const btnDash = document.getElementById("btn-dash");
const dashSub = document.getElementById("dash-sub");
const dashRing = document.getElementById("dash-ring");
const btnAct = document.getElementById("btn-act");
const actLabel = document.getElementById("act-label");
const actSub = document.getElementById("act-sub");
const chargeRing = document.getElementById("charge-ring");

const deadOverlay = document.getElementById("dead-overlay");
const deadTitle = document.getElementById("dead-title");
const deadSub = document.getElementById("dead-sub");
const btnSos = document.getElementById("btn-sos");
const endVipRow = document.getElementById("end-vip-row");
const btnEndLobby = document.getElementById("btn-end-lobby");
const btnEndRematch = document.getElementById("btn-end-rematch");

const RING_CIRC = 283;

const state = {
  id: null,
  name: "MAKI",
  colorIdx: 0,
  charIdx: 0,
  ready: false,
  phase: "lobby",
  mode: "brawl",
  paused: false,
  vipId: null,
  practiceMode: false,
  winnerName: "",
  coopVictory: false,
  input: { sx: 0, sy: 0, act: false, dash: false },
};

function showView(view) {
  for (const v of [viewJoin, viewConnecting, viewLobby, viewPad]) {
    v.classList.toggle("hidden", v !== view);
  }
}

function applyTheme() {
  const pal = PALETTES[state.colorIdx % PALETTES.length] || PALETTES[0];
  document.documentElement.style.setProperty("--accent", pal.primary);
  document.documentElement.style.setProperty("--accent-light", pal.light);
  document.documentElement.style.setProperty("--accent-glow", pal.glow);

  const ch = FOOD_CHARS[state.charIdx % FOOD_CHARS.length] || FOOD_CHARS[0];
  charNameEl.textContent = ch.name;
  foodPreview.innerHTML = renderFoodSvg(state.charIdx, state.colorIdx, { size: 92, showBlade: true });
  padAvatar.innerHTML = renderFoodSvg(state.charIdx, state.colorIdx, { size: 34, showBlade: false });
  padName.textContent = state.name;

  for (let i = 0; i < swatchesEl.children.length; i++) {
    swatchesEl.children[i].classList.toggle("active", i === state.colorIdx);
  }
}

function syncViewMode() {
  const isVip = state.id !== null && state.id === state.vipId;
  vipPanel.classList.toggle("hidden", !isVip);
  guestPanel.classList.toggle("hidden", isVip);
  btnVipPause.classList.toggle("hidden", !isVip || (state.phase !== "playing" && state.phase !== "countdown"));

  if (state.phase === "lobby") {
    if (state.practiceMode) {
      showView(viewPad);
      btnBackLobby.classList.remove("hidden");
      deadOverlay.classList.add("hidden");
    } else {
      showView(viewLobby);
      btnBackLobby.classList.add("hidden");
    }
  } else {
    state.practiceMode = false;
    showView(viewPad);
    btnBackLobby.classList.add("hidden");
  }
}

const client = createControllerClient({
  storagePrefix: "bentoblades",
  onOpen: () => {
    roomTag.textContent = client.getRoomCode();
    syncViewMode();
  },
  onYou: (m) => {
    state.id = m.id;
    state.name = m.name || state.name;
    state.colorIdx = m.colorIdx ?? state.colorIdx;
    state.charIdx = m.charIdx ?? state.charIdx;
    state.ready = Boolean(m.ready);
    if (document.activeElement !== nameInput) nameInput.value = state.name;
    btnReady.classList.toggle("is-ready", state.ready);
    btnReady.textContent = state.ready ? "✅ READY!" : "TAP WHEN READY";
    applyTheme();
    syncViewMode();
  },
  onMeta: (m) => {
    state.phase = m.phase;
    state.mode = m.mode;
    state.paused = Boolean(m.paused);
    state.vipId = m.vipId;
    state.winnerName = m.winnerName || "";
    state.coopVictory = Boolean(m.coopVictory);

    vipModeBtn.textContent = `Mode: ${m.modeName}`;
    vipArenaBtn.textContent = `Kitchen: ${m.arenaLabel}`;
    vipBotsEl.textContent = String(m.bots ?? 0);
    guestInfo.textContent = `${m.modeName} · ${m.arenaName} (${m.players} snacks)`;
    btnVipPause.textContent = state.paused ? "▶" : "⏸";

    syncViewMode();
    syncOverlayForPhase();
  },
  onStatus: (st) => {
    // Score & Dumpling readout
    if (st.hasDumpling) {
      padScore.textContent = st.dumplingGolden ? `🥟 2× GOLDEN · ${st.score} pts` : `🥟 HOLDING · ${st.score} pts`;
    } else if (st.mode === "brawl") {
      padScore.textContent = `${st.score} / ${st.targetScore} pts`;
    } else if (st.mode === "coop") {
      padScore.textContent = `Wave ${st.wave} · ${st.score} pts`;
    } else {
      padScore.textContent = `${st.score} pts · ${st.clock}s`;
    }

    // Live Stacked Power-Up Badges (up to 3!)
    const pills = [];
    for (let i = 0; i < 3; i++) {
      const pid = st.powers?.[i];
      const info = pid ? POWERUP_MAP[pid] : null;
      const el = document.createElement("span");
      if (info) {
        el.className = "pow-pill";
        el.style.borderColor = info.color;
        el.textContent = `${info.icon} ${info.short}`;
      } else {
        el.className = "pow-pill empty";
        el.textContent = "·";
      }
      pills.push(el);
    }
    padPowers.replaceChildren(...pills);

    // Dash button live cooldown ring + Ghost Dash state
    const hasGhost = st.powers?.includes("ghost");
    btnDash.classList.toggle("ghost", Boolean(hasGhost));
    btnDash.classList.toggle("cooling", st.dashPct < 0.99);
    dashSub.textContent = hasGhost ? "GHOST SLICE" : st.dashPct < 0.99 ? "CHARGING" : "DODGE";
    dashRing.style.strokeDashoffset = String(RING_CIRC * (1 - (st.dashPct ?? 1)));

    // Action button dynamic state: SLASH / CHARGING / RECALL / DETONATE!
    const isRecall = st.bladesHeld === 0 && st.bladesOut > 0;
    const isBomb = isRecall && st.canBomb;
    btnAct.classList.toggle("recall", isRecall && !isBomb);
    btnAct.classList.toggle("bomb", isBomb);
    btnAct.classList.toggle("frozen", Boolean(st.frozen));

    if (st.frozen) {
      actLabel.textContent = "FROZEN!";
      actSub.textContent = "CHILLED";
    } else if (isBomb) {
      actLabel.textContent = "💥 BOOM!";
      actSub.textContent = "DETONATE & RECALL";
    } else if (isRecall) {
      actLabel.textContent = "⚡ RECALL";
      actSub.textContent = "YANK BLADE BACK!";
    } else if (st.charging) {
      actLabel.textContent = st.charge >= 0.95 ? "MAX CURVE!" : "AIMING...";
      actSub.textContent = "RELEASE TO THROW";
    } else {
      actLabel.textContent = st.bladesHeld > 1 ? "SLASH ×2" : "SLASH";
      actSub.textContent = "HOLD TO CURVE THROW";
    }
    chargeRing.style.strokeDashoffset = String(RING_CIRC * (1 - (st.charging ? st.charge : 0)));

    // Haptics feedback!
    if (st.haptic === "slice") vibrate([22, 24, 30]);
    else if (st.haptic === "parry") vibrate([35, 15, 25]);
    else if (st.haptic === "dead") vibrate([60, 40, 80]);
    else if (st.haptic === "power") vibrate([18, 20, 18, 20, 32]);
    else if (st.haptic === "revive") vibrate([20, 25, 45]);
    else if (st.haptic === "recall" || st.haptic === "catch") vibrate(16);

    syncOverlayForPhase(st);
  },
  onError: (msg) => {
    showView(viewJoin);
    joinError.textContent = msg;
    joinError.classList.remove("hidden");
  },
  onReconnecting: (code, isRetry) => {
    showView(viewConnecting);
    connectMsg.textContent = isRetry ? `Reconnecting to room ${code}...` : `Joining room ${code}...`;
  },
});

function syncOverlayForPhase(st = null) {
  const isVip = state.id !== null && state.id === state.vipId;
  if (state.phase === "match_end") {
    deadOverlay.classList.remove("hidden");
    deadTitle.style.color = "#ffc83d";
    if (state.mode === "coop") {
      deadTitle.textContent = state.coopVictory ? "🏆 KITCHEN CLEARED!" : "🍳 OVERCOOKED!";
      deadSub.textContent = state.winnerName ? `MVP: ${state.winnerName}` : "Great teamwork!";
    } else {
      deadTitle.textContent = state.winnerName ? `👑 ${state.winnerName} WINS!` : "MATCH COMPLETE!";
      deadSub.textContent = isVip ? "Start a rematch or head back to lobby!" : "Send cheers onto the big screen!";
    }
    btnSos.classList.add("hidden");
    endVipRow.classList.toggle("hidden", !isVip);
    return;
  }

  if (state.phase === "playing" && st && !st.alive) {
    deadOverlay.classList.remove("hidden");
    endVipRow.classList.add("hidden");
    if (st.mode === "coop" && st.needsRevive) {
      deadTitle.style.color = "#4ef5a3";
      deadTitle.textContent = "🆘 SLICED IN HALF!";
      deadSub.textContent = "Call a teammate to dash over your halves & Re-Plate you!";
      btnSos.classList.remove("hidden");
    } else if (st.mode === "dumpling") {
      deadTitle.style.color = "#ff6b8b";
      deadTitle.textContent = "SLICED!";
      deadSub.textContent = "Re-plating you onto the table in a moment...";
      btnSos.classList.add("hidden");
    } else {
      deadTitle.style.color = "#ff5a6e";
      deadTitle.textContent = "SLICED IN HALF!";
      deadSub.textContent = "Launch emoji reactions onto the big screen!";
      btnSos.classList.add("hidden");
    }
    return;
  }

  deadOverlay.classList.add("hidden");
}

// --- Bind Lobby Controls ---

renderColorSwatches(swatchesEl, PALETTES, (idx) => {
  state.colorIdx = idx;
  applyTheme();
  client.send({ t: "custom", colorIdx: idx });
});

renderReactionBar(document.getElementById("lobby-reactions"), REACTIONS, (emoji) => client.send({ t: "react", emoji }));
renderReactionBar(document.getElementById("pad-reactions"), REACTIONS, (emoji) => client.send({ t: "react", emoji }));

btnPrevChar.onclick = () => {
  vibrate(10);
  state.charIdx = (state.charIdx - 1 + FOOD_CHARS.length) % FOOD_CHARS.length;
  applyTheme();
  client.send({ t: "custom", charIdx: state.charIdx });
};
btnNextChar.onclick = () => {
  vibrate(10);
  state.charIdx = (state.charIdx + 1) % FOOD_CHARS.length;
  applyTheme();
  client.send({ t: "custom", charIdx: state.charIdx });
};

bindDebouncedNameInput(nameInput, (val) => {
  state.name = val;
  padName.textContent = val;
  client.send({ t: "custom", name: val });
});

btnReady.onclick = () => {
  armWakeLock();
  vibrate(18);
  state.ready = !state.ready;
  btnReady.classList.toggle("is-ready", state.ready);
  btnReady.textContent = state.ready ? "✅ READY!" : "TAP WHEN READY";
  client.send({ t: "custom", ready: state.ready });
};

btnPractice.onclick = () => { armWakeLock(); vibrate(12); state.practiceMode = true; syncViewMode(); };
btnBackLobby.onclick = () => { vibrate(10); state.practiceMode = false; syncViewMode(); };
btnFsLobby.onclick = toggleFullscreen;
btnFsPad.onclick = toggleFullscreen;

// VIP Remote controls
vipModeBtn.onclick = () => { vibrate(12); client.send({ t: "vip", cmd: "mode" }); };
vipArenaBtn.onclick = () => { vibrate(12); client.send({ t: "vip", cmd: "arena" }); };
vipAddBot.onclick = () => { vibrate(12); client.send({ t: "vip", cmd: "addBot" }); };
vipRemBot.onclick = () => { vibrate(12); client.send({ t: "vip", cmd: "remBot" }); };
vipStart.onclick = () => { armWakeLock(); vibrate(24); client.send({ t: "vip", cmd: "start" }); };
btnVipPause.onclick = () => { vibrate(14); client.send({ t: "vip", cmd: "pause" }); };
btnEndRematch.onclick = () => { vibrate(20); client.send({ t: "vip", cmd: "rematch" }); };
btnEndLobby.onclick = () => { vibrate(14); client.send({ t: "vip", cmd: "lobby" }); };
btnSos.onclick = () => { vibrate([25, 25, 25]); client.send({ t: "sos" }); };

// --- Bind Multi-Touch Pad Controls ---

bindVirtualStick({
  zoneEl: stickZone,
  baseEl: stickBase,
  knobEl: stickKnob,
  radius: 56,
  onChange: (sx, sy) => {
    state.input.sx = sx;
    state.input.sy = sy;
    client.pushInput(state.input);
  },
});

bindHoldButton(btnAct, (down) => {
  state.input.act = down;
  client.pushInput(state.input, true);
}, { hapticMs: 12 });

bindHoldButton(btnDash, (down) => {
  state.input.dash = down;
  client.pushInput(state.input, true);
}, { hapticMs: 14 });

// Desktop keyboard fallback for easy multi-tab testing!
bindKeyboardFallback([codeInput, nameInput], (down) => {
  const sx = (down.has("KeyD") || down.has("ArrowRight") ? 1 : 0) - (down.has("KeyA") || down.has("ArrowLeft") ? 1 : 0);
  const sy = (down.has("KeyS") || down.has("ArrowDown") ? 1 : 0) - (down.has("KeyW") || down.has("ArrowUp") ? 1 : 0);
  const len = Math.hypot(sx, sy) || 1;
  state.input.sx = sx ? Math.round((sx / len) * 20) / 20 : 0;
  state.input.sy = sy ? Math.round((sy / len) * 20) / 20 : 0;
  state.input.act = down.has("Space") || down.has("KeyJ");
  state.input.dash = down.has("ShiftLeft") || down.has("ShiftRight") || down.has("KeyK");
  client.pushInput(state.input);
});

// Join form & auto-connect from /:CODE URL
bindJoinForm({
  codeInput,
  joinBtn,
  errorEl: joinError,
  onSubmit: (code) => client.connect(code),
});

applyTheme();
const urlCode = extractRoomCode();
if (urlCode) {
  client.connect(urlCode);
} else {
  showView(viewJoin);
}
