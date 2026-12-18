// Host screen orchestration for Apex Overdrive (powered by /shared/host-kit.js)

import { bindHostShell, renderRosterChips, renderAwardCards, bindHostKeyboard, startGameLoop } from "/shared/host-kit.js";
import { GAME_MODES, CAR_MODELS } from "../shared/constants.js";
import { TRACKS } from "./tracks.js";
import { RaceEngine, STEP } from "./engine.js";
import { RaceRenderer } from "./renderer.js";
import { audio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const hudStandingsEl = document.getElementById("hud-standings");
const hudAlertEl = document.getElementById("hud-alert");
const btnLobby = document.getElementById("btn-lobby");
const lobbyOverlay = document.getElementById("lobby-overlay");
const podiumOverlay = document.getElementById("podium-overlay");
const modePillsEl = document.getElementById("mode-pills");
const modeDescEl = document.getElementById("mode-desc");
const trackSectionEl = document.getElementById("track-section");
const trackPillsEl = document.getElementById("track-pills");
const rosterListEl = document.getElementById("roster-list");
const playerCountEl = document.getElementById("player-count");
const champNameEl = document.getElementById("champ-name");
const standingsListEl = document.getElementById("standings-list");
const awardsListEl = document.getElementById("awards-list");

const KB_PLAYER_ID = "host-kb";
const renderer = new RaceRenderer();

const engine = new RaceEngine({
  onSendPlayer: (_id, msg) => shell.send(msg),
  onBroadcast: (msg) => shell.send(msg),
  onPhaseChange: (phase) => syncOverlays(phase),
  onRosterChange: () => {
    renderRoster();
    syncChoicePills();
    renderHudStandings();
  },
  onHudChange: () => renderHudStandings(),
  onTrackChange: () => {
    renderer.clearSkids();
    syncChoicePills();
  },
  onClearSkids: () => renderer.clearSkids(),
});

const shell = bindHostShell({
  gameId: "apex-overdrive",
  engine,
  audio,
  kbPlayerId: KB_PLAYER_ID,
  kbAddLabel: "⌨️ Add Keyboard Driver",
  kbRemoveLabel: "⌨️ Remove Keyboard Driver",
});

// --- Choice Pills ---

let pillsBuilt = false;
function syncChoicePills() {
  if (!pillsBuilt) {
    pillsBuilt = true;
    modePillsEl.replaceChildren(...GAME_MODES.map((m) => {
      const btn = document.createElement("button");
      btn.dataset.mode = m.id;
      btn.className = "choice-pill";
      btn.textContent = m.name;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.0);
        engine.setMode(m.id);
        engine._broadcastMeta();
        syncChoicePills();
      };
      return btn;
    }));

    trackPillsEl.replaceChildren(...TRACKS.map((tr, idx) => {
      const btn = document.createElement("button");
      btn.dataset.track = String(idx);
      btn.className = "choice-pill";
      btn.textContent = tr.name;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.1);
        engine.setTrack(idx);
        engine._broadcastMeta();
        syncChoicePills();
      };
      return btn;
    }));
  }

  for (const btn of modePillsEl.children) btn.classList.toggle("selected", btn.dataset.mode === engine.mode);
  const curMode = GAME_MODES.find((m) => m.id === engine.mode);
  modeDescEl.textContent = curMode ? curMode.desc : "";

  trackSectionEl.classList.toggle("hidden", engine.mode === "bumper");
  for (const btn of trackPillsEl.children) btn.classList.toggle("selected", btn.dataset.track === String(engine.trackIndex));
}

function renderRoster() {
  renderRosterChips(rosterListEl, playerCountEl, engine.players, {
    vipId: engine.getVipId(),
    getColor: (p) => p.livery.primary,
    emptyText: "Scan the QR code on your phone, or click “Add Keyboard Driver” / “+ AI” to hit the track!",
  });
  shell.syncKbToggle();
}

function renderHudStandings() {
  if (engine.phase === "lobby") {
    hudStandingsEl.replaceChildren();
    return;
  }
  const sorted = [...engine.players.values()].sort((a, b) => a.rank - b.rank);
  hudStandingsEl.replaceChildren(...sorted.map((p) => {
    const pill = document.createElement("div");
    pill.className = `rank-pill${!p.alive || p.falling ? " dead" : ""}`;
    pill.style.borderColor = p.livery.primary + "99";

    const pos = document.createElement("span");
    pos.className = "pos";
    pos.textContent = `#${p.rank}`;

    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.background = p.livery.primary;

    const nm = document.createElement("span");
    nm.textContent = p.name;

    const meta = document.createElement("span");
    meta.className = "meta";
    if (engine.mode === "bumper") meta.textContent = `${p.score}★`;
    else if (engine.mode === "knockout") meta.textContent = p.alive ? `L${Math.max(1, p.lap)}` : "KO";
    else meta.textContent = p.finished ? "FIN" : `L${Math.min(engine.totalLaps, Math.max(1, p.lap))}/${engine.totalLaps}`;

    pill.append(pos, sw, nm, meta);
    return pill;
  }));
}

