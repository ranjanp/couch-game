// Host screen orchestration for Emberfall (powered by /shared/host-kit.js)

import { bindHostShell, renderRosterChips, renderAwardCards, bindHostKeyboard, startGameLoop } from "/shared/host-kit.js";
import { GAME_MODES, HATS } from "../shared/constants.js";
import { ARENAS } from "./maps.js";
import { GameEngine, STEP } from "./engine.js";
import { renderGame } from "./renderer.js";
import { audio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const hudScoresEl = document.getElementById("hud-scores");
const hudTimerEl = document.getElementById("hud-timer");
const btnLobby = document.getElementById("btn-lobby");
const lobbyOverlay = document.getElementById("lobby-overlay");
const podiumOverlay = document.getElementById("podium-overlay");
const modePillsEl = document.getElementById("mode-pills");
const modeDescEl = document.getElementById("mode-desc");
const arenaPillsEl = document.getElementById("arena-pills");
const rosterListEl = document.getElementById("roster-list");
const playerCountEl = document.getElementById("player-count");
const champNameEl = document.getElementById("champ-name");
const standingsListEl = document.getElementById("standings-list");
const awardsListEl = document.getElementById("awards-list");

const KB_PLAYER_ID = "host-kb";

const engine = new GameEngine({
  onSendPlayer: (_id, msg) => shell.send(msg),
  onBroadcast: (msg) => shell.send(msg),
  onPhaseChange: (phase) => syncOverlays(phase),
  onRosterChange: () => {
    renderRoster();
    syncChoicePills();
    renderHudScores();
  },
  onScoreChange: () => renderHudScores(),
});

const shell = bindHostShell({
  gameId: "emberfall",
  engine,
  audio,
  kbPlayerId: KB_PLAYER_ID,
  kbAddLabel: "⌨️ Add Keyboard Player",
  kbRemoveLabel: "⌨️ Remove Keyboard Player",
});

// --- Choice Pills ---

let pillsInitialized = false;
function syncChoicePills() {
  if (!pillsInitialized) {
    pillsInitialized = true;
    modePillsEl.replaceChildren(...GAME_MODES.map((m) => {
      const btn = document.createElement("button");
      btn.dataset.mode = m.id;
      btn.className = "choice-pill";
      btn.textContent = m.name;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.0);
        engine.setMode(m.id);
        engine._broadcastLobbyMeta();
        syncChoicePills();
      };
      return btn;
    }));

    const arenaChoices = [
      { val: "rotate", label: "🎲 Rotate All" },
      ...ARENAS.map((a, idx) => ({ val: String(idx), label: a.name })),
    ];
    arenaPillsEl.replaceChildren(...arenaChoices.map((ch) => {
      const btn = document.createElement("button");
      btn.dataset.arena = ch.val;
      btn.className = "choice-pill";
      btn.textContent = ch.label;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.1);
        engine.setArena(ch.val === "rotate" ? "rotate" : Number(ch.val));
        engine._broadcastLobbyMeta();
        syncChoicePills();
      };
      return btn;
    }));
  }

  for (const btn of modePillsEl.children) btn.classList.toggle("selected", btn.dataset.mode === engine.mode);
  const curMode = GAME_MODES.find((m) => m.id === engine.mode);
  modeDescEl.textContent = curMode ? curMode.desc : "";

  const activeArena = String(engine.arenaMode);
  for (const btn of arenaPillsEl.children) btn.classList.toggle("selected", btn.dataset.arena === activeArena);
}

function renderRoster() {
  renderRosterChips(rosterListEl, playerCountEl, engine.players, {
    vipId: engine.getVipId(),
    getColor: (p) => p.palette.primary,
    emptyText: "Scan the QR code on your phone, or click “Add Keyboard Player” / “+ Bot” to play right now!",
  });
  shell.syncKbToggle();
}

