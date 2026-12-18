import {
  armWakeLock, bindDebouncedNameInput, bindHoldButton, bindJoinForm, bindKeyboardFallback,
  bindVirtualStick, createControllerClient, extractRoomCode, renderColorSwatches, renderReactionBar,
  toggleFullscreen, vibrate,
} from "/shared/controller-kit.js";
import { mod } from "/shared/math.js";
import { crown, duck, modeArt, swimmer } from "../shared/art.js";
import { CHEERS, COLORS, DASH_TIME, GAME_ID, LOOKS, MODES, POOLS, SHIELD_TIME, TEAMS, keyInput } from "../shared/constants.js";
import { byId, icon, loadIcons, modeButtons } from "../shared/ui.js";

loadIcons();
byId("vip-title").insertAdjacentHTML("afterbegin", crown);
byId("connecting-icon").innerHTML = duck;
const code = byId("code");
const name = byId("name");
const error = byId("error");
const touch = { x: 0, y: 0, dash: false, action: false };
let keys = new Set();
let practice = false;
let me, meta, status, avatarKey;
let view = "join";

const client = createControllerClient({
  storagePrefix: GAME_ID,
  onReconnecting(room, retry) {
    me = meta = status = null;
    byId("connecting").textContent = `${retry ? "Reconnecting to" : "Joining"} ${room}...`;
    showView("connecting");
  },
  onError(message) {
    error.textContent = message;
    error.classList.remove("hidden");
    showView("join");
  },
  onYou(message) {
    me = message;
    updateScreen();
  },
  onMeta(message) {
    if (message.phase !== "lobby") practice = false;
    if (message.phase !== meta?.phase || message.mode !== meta?.mode) status = null;
    meta = message;
    updateScreen();
  },
  onStatus(message) {
    if (view === "pad" && status && !meta.paused) {
      if (message.steals > status.steals) vibrate([35, 35, 50]);
      else if (message.stun > status.stun) vibrate([65, 20, 25]);
      else if (message.carry && !status.carry) vibrate(45);
      else if (message.pressure && !status.pressure) vibrate([18, 25, 18]);
      else if (message.charge === 1 && status.charge < 1) vibrate(18);
      else if (message.dash === 0 && status.dash > 0) vibrate(9);
    }
    status = message;
    if (view === "pad") renderPad();
  },
});

function vip(cmd, value) {
  vibrate(12);
  client.send({ t: "vip", cmd, value });
}

function custom(update) {
  client.send({ t: "custom", ...update });
}

function showView(next) {
  if (view === next) return;
  if (view === "pad") resetInput();
  document.activeElement?.blur();
  byId(`view-${view}`).classList.add("hidden");
  byId(`view-${next}`).classList.remove("hidden");
  view = next;
  if (view === "pad") vibrate([30, 35, 30]);
}

function updateAvatar() {
  const key = `${me.look}-${me.color}`;
  if (key === avatarKey) return;
  avatarKey = key;
  const art = swimmer(me.look, me.color);
  const accent = COLORS[me.color].primary;
  document.body.style.setProperty("--accent", accent);
  document.body.style.setProperty("--accent-light", `color-mix(in srgb, ${accent} 60%, white)`);
  document.body.style.setProperty("--accent-glow", `${accent}75`);
  for (const id of ["preview", "headshot", "portrait"]) byId(id).innerHTML = art;
  byId("preview").setAttribute("aria-label", LOOKS[me.look]);
  [...byId("colors").children].forEach((button, index) => {
    button.classList.toggle("active", index === me.color);
    button.setAttribute("aria-pressed", String(index === me.color));
  });
}

function updateScreen() {
  if (!me || !meta) return;
  updateAvatar();
  if (meta.phase === "lobby" && !practice) {
    showView("lobby");
    byId("phone-room").textContent = client.getRoomCode();
    if (document.activeElement !== name) name.value = me.name;
    byId("ready").setAttribute("aria-pressed", String(me.ready));
    byId("remote").classList.toggle("hidden", !me.vip);
    byId("waiting").classList.toggle("hidden", me.vip);
    byId("people").textContent = `${meta.count} / 8`;
    byId("bots").value = meta.bots;
    byId("add").disabled = meta.count >= 8;
    byId("remove").disabled = !meta.bots;
    byId("location").textContent = byId("waiting-pool").textContent = POOLS[meta.pool].name;
    byId("waiting-mode").textContent = MODES[meta.mode].name;
    byId("waiting-icon").innerHTML = modeArt[meta.mode];
    chooseMode(meta.mode);
    return;
  }
  showView("pad");
  byId("pad-name").textContent = me.name;
  byId("side").textContent = meta.mode === 2 ? "Co-op" : meta.mode === 1 ? "Free-for-all" :
    me.team ? `${TEAMS[1].name} \u2190` : `${TEAMS[0].name} \u2192`;
  byId("side").style.background = meta.mode ? "" : TEAMS[me.team].ink;
  byId("back").classList.toggle("hidden", !practice);
  byId("pause").classList.toggle("hidden", practice || !me.vip);
  const over = meta.phase === "match_end";
  const interrupted = meta.paused || over || !me.active;
  byId("intermission").classList.toggle("hidden", !interrupted);
  if (interrupted) {
    resetInput();
    byId("end-art").innerHTML = over ? crown : modeArt[meta.mode];
    byId("end-title").textContent = over ? meta.result : meta.paused ? "Paused" : "Spectating";
    byId("end-remote").classList.toggle("hidden", !me.vip || (!over && !meta.paused));
    byId("cheers").classList.toggle("hidden", meta.paused);
    byId("again").innerHTML = over ? `${icon("rotate-ccw")}Rematch` : `${icon("play")}Resume`;
  }
  renderPad();
}

