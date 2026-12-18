// Mobile Steering Cockpit Controller for Apex Overdrive (powered by /shared/controller-kit.js)

import { ordinal } from "/shared/math.js";
import {
  extractRoomCode, vibrate, armWakeLock, toggleFullscreen, createControllerClient,
  bindVirtualStick, bindHoldButton, renderColorSwatches, renderReactionBar,
  bindJoinForm, bindDebouncedNameInput, bindKeyboardFallback,
} from "/shared/controller-kit.js";
import { CAR_LIVERIES, CAR_MODELS, ITEMS, GAME_MODES, REACTIONS } from "../shared/constants.js";

const TRACK_NAMES = ["Neon Speedway", "Canyon Dustbowl", "Glacier Pass", "Starlight Ring"];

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
const carPreview = document.getElementById("car-preview");
const nameInput = document.getElementById("name-input");
const modelPrev = document.getElementById("model-prev");
const modelNext = document.getElementById("model-next");
const modelNameEl = document.getElementById("model-name");
const modelDescEl = document.getElementById("model-desc");
const swatchesEl = document.getElementById("color-swatches");
const btnReady = document.getElementById("btn-ready");
const vipPanel = document.getElementById("vip-panel");
const vipModeBtn = document.getElementById("vip-mode");
const vipTrackBtn = document.getElementById("vip-track");
const vipAddBotBtn = document.getElementById("vip-add-bot");
const vipRemBotBtn = document.getElementById("vip-rem-bot");
const vipStartBtn = document.getElementById("vip-start");
const matchEndNote = document.getElementById("match-end-note");

const hudRankEl = document.getElementById("hud-rank");
const hudNameEl = document.getElementById("hud-name");
const hudLapEl = document.getElementById("hud-lap");
const hudSpeedEl = document.getElementById("hud-speed");
const rpmFillEl = document.getElementById("rpm-fill");
const btnSteerMode = document.getElementById("btn-steer-mode");
const btnBackGarage = document.getElementById("btn-back-garage");
const btnPadFs = document.getElementById("btn-pad-fs");

const arcadePaddles = document.getElementById("arcade-paddles");
const padLeft = document.getElementById("pad-left");
const padRight = document.getElementById("pad-right");
const stickZone = document.getElementById("stick-zone");

const btnItem = document.getElementById("btn-item");
const itemIconEl = document.getElementById("item-icon");
const itemLabelEl = document.getElementById("item-label");
const btnDrift = document.getElementById("btn-drift");
const driftSubEl = document.getElementById("drift-sub");
const btnBrake = document.getElementById("btn-brake");
const deadOverlay = document.getElementById("dead-overlay");
const deadTitleEl = document.getElementById("dead-title");
const reactionRow = document.getElementById("reaction-row");

let wantTestDrive = false;
const input = { mode: "arcade", steer: 0, sx: 0, sy: 0, drift: false, item: false, brake: false };
const me = {
  id: null, name: "APEX", colorIdx: 0, modelIdx: 0, ready: false, vip: false,
  phase: "lobby", mode: "grand_prix", trackIndex: 0,
  alive: true, finished: false, rank: 1, lap: 1, totalLaps: 4, speed: 0,
  driftTier: 0, boosting: false, item: null, shield: false, score: 0,
};

const HAPTICS = {
  driftTier: 18, boost: [24, 20, 35], pickup: 16, jump: 22,
  bump: [35, 25, 35], hit: [25, 20, 45], lap: [30, 30, 50], death: 190,
};

function showView(active) {
  for (const el of [viewJoin, viewConnecting, viewLobby, viewPad]) {
    el.classList.toggle("hidden", el !== active);
  }
}