function renderPodium() {
  const winner = engine.matchWinner;
  champNameEl.textContent = winner ? winner.name : "FINISH";
  champNameEl.style.color = winner ? winner.livery.stripe : "#00e5ff";

  const sorted = [...engine.players.values()].sort((a, b) => a.rank - b.rank);
  standingsListEl.replaceChildren(...sorted.map((p, idx) => {
    const row = document.createElement("div");
    row.className = "standing-row";
    row.style.borderLeftColor = p.livery.primary;

    const left = document.createElement("div");
    left.className = "standing-left";
    const rank = document.createElement("span");
    rank.className = "standing-rank";
    rank.textContent = `#${idx + 1}`;
    const info = document.createElement("div");
    const title = document.createElement("div");
    title.textContent = `${p.name} · ${CAR_MODELS[p.modelIdx]?.name || "Racer"}`;
    const meta = document.createElement("div");
    meta.className = "standing-meta";
    const bestStr = p.bestLap < 999 ? `Best ${p.bestLap.toFixed(2)}s · ` : "";
    meta.textContent = engine.mode === "bumper"
      ? `${p.stats.ringOuts} Ring-Outs · ${p.stats.hitsLanded} Smashes`
      : `${bestStr}${p.stats.boosts} Boosts · ${Math.round(p.stats.driftDist / 10)}m Drift`;
    info.append(title, meta);
    left.append(rank, info);

    const sc = document.createElement("div");
    sc.className = "standing-score";
    if (engine.mode === "bumper") sc.textContent = `${p.score} WINS`;
    else if (engine.mode === "grand_prix") sc.textContent = p.finished ? `${p.finishTime.toFixed(2)}s` : "DNF";
    else sc.textContent = p.alive ? "SURVIVOR" : "KO";

    row.append(left, sc);
    return row;
  }));

  renderAwardCards(awardsListEl, engine.awards, {
    getNameColor: (p) => p.livery.stripe,
    emptyText: "Race another round to unlock telemetry awards!",
  });
}

function syncOverlays(phase) {
  lobbyOverlay.classList.toggle("hidden", phase !== "lobby");
  podiumOverlay.classList.toggle("hidden", phase !== "match_end");
  btnLobby.classList.toggle("hidden", phase === "lobby");
  if (phase === "match_end") renderPodium();
  renderHudStandings();
}

// --- Optional Host Keyboard Controls ---

bindHostKeyboard({
  isActive: () => engine.players.has(KB_PLAYER_ID),
  onKeysChange: (kbDown) => {
    const left = kbDown.has("ArrowLeft") || kbDown.has("KeyA");
    const right = kbDown.has("ArrowRight") || kbDown.has("KeyD");
    engine.handlePlayerMessage(KB_PLAYER_ID, {
      t: "in",
      mode: "arcade",
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      sx: 0, sy: 0,
      brake: kbDown.has("ArrowDown") || kbDown.has("KeyS"),
      drift: kbDown.has("Space") || kbDown.has("ShiftLeft") || kbDown.has("ShiftRight") || kbDown.has("KeyZ"),
      item: kbDown.has("KeyX") || kbDown.has("KeyE") || kbDown.has("Enter"),
    });
  },
});

syncChoicePills();
renderRoster();
syncOverlays("lobby");

startGameLoop({
  stepDt: STEP,
  onStep: (dt) => engine.step(dt),
  onRender: () => renderer.render(ctx, engine),
  onHudTick: () => {
    if (engine.phase === "playing") {
      renderHudStandings();
      if (engine.mode === "knockout") {
        const sec = Math.ceil(engine.knockoutTimer);
        hudAlertEl.textContent = `💥 KO IN ${sec}s`;
        hudAlertEl.classList.remove("hidden");
        hudAlertEl.classList.toggle("urgent", sec <= 3);
      } else if (engine.mode === "grand_prix" && engine.finishCountdown > 0) {
        hudAlertEl.textContent = `🏁 ${Math.ceil(engine.finishCountdown)}s`;
        hudAlertEl.classList.remove("hidden");
        hudAlertEl.classList.add("urgent");
      } else {
        hudAlertEl.classList.add("hidden");
      }
    } else {
      hudAlertEl.classList.add("hidden");
    }
  },
});