function renderHudScores() {
  if (engine.phase === "lobby") {
    hudScoresEl.replaceChildren();
    return;
  }
  const list = [...engine.players.values()].sort((a, b) => b.score - a.score || a.slot - b.slot);
  hudScoresEl.replaceChildren(...list.map((p) => {
    const pill = document.createElement("div");
    pill.className = `score-pill${!p.alive ? " dead" : ""}`;
    pill.style.borderColor = p.palette.primary + "88";

    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = p.palette.primary;

    const name = document.createElement("span");
    name.textContent = p.name;

    const pts = document.createElement("span");
    pts.className = "pts";
    pts.textContent = String(p.score);

    pill.append(swatch, name, pts);
    return pill;
  }));
}

function renderPodium() {
  const winner = engine.matchWinner;
  champNameEl.textContent = winner ? winner.name : "DRAW";
  champNameEl.style.color = winner ? winner.palette.light : "#ffd43b";

  const sorted = [...engine.players.values()].sort(
    (a, b) => b.score - a.score || b.stats.kills - a.stats.kills || a.stats.deaths - b.stats.deaths
  );
  standingsListEl.replaceChildren(...sorted.map((p, idx) => {
    const row = document.createElement("div");
    row.className = "standing-row";
    row.style.borderLeftColor = p.palette.primary;

    const left = document.createElement("div");
    left.className = "standing-left";
    const rank = document.createElement("span");
    rank.className = "standing-rank";
    rank.textContent = `#${idx + 1}`;
    const info = document.createElement("div");
    const title = document.createElement("div");
    title.textContent = `${p.name} · ${HATS[p.hatIdx]?.name || "Archer"}`;
    const meta = document.createElement("div");
    meta.className = "standing-meta";
    meta.textContent = `${p.stats.kills} KOs · ${p.stats.catches} Catches · ${p.stats.stomps} Stomps`;
    info.append(title, meta);
    left.append(rank, info);

    const score = document.createElement("div");
    score.className = "standing-score";
    score.textContent = String(p.score);

    row.append(left, score);
    return row;
  }));

  renderAwardCards(awardsListEl, engine.awards, {
    getNameColor: (p) => p.palette.light,
    emptyText: "Play another round to unlock special awards!",
  });
}

function syncOverlays(phase) {
  lobbyOverlay.classList.toggle("hidden", phase !== "lobby");
  podiumOverlay.classList.toggle("hidden", phase !== "match_end");
  btnLobby.classList.toggle("hidden", phase === "lobby");
  hudTimerEl.classList.toggle("hidden", !(phase === "playing" && engine.mode === "headhunters"));
  if (phase === "match_end") renderPodium();
  renderHudScores();
}

// --- Optional Host Keyboard Controls ---

bindHostKeyboard({
  isActive: () => engine.players.has(KB_PLAYER_ID),
  onKeysChange: (kbDown) => {
    const left = kbDown.has("ArrowLeft") || kbDown.has("KeyA");
    const right = kbDown.has("ArrowRight") || kbDown.has("KeyD");
    const up = kbDown.has("ArrowUp") || kbDown.has("KeyW");
    const down = kbDown.has("ArrowDown") || kbDown.has("KeyS");
    engine.handlePlayerMessage(KB_PLAYER_ID, {
      t: "in",
      x: (right ? 1 : 0) - (left ? 1 : 0),
      y: (down ? 1 : 0) - (up ? 1 : 0),
      j: kbDown.has("Space") || kbDown.has("KeyZ"),
      s: kbDown.has("KeyX") || kbDown.has("KeyJ") || kbDown.has("ShiftLeft") || kbDown.has("ShiftRight"),
      d: kbDown.has("KeyC") || kbDown.has("KeyK"),
    });
  },
});

syncChoicePills();
renderRoster();
syncOverlays("lobby");

startGameLoop({
  stepDt: STEP,
  onStep: (dt) => engine.step(dt),
  onRender: () => renderGame(ctx, engine),
  onHudTick: () => {
    if (engine.phase === "playing") {
      if (engine.mode === "headhunters") hudTimerEl.textContent = `${Math.ceil(engine.matchTime)}s`;
      renderHudScores();
    }
  },
});