const client = createControllerClient({
  storagePrefix: "apex",
  onOpen: () => client.pushInput(input, true),
  onReconnecting: (code, isRetry) => {
    showView(viewConnecting);
    connectMsgEl.textContent = isRetry ? "Reconnecting to pit lane…" : `Connecting to circuit ${code}…`;
  },
  onError: (msg, code) => {
    joinErrorEl.textContent = msg;
    joinErrorEl.classList.remove("hidden");
    codeInput.value = code;
    showView(viewJoin);
  },
  onYou: (m) => {
    Object.assign(me, {
      id: m.id, name: m.name, colorIdx: m.colorIdx, modelIdx: m.modelIdx,
      ready: m.ready, vip: m.vip, phase: m.phase, mode: m.mode, trackIndex: m.trackIndex,
    });
    syncUI();
  },
  onMeta: (m) => {
    me.phase = m.phase; me.mode = m.mode; me.trackIndex = m.trackIndex;
    syncUI();
  },
  onStatus: (m) => {
    Object.assign(me, {
      alive: m.alive, finished: m.finished, rank: m.rank, lap: m.lap, totalLaps: m.totalLaps,
      speed: m.speed, driftTier: m.driftTier, boosting: m.boosting, item: m.item, shield: m.shield, score: m.score,
    });
    if (m.phase) me.phase = m.phase;
    if (m.mode) me.mode = m.mode;
    if (m.haptic && HAPTICS[m.haptic]) vibrate(HAPTICS[m.haptic]);
    syncUI();
  },
});

function renderCarSvg() {
  const liv = CAR_LIVERIES[me.colorIdx] || CAR_LIVERIES[0];
  let body = "";
  switch (me.modelIdx) {
    case 0:
      body = `<rect x="30" y="16" width="18" height="7" rx="2" fill="#10131e"/><rect x="30" y="57" width="18" height="7" rx="2" fill="#10131e"/><rect x="86" y="16" width="18" height="7" rx="2" fill="#10131e"/><rect x="86" y="57" width="18" height="7" rx="2" fill="#10131e"/><rect x="22" y="20" width="94" height="40" rx="14" fill="${liv.primary}"/><rect x="22" y="35" width="94" height="10" fill="${liv.stripe}"/><rect x="48" y="26" width="38" height="28" rx="8" fill="#12182b"/><rect x="18" y="17" width="11" height="46" rx="3" fill="${liv.dark}"/>`;
      break;
    case 1:
      body = `<rect x="24" y="11" width="22" height="11" rx="3" fill="#10131e"/><rect x="24" y="58" width="22" height="11" rx="3" fill="#10131e"/><rect x="84" y="12" width="20" height="10" rx="3" fill="#10131e"/><rect x="84" y="58" width="20" height="10" rx="3" fill="#10131e"/><polygon points="122,40 90,26 28,22 28,58 90,54" fill="${liv.primary}"/><rect x="108" y="16" width="10" height="48" rx="3" fill="${liv.stripe}"/><rect x="16" y="15" width="12" height="50" rx="3" fill="${liv.dark}"/><ellipse cx="64" cy="40" rx="18" ry="10" fill="#111524"/><circle cx="66" cy="40" r="7.5" fill="#ffffff"/>`;
      break;
    case 2:
      body = `<rect x="28" y="15" width="20" height="8" rx="2" fill="#10131e"/><rect x="28" y="57" width="20" height="8" rx="2" fill="#10131e"/><rect x="86" y="15" width="20" height="8" rx="2" fill="#10131e"/><rect x="86" y="57" width="20" height="8" rx="2" fill="#10131e"/><rect x="20" y="18" width="98" height="44" rx="9" fill="${liv.primary}"/><rect x="20" y="30" width="98" height="6" fill="${liv.stripe}"/><rect x="20" y="44" width="98" height="6" fill="${liv.stripe}"/><rect x="40" y="25" width="38" height="30" rx="5" fill="#12182b"/><rect x="86" y="32" width="18" height="16" rx="2" fill="#d0dae8"/>`;
      break;
    case 3:
      body = `<polygon points="122,40 82,16 20,18 30,40 20,62 82,64" fill="${liv.primary}" stroke="${liv.stripe}" stroke-width="3"/><polygon points="94,40 52,27 52,53" fill="#0e1529"/>`;
      break;
    case 4:
      body = `<rect x="24" y="13" width="24" height="9" rx="3" fill="#10131e"/><rect x="24" y="58" width="24" height="9" rx="3" fill="#10131e"/><rect x="84" y="13" width="24" height="9" rx="3" fill="#10131e"/><rect x="84" y="58" width="24" height="9" rx="3" fill="#10131e"/><rect x="20" y="17" width="98" height="46" rx="10" fill="${liv.primary}"/><rect x="26" y="23" width="34" height="34" rx="4" fill="${liv.dark}"/><circle cx="43" cy="40" r="11" fill="#141724"/><rect x="64" y="23" width="28" height="34" rx="6" fill="${liv.stripe}"/><rect x="92" y="24" width="14" height="32" rx="3" fill="#141828"/>`;
      break;
    case 5:
      body = `<rect x="92" y="30" width="24" height="20" rx="7" fill="#10131e"/><rect x="22" y="29" width="26" height="22" rx="8" fill="#10131e"/><path d="M116 40 Q82 18 24 24 L24 56 Q82 62 116 40 Z" fill="${liv.primary}"/><rect x="34" y="35" width="70" height="10" rx="5" fill="${liv.stripe}"/><circle cx="62" cy="40" r="13" fill="#101424"/><circle cx="66" cy="40" r="7" fill="${liv.stripe}"/>`;
      break;
  }
  carPreview.innerHTML = `<svg viewBox="0 0 140 80" xmlns="http://www.w3.org/2000/svg"><ellipse cx="70" cy="44" rx="56" ry="26" fill="${liv.glow}" opacity="0.28"/>${body}</svg>`;
}

