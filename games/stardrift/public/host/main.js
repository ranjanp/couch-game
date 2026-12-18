// Host screen orchestration for Stardrift (powered by /shared/host-kit.js)

import { bindHostShell, renderRosterChips, renderAwardCards, bindHostKeyboard, startGameLoop } from "/shared/host-kit.js";
import { GAME_MODES, SHIP_MODELS } from "../shared/constants.js";
import { SECTORS } from "./sectors.js";
import { SpaceEngine, STEP } from "./engine.js";
import { renderSpace } from "./renderer.js";
import { audio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const hudScoresEl = document.getElementById("hud-scores");
const hudTimerEl = document.getElementById("hud-timer");
const bossBarEl = document.getElementById("boss-bar");
const bossTitleEl = document.getElementById("boss-title");
const bossLivesEl = document.getElementById("boss-lives");
const bossFillEl = document.getElementById("boss-fill");
const btnLobby = document.getElementById("btn-lobby");
const lobbyOverlay = document.getElementById("lobby-overlay");
const podiumOverlay = document.getElementById("podium-overlay");
const modePillsEl = document.getElementById("mode-pills");
const modeDescEl = document.getElementById("mode-desc");
const sectorSectionEl = document.getElementById("sector-section");
const sectorPillsEl = document.getElementById("sector-pills");
const rosterListEl = document.getElementById("roster-list");
const playerCountEl = document.getElementById("player-count");
const champCrownEl = document.getElementById("champ-crown");
const champSubEl = document.getElementById("champ-sub");
const champNameEl = document.getElementById("champ-name");
const standingsListEl = document.getElementById("standings-list");
const awardsListEl = document.getElementById("awards-list");

const KB_PLAYER_ID = "host-kb";

const engine = new SpaceEngine({
  onSendPlayer: (_id, msg) => shell.send(msg),
  onBroadcast: (msg) => shell.send(msg),
  onPhaseChange: (phase) => syncOverlays(phase),
  onRosterChange: () => {
    renderRoster();
    syncChoicePills();
    renderHudScores();
  },
  onHudChange: () => renderHudScores(),
});

const shell = bindHostShell({
  gameId: "stardrift",
  engine,
  audio,
  kbPlayerId: KB_PLAYER_ID,
  kbAddLabel: "⌨️ Add Keyboard Pilot",
  kbRemoveLabel: "⌨️ Remove Keyboard Pilot",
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

    const sectorChoices = [
      { val: "rotate", label: "🎲 Rotate All" },
      ...SECTORS.map((s, idx) => ({ val: String(idx), label: s.name })),
    ];
    sectorPillsEl.replaceChildren(...sectorChoices.map((ch) => {
      const btn = document.createElement("button");
      btn.dataset.sector = ch.val;
      btn.className = "choice-pill";
      btn.textContent = ch.label;
      btn.onclick = () => {
        audio.unlock();
        audio.uiClick(1.1);
        engine.setSector(ch.val === "rotate" ? "rotate" : Number(ch.val));
        engine._broadcastMeta();
        syncChoicePills();
      };
      return btn;
    }));
  }

  for (const btn of modePillsEl.children) btn.classList.toggle("selected", btn.dataset.mode === engine.mode);
  const curMode = GAME_MODES.find((m) => m.id === engine.mode);
  modeDescEl.textContent = curMode ? curMode.desc : "";

  sectorSectionEl.classList.toggle("hidden", engine.mode === "boss");
  const activeSector = String(engine.sectorMode);
  for (const btn of sectorPillsEl.children) btn.classList.toggle("selected", btn.dataset.sector === activeSector);
}

function renderRoster() {
  renderRosterChips(rosterListEl, playerCountEl, engine.players, {
    vipId: engine.getVipId(),
    getColor: (p) => p.palette.primary,
    emptyText: "Scan the QR code on your phone, or click “Add Keyboard Pilot” / “+ Wingman” to launch!",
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
    pill.className = `score-pill${p.state === "dead" ? " dead" : p.state === "pilot" ? " ejected" : ""}`;
    pill.style.borderColor = p.palette.primary + "99";

    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.background = p.palette.primary;

    const nm = document.createElement("span");
    nm.textContent = p.state === "pilot" ? `⚠️ ${p.name}` : p.name;

    const pts = document.createElement("span");
    pts.className = "pts";
    pts.textContent = engine.mode === "heist" ? `💎${p.score}` : engine.mode === "boss" ? `${p.score} DMG` : String(p.score);

    pill.append(sw, nm, pts);
    return pill;
  }));
}

