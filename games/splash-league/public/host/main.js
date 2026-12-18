import { bindHostKeyboard, bindHostShell, renderAwardCards, renderRosterChips, startGameLoop } from "/shared/host-kit.js";
import { mod, ordinal } from "/shared/math.js";
import { swimmer } from "../shared/art.js";
import { GAME_ID, MODES, POOLS, TEAMS, keyInput } from "../shared/constants.js";
import { byId, icon, loadIcons, modeButtons } from "../shared/ui.js";
import { PoolAudio } from "./audio.js";
import { KEYBOARD, SplashGame } from "./engine.js";
import { inputFor, pigment } from "./play.js";
import { PoolRenderer } from "./renderer.js";

loadIcons();
const audio = new PoolAudio();
const game = new SplashGame(audio);
const renderer = new PoolRenderer(byId("game"), byId("splash-area"));
const chooseMode = modeButtons(index => game.select("mode", index));
const shell = bindHostShell({
  gameId: GAME_ID, engine: game, audio, kbPlayerId: KEYBOARD,
  kbAddLabel: "Keyboard", kbRemoveLabel: "Keyboard",
  onRoom({ code }) {
    byId("mini-code").textContent = byId("modal-code").textContent = code;
    const back = document.querySelector(".hub-back-btn");
    if (back) back.innerHTML = `${icon("arrow-left")}Games`;
  },
});

function showPool() {
  const pool = POOLS[game.pool];
  byId("pool-name").textContent = pool.name;
  byId("pool-feature").textContent = pool.feature;
  byId("pool-number").textContent = `${game.pool + 1} / ${POOLS.length}`;
  byId("pool-preview").innerHTML = `<svg viewBox="0 0 80 54" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path fill="${["#80e6ff", "#ffb6a7", "#92e6df", "#415190"][game.pool]}" d="M0 0H80V54H0Z"/>
    <circle fill="${game.pool === 3 ? "#f6ffff" : "#fff378"}" cx="56" cy="16" r="10"/>
    <path d="M0 29L29 26L40 21L52 29L80 19V42H0Z" fill="${pool.tile}"/>
    <path fill="${pool.water[0]}" d="M0 29H80V54H0Z"/>
    <path d="M0 33Q26 27 51 54H0" fill="#ffe5a5"/>
    <path d="M21 37Q24 27 18 13" stroke="#8f553b" stroke-width="5" fill="none"/>
    <path d="M18 17Q8 16 6 25Q4 14 14 13Q4 9 1 15Q4 3 17 11Q22 1 33 6L22 13Q37 7 39 20Q28 14 22 17Q29 16 28 26Z" fill="#08794f"/>
    <path d="M44 34H56M63 43H73M51 48H59" stroke="white" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

function showLobby() {
  const bots = game.bots.length;
  const active = game.players.has(KEYBOARD);
  const full = game.swimmers.length >= 8;
  shell.syncKbToggle();
  const keyboard = byId("btn-kb-player");
  keyboard.insertAdjacentHTML("afterbegin", icon(active ? "check" : "keyboard"));
  keyboard.setAttribute("aria-pressed", String(active));
  keyboard.disabled = !active && full;
  byId("btn-add-bot").disabled = full;
  byId("btn-rem-bot").disabled = !bots;
  byId("bot-count").value = bots;
  byId("objective").textContent = MODES[game.mode].goal;
  chooseMode(game.mode);
  showPool();
  renderRosterChips(byId("roster"), byId("count"), game.swimmers, {
    vipId: game.vip, getColor: pigment, emptyText: "",
  });
}

function showResults() {
  const tally = game.mode === 0 ? game.score.join(" : ") : game.mode === 1 ?
    `${game.ranking[0].possession.toFixed(1)}s` : `${game.saved} / ${game.target}`;
  byId("summary").textContent = `${MODES[game.mode].name}  |  ${tally}`;
  byId("result").textContent = game.result;
  byId("standings").replaceChildren(...game.ranking.map((player, index) => {
    const row = document.createElement("div");
    row.className = "standing-row";
    row.style.borderColor = game.mode ? pigment(player) : TEAMS[player.team].color;
    const value = game.mode === 0 ? `${player.goals} G / ${player.assists} A` : game.mode === 1 ?
      `${player.possession.toFixed(1)}s` : `${player.rescues} saved`;
    row.innerHTML = `<div class="standing-left"><span class="standing-rank">${ordinal(index + 1)}</span>${swimmer(player.look, player.color)}<span></span></div>
      <span class="standing-score">${value}</span>`;
    row.querySelector(".standing-left span:last-child").textContent = player.name;
    return row;
  }));
  renderAwardCards(byId("awards"), game.awards, { getNameColor: pigment, emptyText: "" });
}

function syncScreen() {
  const lobby = game.phase === "lobby";
  const finished = game.phase === "match_end";
  document.body.dataset.phase = game.phase;
  byId("lobby").classList.toggle("hidden", !lobby);
  byId("podium").classList.toggle("hidden", !finished);
  byId("pause-menu").classList.toggle("hidden", !game.paused);
  byId("pause").classList.toggle("hidden", game.paused || lobby || finished);
  byId("hud-join-pill").classList.toggle("hidden", lobby);
  if (lobby) showLobby();
  if (finished) showResults();
}

game.send = shell.send;
game.onChange = syncScreen;
byId("prev-pool").onclick = () => game.select("pool", mod(game.pool - 1, POOLS.length));
byId("next-pool").onclick = () => game.select("pool", mod(game.pool + 1, POOLS.length));
byId("qr-box").onclick = () => byId("hud-join-pill").click();
byId("pause").onclick = byId("resume").onclick = () => game.togglePause();
byId("btn-mute").addEventListener("click", ({ currentTarget }) => {
  currentTarget.innerHTML = icon(audio.muted ? "volume-x" : "volume-2");
  currentTarget.title = audio.muted ? "Unmute audio" : "Mute audio";
  currentTarget.setAttribute("aria-label", currentTarget.title);
});
byId("btn-music").addEventListener("click", ({ currentTarget }) => {
  currentTarget.setAttribute("aria-pressed", String(audio.musicEnabled));
});

let heldKeys;
bindHostKeyboard({
  isActive: () => game.players.has(KEYBOARD),
  onKeysChange(keys) {
    heldKeys = keys;
    inputFor(game.players.get(KEYBOARD), keyInput(keys));
  },
});
window.addEventListener("blur", () => {
  heldKeys?.clear();
  if (game.players.has(KEYBOARD)) inputFor(game.players.get(KEYBOARD), {});
});
window.addEventListener("keydown", event => {
  if (event.code === "KeyP" && !event.repeat) game.togglePause();
});

syncScreen();
renderer.draw(game);
startGameLoop({
  stepDt: 1 / 120, onStep: dt => game.step(dt), onRender: () => renderer.draw(game),
  onHudTick: () => game.sendStatus(), hudInterval: 0.08,
});