function syncUI() {
  const liv = CAR_LIVERIES[me.colorIdx] || CAR_LIVERIES[0];
  document.documentElement.style.setProperty("--accent", liv.primary);
  document.documentElement.style.setProperty("--accent-light", liv.stripe);
  document.documentElement.style.setProperty("--accent-glow", liv.glow);
  renderCarSvg();

  lobbyRoomTag.textContent = client.getRoomCode();
  if (document.activeElement !== nameInput) nameInput.value = me.name;
  const modObj = CAR_MODELS[me.modelIdx] || CAR_MODELS[0];
  modelNameEl.textContent = modObj.name;
  modelDescEl.textContent = modObj.desc;
  [...swatchesEl.children].forEach((b, i) => b.classList.toggle("active", i === me.colorIdx));

  btnReady.classList.toggle("is-ready", me.ready);
  btnReady.textContent = me.ready ? "✓ READY ON GRID!" : "TAP WHEN READY";

  vipPanel.classList.toggle("hidden", !me.vip);
  const gm = GAME_MODES.find((g) => g.id === me.mode);
  vipModeBtn.textContent = `Mode: ${gm ? gm.name : me.mode}`;
  vipTrackBtn.textContent = me.mode === "bumper" ? "Arena: Skyline Sumo" : `Track: ${TRACK_NAMES[me.trackIndex] || "Neon"}`;
  vipTrackBtn.disabled = me.mode === "bumper";
  vipStartBtn.textContent = me.phase === "match_end" ? "RACE AGAIN" : "START RACE";
  matchEndNote.classList.toggle("hidden", me.phase !== "match_end");

  hudRankEl.textContent = ordinal(me.rank || 1);
  hudNameEl.textContent = me.shield ? `🛡️ ${me.name}` : me.name;
  if (me.mode === "bumper") hudLapEl.textContent = `★ ${me.score} / 3 WINS`;
  else if (me.mode === "knockout") hudLapEl.textContent = me.alive ? `SURVIVE · LAP ${me.lap}` : "ELIMINATED";
  else hudLapEl.textContent = me.finished ? "🏁 FINISHED!" : `LAP ${me.lap}/${me.totalLaps}`;

  hudSpeedEl.textContent = String(me.speed);
  rpmFillEl.style.width = `${Math.max(8, Math.min(100, Math.round((me.speed / 235) * 100)))}%`;

  btnDrift.classList.toggle("tier-1", me.driftTier === 1);
  btnDrift.classList.toggle("tier-2", me.driftTier === 2);
  btnDrift.classList.toggle("tier-3", me.driftTier === 3);
  if (me.driftTier === 3) driftSubEl.textContent = "RELEASE · ULTRA!";
  else if (me.driftTier === 2) driftSubEl.textContent = "RELEASE · SUPER!";
  else if (me.driftTier === 1) driftSubEl.textContent = "RELEASE · BOOST!";
  else driftSubEl.textContent = me.boosting ? "🔥 OVERDRIVE!" : "HOLD · BOOST";

  if (me.item && ITEMS[me.item]) {
    const it = ITEMS[me.item];
    btnItem.classList.remove("empty");
    btnItem.style.borderColor = it.color;
    itemIconEl.textContent = it.icon;
    itemLabelEl.textContent = it.short;
  } else {
    btnItem.classList.add("empty");
    btnItem.style.borderColor = "";
    itemIconEl.textContent = "—";
    itemLabelEl.textContent = "NO ITEM";
  }

  const isStick = input.mode === "stick";
  arcadePaddles.classList.toggle("hidden", isStick);
  stickZone.classList.toggle("hidden", !isStick);
  btnSteerMode.textContent = isStick ? "🕹️ 360°" : "◀▶ PAD";

  const inRace = me.phase === "countdown" || me.phase === "playing" || me.phase === "round_end";
  if (inRace) {
    wantTestDrive = false;
    showView(viewPad);
    btnBackGarage.classList.add("hidden");
  } else if (wantTestDrive && me.phase === "lobby") {
    showView(viewPad);
    btnBackGarage.classList.remove("hidden");
  } else {
    showView(viewLobby);
  }

  const showDead = me.phase === "playing" && !me.alive && (me.mode === "knockout" || me.mode === "bumper");
  deadTitleEl.textContent = me.mode === "bumper" ? "💫 RING OUT!" : "💥 KNOCKED OUT";
  deadOverlay.classList.toggle("hidden", !showDead);
}

