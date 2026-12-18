// Host screen orchestration for Bento Blades (powered by /shared/host-kit.js)

import {
  bindHostShell, renderRosterChips, renderAwardCards, bindHostKeyboard, startGameLoop,
} from "/shared/host-kit.js";
import { ordinal } from "/shared/math.js";
import { GAME_ID, GAME_MODES, ARENA_META } from "../shared/constants.js";
import { renderFoodSvg } from "../shared/art.js";
import { BentoEngine, STEP, KB_PLAYER_ID } from "./engine.js";
import { renderBento } from "./renderer.js";
import { audio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const hudScoresEl = document.getElementById("hud-scores");
const hudTimerEl = document.getElementById("hud-timer");
const bossBarEl = document.getElementById("boss-bar");
const bossTitleEl = document.getElementById("boss-title");
const bossWaveEl = document.getElementById("boss-wave");
const bossFillEl = document.getElementById("boss-fill");
const btnLobby = document.getElementById("btn-lobby");
const btnPause = document.getElementById("btn-pause");
const btnResume = document.getElementById("btn-resume");
const btnPauseLobby = document.getElementById("btn-pause-lobby");
const pauseModal = document.getElementById("pause-modal");

const lobbyOverlay = document.getElementById("lobby-overlay");
const podiumOverlay = document.getElementById("podium-overlay");
const modePillsEl = document.getElementById("mode-pills");
const modeDescEl = document.getElementById("mode-desc");
const arenaPillsEl = document.getElementById("arena-pills");
const arenaDescEl = document.getElementById("arena-desc");
const rosterListEl = document.getElementById("roster-list");
const playerCountEl = document.getElementById("player-count");

const champCrownEl = document.getElementById("champ-crown");
const champSubEl = document.getElementById("champ-sub");
const champNameEl = document.getElementById("champ-name");
const standingsListEl = document.getElementById("standings-list");
const awardsListEl = document.getElementById("awards-list");

const engine = new BentoEngine({
  audio,
  onSendPlayer: (_id, msg) => shell.send(msg),
  onBroadcast: (msg) => shell.send(msg),
  onPhaseChange: () => syncOverlays(),
  onRosterChange: () => {
    renderRoster();
    syncChoicePills();
    renderHudScores();
  },
  onHudChange: () => renderHudScores(),
});

const shell = bindHostShell({
  gameId: GAME_ID,
  engine,
  audio,
  kbPlayerId: KB_PLAYER_ID,
  kbAddLabel: "⌨️ Add Keyboard Snack",
  kbRemoveLabel: "⌨️ Remove Keyboard Snack",
});

btnPause.onclick = () => { audio.unlock(); engine.togglePause(); };
btnResume.onclick = () => { audio.unlock(); engine.togglePause(); };
btnPauseLobby.onclick = () => { audio.unlock(); engine.returnToLobby(); };

// --- Stable Lobby Choice Pills (built once, .selected toggled) ---

let pillsBuilt = false;
function syncChoicePills() {
  if (!pillsBuilt) {
    pillsBuilt = true;
    modePillsEl.replaceChildren(...GAME_MODES.map((m) => {
      const btn = document.createElement("button");
      btn.dataset.mode = m.id;
      btn.className = "choice-pill";
      btn.textContent = `${m.icon} ${m.name}`;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.0);
        engine.setMode(m.id);
        syncChoicePills();
      };
      return btn;
    }));

    const arenaChoices = [
      { val: "rotate", label: "🎲 Rotate All" },
      ...ARENA_META.map((a, idx) => ({ val: String(idx), label: `${a.icon} ${a.name}` })),
    ];
    arenaPillsEl.replaceChildren(...arenaChoices.map((ch) => {
      const btn = document.createElement("button");
      btn.dataset.arena = ch.val;
      btn.className = "choice-pill";
      btn.textContent = ch.label;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.08);
        engine.setArena(ch.val === "rotate" ? "rotate" : Number(ch.val));
        syncChoicePills();
      };
      return btn;
    }));
  }

  for (const btn of modePillsEl.children) {
    btn.classList.toggle("selected", btn.dataset.mode === engine.mode);
  }
  const curMode = GAME_MODES.find((m) => m.id === engine.mode);
  modeDescEl.textContent = curMode ? curMode.desc : "";

  const activeArena = String(engine.arenaMode);
  for (const btn of arenaPillsEl.children) {
    btn.classList.toggle("selected", btn.dataset.arena === activeArena);
  }
  const meta = engine.arenaMode === "rotate"
    ? { gimmick: "Rotates through all 5 interactive kitchens every round!" }
    : ARENA_META[engine.arenaMode] || ARENA_META[0];
  arenaDescEl.textContent = meta.gimmick;
}