function meter(button, cooldown, level) {
  button.classList.toggle("cooling", cooldown > 0);
  button.style.setProperty("--progress", `${Math.round(level * 100)}%`);
}

function renderPad() {
  const state = status ?? { score: [0, 0], time: MODES[meta.mode].time, countdown: 3, saved: 0, possession: 0, dash: 0, grab: 0, shield: 0, charge: 0 };
  const keep = meta.mode === 1;
  const rescue = meta.mode === 2;
  const time = `${Math.floor(state.time / 60)}:${String(state.time % 60).padStart(2, "0")}`;
  const score = rescue ? `${state.saved}/${meta.target}` : keep ? `${state.possession}s` : state.score.join(" : ");
  byId("pad-score").textContent = practice ? "Practice" : score;
  byId("clock").textContent = practice ? "" : state.overtime ? "Golden goal" : time;
  const carrying = state.pressure ? "Under pressure!" : rescue ? "Duck aboard" : keep ? "Keep away!" : "Your ball";
  const statusText = state.carry ? carrying : rescue ? "Duck Rescue" : keep ? "Keep Away" : "Pool Ball";
  byId("status").textContent = meta.phase === "countdown" ? state.countdown : meta.phase === "round_end" ? "Goal!" :
    state.charge ? `${Math.round(state.charge * 100)}%` : statusText;
  byId("view-pad").classList.toggle("carrying", !!state.carry);
  const action = state.carry ? keep ? "Bubble" : "Throw" : "Grab";
  const content = byId("action-content");
  if (content.dataset.action !== action) {
    content.dataset.action = action;
    content.innerHTML = `${icon(state.carry ? keep ? "waves" : "arrow-up-right" : "hand")}${action}`;
  }
  byId("dash").classList.toggle("opportunity", !!state.steal);
  byId("dash-label").textContent = state.steal ? "Steal" : "Dash";
  meter(byId("dash"), state.dash, state.dash / DASH_TIME);
  const cooldown = state.carry ? keep ? state.shield / SHIELD_TIME : 0 : state.grab / 0.68;
  meter(byId("action"), cooldown, cooldown || state.charge);
}

function pushInput() {
  if (view !== "pad" || !me?.active || meta.paused || meta.phase === "match_end") return;
  const keyboard = keyInput(keys);
  client.pushInput({
    x: keyboard.x || touch.x, y: keyboard.y || touch.y,
    action: keyboard.action || touch.action, dash: keyboard.dash || touch.dash,
  });
}

const stick = bindVirtualStick({
  zoneEl: byId("stick"), baseEl: byId("base"), knobEl: byId("knob"), radius: 52,
  onChange(x, y) {
    touch.x = x;
    touch.y = y;
    byId("stick").classList.toggle("moving", byId("base").style.display === "block");
    pushInput();
  },
});

function resetInput() {
  keys.clear();
  stick.reset();
  byId("stick").classList.remove("moving");
  Object.assign(touch, { x: 0, y: 0, dash: false, action: false });
  client.pushInput(touch, true);
}

for (const key of ["action", "dash"]) {
  bindHoldButton(byId(key), down => {
    touch[key] = down;
    pushInput();
  }, { hapticMs: key === "dash" ? 23 : 12 });
}
bindKeyboardFallback([code, name], pressed => {
  keys = pressed;
  pushInput();
});
window.addEventListener("blur", resetInput);
document.addEventListener("visibilitychange", () => { if (document.hidden) resetInput(); });
window.addEventListener("pointerdown", armWakeLock, { once: true });
for (const button of document.querySelectorAll(".fullscreen")) button.onclick = toggleFullscreen;
renderColorSwatches(byId("colors"), COLORS, color => custom({ color }));
for (const id of ["waiting-cheers", "cheers"]) {
  renderReactionBar(byId(id), CHEERS, emoji => client.send({ t: "react", emoji }));
}
bindDebouncedNameInput(name, value => custom({ name: value }));
name.onfocus = () => name.select();
name.onblur = () => { if (me && name.value !== me.name) custom({ name: name.value }); };
name.onkeydown = event => { if (event.key === "Enter") name.blur(); };
byId("prev-look").onclick = () => custom({ look: mod(me.look - 1, LOOKS.length) });
byId("next-look").onclick = () => custom({ look: mod(me.look + 1, LOOKS.length) });
byId("ready").onclick = () => { vibrate(20); custom({ ready: !me.ready }); };
byId("practice").onclick = () => { practice = true; updateScreen(); };
byId("back").onclick = () => { practice = false; updateScreen(); };
const chooseMode = modeButtons(index => vip("mode", index));
byId("prev-pool").onclick = () => vip("pool", mod(meta.pool - 1, POOLS.length));
byId("next-pool").onclick = () => vip("pool", mod(meta.pool + 1, POOLS.length));
for (const cmd of ["add", "remove", "start", "pause", "lobby"]) byId(cmd).onclick = () => vip(cmd);
byId("again").onclick = () => vip(meta.paused ? "pause" : "start");
bindJoinForm({ codeInput: code, joinBtn: byId("join"), errorEl: error, onSubmit: room => client.connect(room) });
const room = extractRoomCode();
if (room) client.connect(room);