// --- Bindings ---

renderColorSwatches(swatchesEl, CAR_LIVERIES, (idx) => {
  me.colorIdx = idx;
  client.send({ t: "custom", colorIdx: idx });
  syncUI();
});

renderReactionBar(reactionRow, REACTIONS, (emoji) => client.send({ t: "react", emoji }));

modelPrev.onclick = () => {
  vibrate(12);
  me.modelIdx = (me.modelIdx - 1 + CAR_MODELS.length) % CAR_MODELS.length;
  client.send({ t: "custom", modelIdx: me.modelIdx });
  syncUI();
};
modelNext.onclick = () => {
  vibrate(12);
  me.modelIdx = (me.modelIdx + 1) % CAR_MODELS.length;
  client.send({ t: "custom", modelIdx: me.modelIdx });
  syncUI();
};

bindDebouncedNameInput(nameInput, (val) => { me.name = val; client.send({ t: "custom", name: val }); });

btnReady.onclick = () => {
  armWakeLock(); vibrate(22); me.ready = !me.ready;
  client.send({ t: "custom", ready: me.ready }); syncUI();
};
btnPractice.onclick = () => { armWakeLock(); vibrate(15); wantTestDrive = true; syncUI(); };
btnBackGarage.onclick = () => { wantTestDrive = false; syncUI(); };
btnPadFs.onclick = toggleFullscreen;

const stickCtrl = bindVirtualStick({
  zoneEl: stickZone,
  baseEl: document.getElementById("stick-base"),
  knobEl: document.getElementById("stick-knob"),
  onChange: (sx, sy) => { input.sx = sx; input.sy = sy; client.pushInput(input); },
});