function renderPodium() {
  if (engine.mode === "boss") {
    champCrownEl.textContent = engine.bossDefeated ? "🏆" : "☄️";
    champSubEl.textContent = engine.bossDefeated ? "CO-OP SQUADRON VICTORY · MVP" : "DREADNOUGHT PREVAILED";
    champNameEl.textContent = engine.bossDefeated && engine.matchWinner ? engine.matchWinner.name : "MISSION FAILED";
    champNameEl.style.color = engine.bossDefeated && engine.matchWinner ? engine.matchWinner.palette.light : "#ff4268";
  } else {
    champCrownEl.textContent = "👑";
    champSubEl.textContent = engine.mode === "heist" ? "BOUNTY KING" : "SECTOR ACE";
    champNameEl.textContent = engine.matchWinner ? engine.matchWinner.name : "DRAW";
    champNameEl.style.color = engine.matchWinner ? engine.matchWinner.palette.light : "#c77dff";
  }

  const sorted = [...engine.players.values()].sort(
    (a, b) => b.score - a.score || b.stats.pilotKOs - a.stats.pilotKOs || b.stats.shipKills - a.stats.shipKills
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
    title.textContent = `${p.name} · ${SHIP_MODELS[p.shipIdx]?.name || "Starfighter"}`;
    const meta = document.createElement("div");
    meta.className = "standing-meta";
    meta.textContent = engine.mode === "boss"
      ? `${Math.round(p.stats.bossDamage)} Boss DMG · ${p.stats.rescues} Rescues · ${p.stats.deflects} Deflects`
      : `${p.stats.shipKills} Hulls · ${p.stats.pilotKOs} Pilot KOs · ${p.stats.deflects} Deflects`;
    info.append(title, meta);
    left.append(rank, info);

    const sc = document.createElement("div");
    sc.className = "standing-score";
    sc.textContent = engine.mode === "heist" ? `💎 ${p.score}` : engine.mode === "boss" ? `${p.score} DMG` : String(p.score);

    row.append(left, sc);
    return row;
  }));

  renderAwardCards(awardsListEl, engine.awards, {
    getNameColor: (p) => p.palette.light,
    emptyText: "Launch another mission to earn squadron honors!",
  });
}

function syncOverlays(phase) {
  lobbyOverlay.classList.toggle("hidden", phase !== "lobby");
  podiumOverlay.classList.toggle("hidden", phase !== "match_end");
  btnLobby.classList.toggle("hidden", phase === "lobby");
  hudTimerEl.classList.toggle("hidden", !(phase === "playing" && engine.mode === "heist"));
  bossBarEl.classList.toggle("hidden", !(phase === "playing" && engine.mode === "boss"));
  if (phase === "match_end") renderPodium();
  renderHudScores();
}

// --- Optional Host Keyboard Pilot ---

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
      fire: kbDown.has("Space") || kbDown.has("KeyX") || kbDown.has("KeyJ"),
      dash: kbDown.has("ShiftLeft") || kbDown.has("ShiftRight") || kbDown.has("KeyC") || kbDown.has("KeyK"),
    });
  },
});

syncChoicePills();
renderRoster();
syncOverlays("lobby");

startGameLoop({
  stepDt: STEP,
  onStep: (dt) => engine.step(dt),
  onRender: () => renderSpace(ctx, engine),
  onHudTick: () => {
    if (engine.phase === "playing") {
      renderHudScores();
      if (engine.mode === "heist") {
        const sec = Math.ceil(engine.matchTime);
        hudTimerEl.textContent = `${sec}s`;
        hudTimerEl.classList.toggle("urgent", sec <= 10);
      } else if (engine.mode === "boss" && engine.boss) {
        const pct = Math.max(0, Math.round((engine.boss.hp / engine.boss.maxHp) * 100));
        bossFillEl.style.width = `${pct}%`;
        bossTitleEl.textContent = `☠️ DREADNOUGHT TITAN · PHASE ${engine.boss.phase}`;
        const activeCount = [...engine.players.values()].filter((p) => p.state !== "dead").length;
        bossLivesEl.textContent = `SQUAD ACTIVE: ${activeCount}/${engine.players.size}`;
      }
    }
  },
});