function renderRoster() {
  renderRosterChips(rosterListEl, playerCountEl, engine.players, {
    vipId: engine.getVipId(),
    getColor: (p) => p.palette.primary,
    emptyText: "Scan the QR on your phone, or click “Add Keyboard Snack” / “+ AI Bot” to start!",
  });
  shell.syncKbToggle();
}

function renderHudScores() {
  if (engine.phase === "lobby") {
    hudScoresEl.replaceChildren();
    hudTimerEl.classList.add("hidden");
    bossBarEl.classList.add("hidden");
    return;
  }

  const list = [...engine.players.values()].sort((a, b) => b.score - a.score || a.slot - b.slot);
  hudScoresEl.replaceChildren(...list.map((p) => {
    const hasCrown = engine.dumpling?.holderId === p.id;
    const pill = document.createElement("div");
    pill.className = `score-pill${!p.alive ? " dead" : ""}${hasCrown ? " crown" : ""}`;
    pill.style.borderColor = `${p.palette.primary}aa`;

    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.background = p.palette.primary;

    const nm = document.createElement("span");
    nm.textContent = hasCrown ? `🥟 ${p.name}` : !p.alive && p.needsRevive ? `🆘 ${p.name}` : p.name;

    const pts = document.createElement("span");
    pts.className = "pts";
    pts.textContent = engine.mode === "brawl"
      ? `${p.score}/${engine.targetScore}`
      : String(p.score);

    pill.append(sw, nm, pts);
    return pill;
  }));

  hudTimerEl.classList.remove("hidden");
  if (engine.mode === "dumpling") {
    const sec = Math.max(0, Math.ceil(engine.matchTime));
    hudTimerEl.textContent = `🥟 ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  } else if (engine.mode === "coop") {
    hudTimerEl.textContent = `👨‍🍳 WAVE ${engine.wave}/${engine.maxWaves}`;
  } else {
    hudTimerEl.textContent = `⚔️ RD ${engine.roundNum} · ${engine.arena.name.toUpperCase()}`;
  }

  if (engine.mode === "coop" && engine.boss && engine.boss.hp > 0) {
    bossBarEl.classList.remove("hidden");
    bossTitleEl.textContent = `🍳 ${engine.boss.bossName}`;
    bossWaveEl.textContent = `WAVE ${engine.wave} / ${engine.maxWaves}`;
    bossFillEl.style.width = `${Math.max(0, (engine.boss.hp / engine.boss.maxHp) * 100)}%`;
  } else {
    bossBarEl.classList.add("hidden");
  }
}

function renderPodium() {
  if (engine.mode === "coop") {
    champCrownEl.textContent = engine.coopVictory ? "🏆" : "🍳";
    champSubEl.textContent = engine.coopVictory ? "CO-OP KITCHEN CONQUERED · MVP" : "THE KITCHEN PREVAILED";
    champNameEl.textContent = engine.coopVictory && engine.matchWinner ? engine.matchWinner.name : `REACHED WAVE ${engine.wave}`;
    champNameEl.style.color = engine.coopVictory && engine.matchWinner ? engine.matchWinner.palette.light : "#ff5a6e";
  } else {
    champCrownEl.textContent = engine.mode === "dumpling" ? "🥟" : "👑";
    champSubEl.textContent = engine.mode === "dumpling" ? "GOLDEN DUMPLING MONARCH" : "GOLDEN CHOPSTICKS CHAMPION";
    champNameEl.textContent = engine.matchWinner ? engine.matchWinner.name : "DRAW";
    champNameEl.style.color = engine.matchWinner ? engine.matchWinner.palette.light : "#ffc83d";
  }

  const sorted = [...engine.players.values()].sort(
    (a, b) => b.score - a.score || b.stats.slices - a.stats.slices
  );
  standingsListEl.replaceChildren(...sorted.map((p, idx) => {
    const row = document.createElement("div");
    row.className = "standing-row";
    row.style.borderLeftColor = p.palette.primary;

    const left = document.createElement("div");
    left.className = "standing-left";
    left.innerHTML = `
      <span class="standing-rank">${ordinal(idx + 1)}</span>
      <span class="standing-avatar">${renderFoodSvg(p.charIdx, p.colorIdx, { size: 30, showBlade: false })}</span>
      <span class="standing-name"></span>
      <span class="standing-meta"></span>
    `;
    left.querySelector(".standing-name").textContent = p.name;
    left.querySelector(".standing-meta").textContent = `${p.stats.slices} slices · ${p.stats.parries} parries`;

    const sc = document.createElement("div");
    sc.className = "standing-score";
    sc.textContent = `${p.score} pts`;

    row.append(left, sc);
    return row;
  }));

  renderAwardCards(awardsListEl, engine.awards, {
    getNameColor: (p) => p.palette.light,
    emptyText: "Slice some snacks to earn kitchen awards!",
  });
}

function syncOverlays() {
  const isLobby = engine.phase === "lobby";
  const isEnd = engine.phase === "match_end";
  const active = engine.phase === "playing" || engine.phase === "countdown";

  lobbyOverlay.classList.toggle("hidden", !isLobby);
  podiumOverlay.classList.toggle("hidden", !isEnd);
  btnLobby.classList.toggle("hidden", isLobby);
  btnPause.classList.toggle("hidden", !active);
  pauseModal.classList.toggle("hidden", !engine.paused);

  if (isEnd) renderPodium();
  renderHudScores();
}

// --- Host Keyboard Player (WASD / Arrows + Space/J + Shift/K) ---

bindHostKeyboard({
  isActive: () => engine.players.has(KB_PLAYER_ID),
  onKeysChange: (down) => {
    const sx = (down.has("KeyD") || down.has("ArrowRight") ? 1 : 0) - (down.has("KeyA") || down.has("ArrowLeft") ? 1 : 0);
    const sy = (down.has("KeyS") || down.has("ArrowDown") ? 1 : 0) - (down.has("KeyW") || down.has("ArrowUp") ? 1 : 0);
    const len = Math.hypot(sx, sy) || 1;
    engine.handlePlayerMessage(KB_PLAYER_ID, {
      t: "in",
      sx: sx ? sx / len : 0,
      sy: sy ? sy / len : 0,
      act: down.has("Space") || down.has("KeyJ"),
      dash: down.has("ShiftLeft") || down.has("ShiftRight") || down.has("KeyK"),
    });
  },
});

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyP" && !e.repeat) engine.togglePause();
});

// Initial UI + 120Hz loop
syncChoicePills();
renderRoster();
syncOverlays();

startGameLoop({
  stepDt: STEP,
  onStep: (dt) => engine.step(dt),
  onRender: () => renderBento(ctx, engine),
  onHudTick: () => {
    engine.sendStatus();
    if (engine.phase === "playing") renderHudScores();
  },
  hudInterval: 0.08,
});