btnSteerMode.onclick = () => {
  vibrate(12);
  input.mode = input.mode === "arcade" ? "stick" : "arcade";
  input.steer = 0; input.sx = 0; input.sy = 0;
  padLeft.classList.remove("active");
  padRight.classList.remove("active");
  stickCtrl.reset();
  client.pushInput(input);
  syncUI();
};

vipModeBtn.onclick = () => {
  vibrate(15);
  const idx = GAME_MODES.findIndex((g) => g.id === me.mode);
  client.send({ t: "vip", cmd: "mode", value: GAME_MODES[(idx + 1) % GAME_MODES.length].id });
};
vipTrackBtn.onclick = () => { vibrate(15); client.send({ t: "vip", cmd: "track", value: (me.trackIndex + 1) % TRACK_NAMES.length }); };
vipAddBotBtn.onclick = () => { vibrate(15); client.send({ t: "vip", cmd: "addBot" }); };
vipRemBotBtn.onclick = () => { vibrate(15); client.send({ t: "vip", cmd: "removeBot" }); };
vipStartBtn.onclick = () => { armWakeLock(); vibrate([25, 25, 45]); client.send({ t: "vip", cmd: "start" }); };

bindJoinForm({ codeInput, joinBtn: btnJoinRoom, errorEl: joinErrorEl, onSubmit: (code) => client.connect(code) });

// Arcade slide steering paddles
let paddlePointer = null;
function updatePaddle(e) {
  const rect = arcadePaddles.getBoundingClientRect();
  const rel = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const steer = Math.abs(rel) < 0.08 ? 0 : Math.sign(rel) * Math.min(1, Math.abs(rel) * 1.65);
  input.steer = Math.round(steer * 20) / 20;
  padLeft.classList.toggle("active", input.steer < -0.1);
  padRight.classList.toggle("active", input.steer > 0.1);
  client.pushInput(input);
}
function releasePaddle(e) {
  if (paddlePointer !== e.pointerId) return;
  paddlePointer = null;
  input.steer = 0;
  padLeft.classList.remove("active");
  padRight.classList.remove("active");
  client.pushInput(input);
}
arcadePaddles.addEventListener("pointerdown", (e) => {
  if (paddlePointer !== null) return;
  armWakeLock(); paddlePointer = e.pointerId;
  arcadePaddles.setPointerCapture(e.pointerId); updatePaddle(e);
});
arcadePaddles.addEventListener("pointermove", (e) => { if (paddlePointer === e.pointerId) updatePaddle(e); });
arcadePaddles.addEventListener("pointerup", releasePaddle);
arcadePaddles.addEventListener("pointercancel", releasePaddle);

bindHoldButton(btnDrift, (down) => { input.drift = down; client.pushInput(input); });
bindHoldButton(btnItem, (down) => { input.item = down; client.pushInput(input); });
bindHoldButton(btnBrake, (down) => { input.brake = down; client.pushInput(input); });

bindKeyboardFallback([nameInput, codeInput], (kbDown) => {
  const left = kbDown.has("ArrowLeft") || kbDown.has("KeyA");
  const right = kbDown.has("ArrowRight") || kbDown.has("KeyD");
  input.steer = (right ? 1 : 0) - (left ? 1 : 0);
  input.brake = kbDown.has("ArrowDown") || kbDown.has("KeyS");
  input.drift = kbDown.has("Space") || kbDown.has("ShiftLeft") || kbDown.has("ShiftRight") || kbDown.has("KeyZ");
  input.item = kbDown.has("KeyX") || kbDown.has("KeyE") || kbDown.has("Enter");
  padLeft.classList.toggle("active", input.steer < 0);
  padRight.classList.toggle("active", input.steer > 0);
  btnDrift.classList.toggle("down", input.drift);
  btnItem.classList.toggle("down", input.item);
  btnBrake.classList.toggle("down", input.brake);
  client.pushInput(input);
});

const initialCode = extractRoomCode();
if (initialCode) client.connect(initialCode);
else { showView(viewJoin); codeInput.focus(); }
