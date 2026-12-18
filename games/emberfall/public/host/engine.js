// Core 120Hz simulation engine for Emberfall (uses /shared/math.js, /shared/roster.js, /shared/fx.js)

import { clamp, mod, wrapDelta, approach } from "/shared/math.js";
import { nextFreeSlot, nextFreeIndex, findVipId, sanitizeName } from "/shared/roster.js";
import { FxManager } from "/shared/fx.js";
import {
  WORLD_W, WORLD_H, TILE, COLS, ROWS,
  ARCHER_PALETTES, HATS, DEFAULT_NAMES, BOT_NAMES, ARROW_TYPES, GAME_MODES,
} from "../shared/constants.js";
import { ARENAS } from "./maps.js";
import { updateBotInput } from "./ai.js";
import { audio } from "./audio.js";

export const STEP = 1 / 120;

const PW = 24;
const PH = 34;
const ARROW_SIZE = 8;

const GRAVITY = 2150;
const MAX_FALL = 880;
const RUN_SPEED = 355;
const GROUND_ACCEL = 3800;
const AIR_ACCEL = 2300;
const ICE_ACCEL = 620;
const JUMP_VEL = 795;
const DOUBLE_JUMP_VEL = 710;
const WALL_JUMP_X = 415;
const WALL_JUMP_Y = 740;
const WALL_SLIDE_MAX = 175;
const SPRING_VEL = 1120;
const STOMP_BOUNCE = 610;
const DASH_SPEED = 860;
const DASH_DURATION = 0.145;
const DASH_COOLDOWN = 0.72;

const BASE_ARROW_SPEED = 970;
const ARROW_GRAVITY = 600;
const MAX_QUIVER = 6;
const START_ARROWS = 3;

function snapAimAngle(raw) {
  const oct = Math.round(raw / (Math.PI / 4)) * (Math.PI / 4);
  const diff = Math.atan2(Math.sin(raw - oct), Math.cos(raw - oct));
  return Math.abs(diff) < 0.16 ? oct : raw;
}

export class GameEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.players = new Map();
    this.nextBotId = -1;

    this.mode = "last_archer";
    this.arenaMode = "rotate";
    this.arenaIndex = 0;
    this.arena = ARENAS[0];
    this.targetScore = 5;

    this.phase = "lobby";
    this.phaseTimer = 0;
    this.countdownVal = 3;
    this.roundNumber = 0;
    this.roundTime = 0;
    this.matchTime = 0;
    this.suddenDeath = false;
    this.meteorTimer = 0;

    this.arrows = [];
    this.chests = [];
    this.chestTimer = 6;
    this.meteors = [];
    this.crown = null;

    // Shared visual FX + Emberfall-specific afterimages/laser beams
    this.fx = new FxManager(WORLD_W, WORLD_H, { wrapX: true });
    this.afterimages = [];
    this.laserBeams = [];
    this.ambientParticles = [];

    this.timeScale = 1;
    this.slowMoTimer = 0;
    this.camZoom = 1;
    this.camFocusX = WORLD_W / 2;
    this.camFocusY = WORLD_H / 2;
    this.worldTime = 0;

    this.roundWinner = null;
    this.roundBanner = "";
    this.matchWinner = null;
    this.awards = [];

    this._initAmbient();
  }

  // --- Arena & Tile Helpers ---

  setArena(indexOrRotate) {
    if (indexOrRotate === "rotate") {
      this.arenaMode = "rotate";
    } else {
      const idx = clamp(Number(indexOrRotate) || 0, 0, ARENAS.length - 1);
      this.arenaMode = idx;
      this.arenaIndex = idx;
      this.arena = ARENAS[idx];
      this._initAmbient();
      if (this.phase === "lobby") this._resetEntitiesForLobby();
    }
  }

  setMode(modeId) {
    const m = GAME_MODES.find((g) => g.id === modeId);
    if (!m) return;
    this.mode = m.id;
    if (m.targetScore) this.targetScore = m.targetScore;
  }

  tileAt(tx, ty) { return this.arena.grid[mod(ty, ROWS)][mod(tx, COLS)]; }
  isSolidTile(tx, ty) { const t = this.tileAt(tx, ty); return t === "#" || t === "I"; }
  isSolidOrPlatform(tx, ty) { const t = this.tileAt(tx, ty); return t === "#" || t === "I" || t === "="; }
  isIceTile(tx, ty) { return this.tileAt(tx, ty) === "I"; }
  isLowGravAt(x, y) { return this.tileAt(Math.floor(x / TILE), Math.floor(y / TILE)) === "G"; }

  blockedSolid(x, y, w, h) {
    const minTx = Math.floor(x / TILE);
    const maxTx = Math.floor((x + w - 0.01) / TILE);
    const minTy = Math.floor(y / TILE);
    const maxTy = Math.floor((y + h - 0.01) / TILE);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (this.isSolidTile(tx, ty)) return true;
      }
    }
    return false;
  }

  hasLineOfSight(x1, y1, x2, y2) {
    const dx = wrapDelta(x2 - x1, WORLD_W);
    const dy = wrapDelta(y2 - y1, WORLD_H);
    const steps = Math.ceil(Math.hypot(dx, dy) / 24);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = mod(x1 + dx * t, WORLD_W);
      const sy = mod(y1 + dy * t, WORLD_H);
      if (this.isSolidTile(Math.floor(sx / TILE), Math.floor(sy / TILE))) return false;
    }
    return true;
  }

  // --- Players & Bots ---

  addPlayer(id, { isBot = false, isKeyboard = false } = {}) {
    if (this.players.size >= 8) return null;
    const slot = nextFreeSlot(this.players);
    const colorIdx = nextFreeIndex(this.players, "colorIdx", ARCHER_PALETTES.length, slot % ARCHER_PALETTES.length);
    const hatIdx = slot % HATS.length;
    const botCount = [...this.players.values()].filter((p) => p.isBot).length;
    const name = isBot
      ? BOT_NAMES[botCount % BOT_NAMES.length]
      : isKeyboard ? "HOST·P1" : DEFAULT_NAMES[slot % DEFAULT_NAMES.length];

    const p = {
      id, slot, isBot, isKeyboard, connected: true, ready: isBot || isKeyboard,
      name, colorIdx, palette: ARCHER_PALETTES[colorIdx], hatIdx,
      score: 0, w: PW, h: PH, x: 0, y: 0, vx: 0, vy: 0, facing: 1,
      grounded: false, onIce: false, onOneWay: false, wallDir: 0,
      coyote: 0, jumpBuf: 0, dashBuf: 0, dropTimer: 0,
      dashTimer: 0, dashCd: 0, dashVx: 0, dashVy: 0, ghostTimer: 0,
      drawing: false, drawTime: 0, wantDraw: false, emptyHintCd: 0, aimAngle: 0,
      quiver: [], shield: false, wings: false, airJumps: 0, invuln: 0,
      alive: true, respawnTimer: 0, squashX: 1, squashY: 1, runCycle: 0, cape: [],
      in: { x: 0, y: 0, j: false, s: false, d: false },
      prevIn: { j: false, s: false, d: false },
      stats: this._freshStats(), streak: 0,
    };

    this.players.set(id, p);
    const spot = this.arena.spawns[slot % this.arena.spawns.length];
    this._spawnPlayer(p, spot, this.phase === "playing" && this.mode === "last_archer");

    audio.playerJoin();
    this._syncPlayerIdentity(p);
    this._syncPlayerStatus(p);
    this.callbacks.onRosterChange?.();
    return p;
  }

  addBot() { return this.players.size < 8 ? this.addPlayer(this.nextBotId--, { isBot: true }) : null; }

  removeBot() {
    const bots = [...this.players.values()].filter((p) => p.isBot);
    if (bots.length === 0) return false;
    this.removePlayer(bots[bots.length - 1].id);
    return true;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.crown && this.crown.holder === id) this._dropCrown(p.x + p.w / 2, p.y + p.h / 2, 0, -250);
    this.players.delete(id);
    this._updateVipFlags();
    this.callbacks.onRosterChange?.();
    this.callbacks.onScoreChange?.();
  }

  setPlayerConnected(id, connected) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    if (!connected) p.in = { x: 0, y: 0, j: false, s: false, d: false };
    else { this._syncPlayerIdentity(p); this._syncPlayerStatus(p); }
    this.callbacks.onRosterChange?.();
  }

  getVipId() { return findVipId(this.players); }

  _updateVipFlags() {
    const vipId = this.getVipId();
    for (const p of this.players.values()) if (!p.isBot && !p.isKeyboard) this._syncPlayerIdentity(p, vipId);
  }

  _syncPlayerIdentity(p, vipId = this.getVipId()) {
    if (p.isBot || p.isKeyboard) return;
    this.callbacks.onSendPlayer?.(p.id, {
      to: p.id, t: "you", id: p.id, slot: p.slot, name: p.name,
      colorIdx: p.colorIdx, color: p.palette.primary, hatIdx: p.hatIdx,
      ready: p.ready, vip: p.id === vipId, phase: this.phase, mode: this.mode, arenaMode: this.arenaMode,
    });
  }

  _syncPlayerStatus(p, haptic = null) {
    if (p.isBot || p.isKeyboard) return;
    this.callbacks.onSendPlayer?.(p.id, {
      to: p.id, t: "st", alive: p.alive, quiver: p.quiver,
      shield: p.shield, wings: p.wings, dashReady: p.dashCd <= 0.02,
      score: p.score, hasCrown: this.crown?.holder === p.id, phase: this.phase, haptic,
    });
  }

  handlePlayerMessage(id, d) {
    const p = this.players.get(id);
    if (!p || !d) return;

    if (d.t === "in" || "x" in d) {
      const nextJ = Boolean(d.j), nextS = Boolean(d.s), nextD = Boolean(d.d);
      if (nextJ && !p.in.j) p.jumpBuf = 0.13;
      if (nextS && !p.in.s) p.wantDraw = true;
      if (nextD && !p.in.d) p.dashBuf = 0.11;
      p.in = { x: clamp(Number(d.x) || 0, -1, 1), y: clamp(Number(d.y) || 0, -1, 1), j: nextJ, s: nextS, d: nextD };
      return;
    }

    if (d.t === "custom") {
      const clean = sanitizeName(d.name);
      if (clean) p.name = clean;
      if (typeof d.colorIdx === "number") {
        p.colorIdx = mod(Math.floor(d.colorIdx), ARCHER_PALETTES.length);
        p.palette = ARCHER_PALETTES[p.colorIdx];
      }
      if (typeof d.hatIdx === "number") p.hatIdx = mod(Math.floor(d.hatIdx), HATS.length);
      if (typeof d.ready === "boolean") p.ready = d.ready;
      audio.uiClick(1.1);
      this._syncPlayerIdentity(p);
      this.callbacks.onRosterChange?.();
      return;
    }

    if (d.t === "react" && typeof d.emoji === "string") {
      this.fx.reaction(p.name, p.palette.primary, d.emoji.slice(0, 4));
      return;
    }

    if (d.t === "vip" && id === this.getVipId()) {
      if (d.cmd === "mode" && typeof d.value === "string") {
        this.setMode(d.value); this.callbacks.onRosterChange?.(); this._broadcastLobbyMeta();
      } else if (d.cmd === "arena") {
        this.setArena(d.value); this.callbacks.onRosterChange?.(); this._broadcastLobbyMeta();
      } else if (d.cmd === "addBot") this.addBot();
      else if (d.cmd === "removeBot") this.removeBot();
      else if (d.cmd === "start" && (this.phase === "lobby" || this.phase === "match_end")) this.startMatch();
      else if (d.cmd === "lobby") this.returnToLobby();
    }
  }

  _broadcastLobbyMeta() {
    this.callbacks.onBroadcast?.({ to: "all", t: "meta", phase: this.phase, mode: this.mode, arenaMode: this.arenaMode });
  }

  _freshStats() {
    return { kills: 0, deaths: 0, selfKills: 0, shotsFired: 0, hits: 0, catches: 0, stomps: 0, bombKills: 0, chestsOpened: 0, longestKill: 0, dashes: 0, timeAlive: 0 };
  }

  _spawnPlayer(p, [tx, ty], deadInProgress = false) {
    const x = tx * TILE + (TILE - PW) / 2;
    const y = (ty + 1) * TILE - PH;
    Object.assign(p, {
      x, y, vx: 0, vy: 0, facing: tx < COLS / 2 ? 1 : -1,
      grounded: false, onIce: false, onOneWay: false, wallDir: 0,
      coyote: 0, jumpBuf: 0, dashBuf: 0, dropTimer: 0,
      dashTimer: 0, dashCd: 0, dashVx: 0, dashVy: 0, ghostTimer: 0,
      drawing: false, drawTime: 0, wantDraw: false, emptyHintCd: 0,
      aimAngle: tx < COLS / 2 ? 0 : Math.PI,
      quiver: Array(START_ARROWS).fill("normal"),
      shield: false, wings: false, airJumps: 0, invuln: 1.15,
      alive: !deadInProgress, respawnTimer: 0, squashX: 1.25, squashY: 0.78, runCycle: 0,
      cape: Array.from({ length: 6 }, () => ({ x: x + PW / 2, y: y + 10 })),
    });
    if (!deadInProgress) {
      this._burst(x + PW / 2, y + PH / 2, p.palette.light, 14, 200, 0.45);
      this.fx.shockwave(x + PW / 2, y + PH / 2, p.palette.primary, 48, 0.35);
    }
    this._syncPlayerStatus(p);
  }

  _burst(x, y, color, count, speed, life) {
    this.fx.burst(x, y, color, count, speed, life, { grav: 420, upBias: 40 });
  }

  // --- Match & Round Flow ---

  startMatch() {
    if (this.players.size === 0) { this.addBot(); this.addBot(); this.addBot(); }
    else if (this.players.size === 1) { this.addBot(); this.addBot(); }

    for (const p of this.players.values()) {
      p.score = 0; p.streak = 0; p.stats = this._freshStats(); p.ready = true;
    }
    this.roundNumber = 0;
    this.matchWinner = null;
    this.awards = [];
    this.callbacks.onScoreChange?.();
    this._startRound();
  }

  returnToLobby() {
    this.phase = "lobby";
    this.roundWinner = null;
    this.matchWinner = null;
    this.suddenDeath = false;
    this.timeScale = 1;
    this.slowMoTimer = 0;
    this.camZoom = 1;
    audio.setIntensity("lobby");
    this._resetEntitiesForLobby();
    this._broadcastLobbyMeta();
    this.callbacks.onPhaseChange?.("lobby");
  }

  _resetEntitiesForLobby() {
    this.arrows = []; this.chests = []; this.meteors = []; this.crown = null; this.chestTimer = 5;
    let i = 0;
    for (const p of this.players.values()) this._spawnPlayer(p, this.arena.spawns[i++ % this.arena.spawns.length]);
  }

  _startRound() {
    this.roundNumber++;
    if (this.arenaMode === "rotate") {
      if (this.roundNumber > 1) this.arenaIndex = (this.arenaIndex + 1) % ARENAS.length;
      this.arena = ARENAS[this.arenaIndex];
      this._initAmbient();
    } else {
      this.arena = ARENAS[this.arenaIndex];
    }

    this.arrows = []; this.chests = []; this.meteors = []; this.laserBeams = [];
    this.fx.clearRoundFx();
    this.roundWinner = null; this.roundBanner = "";
    this.roundTime = 0; this.suddenDeath = false; this.meteorTimer = 1.0; this.chestTimer = 6.5;
    this.timeScale = 1; this.slowMoTimer = 0; this.camZoom = 1;

    if (this.mode === "headhunters") this.matchTime = GAME_MODES.find((g) => g.id === "headhunters").duration;

    if (this.mode === "crown") {
      const [cx, cy] = this.arena.crownSpawn;
      this.crown = { x: cx * TILE + TILE / 2, y: cy * TILE + TILE / 2, vx: 0, vy: 0, holder: null, scoreAcc: 0, dropCooldown: 0 };
    } else {
      this.crown = null;
    }

    const spots = [...this.arena.spawns].sort(() => Math.random() - 0.5);
    let i = 0;
    for (const p of this.players.values()) this._spawnPlayer(p, spots[i++ % spots.length]);

    this.phase = "countdown";
    this.phaseTimer = 2.1;
    this.countdownVal = 3;
    audio.countdown(3);
    audio.setIntensity("battle");
    this._broadcastLobbyMeta();
    this.callbacks.onPhaseChange?.("countdown");
    this.callbacks.onScoreChange?.();
  }

  // --- Main Fixed-Step Update ---

  step(realDt) {
    this.worldTime += realDt;
    this._updateAmbient(realDt);
    this.fx.updateReactions(realDt, this.worldTime);

    if (this.fx.tickHitStop(realDt)) return;

    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= realDt;
      if (this.slowMoTimer <= 0) this.timeScale = 1;
    }

    const dt = realDt * this.timeScale;
    this.fx.updateCamera(realDt);

    const targetZoom = this.slowMoTimer > 0 ? 1.14 : 1.0;
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, realDt * 7);
    if (this.slowMoTimer <= 0) {
      this.camFocusX += (WORLD_W / 2 - this.camFocusX) * Math.min(1, realDt * 5);
      this.camFocusY += (WORLD_H / 2 - this.camFocusY) * Math.min(1, realDt * 5);
    }

    this.fx.update(dt);
    for (const g of this.afterimages) g.alpha -= dt * 3.6;
    this.afterimages = this.afterimages.filter((g) => g.alpha > 0);
    for (const lb of this.laserBeams) lb.life -= dt;
    this.laserBeams = this.laserBeams.filter((lb) => lb.life > 0);

    if (this.phase === "countdown") {
      this.phaseTimer -= realDt;
      const nextVal = Math.ceil(this.phaseTimer / 0.65);
      if (nextVal < this.countdownVal && nextVal >= 1) {
        this.countdownVal = nextVal;
        audio.countdown(nextVal);
      }
      for (const p of this.players.values()) this._updateCape(p, dt);
      if (this.phaseTimer <= 0) {
        this.phase = "playing";
        audio.countdown(0);
        this.fx.callout(WORLD_W / 2, WORLD_H / 2 - 40, "FIGHT!", "#ffd43b", 1.7);
        this._broadcastLobbyMeta();
        this.callbacks.onPhaseChange?.("playing");
      }
      return;
    }

    if (this.phase === "match_end") {
      this.fx.confetti(ARCHER_PALETTES.map((p) => p.primary), 18, realDt);
      return;
    }

    const activePlay = this.phase === "playing" || this.phase === "lobby";

    if (activePlay) {
      for (const p of this.players.values()) {
        if (p.isBot && p.alive) {
          const botIn = updateBotInput(p, this, dt);
          if (botIn.j && !p.in.j) p.jumpBuf = 0.13;
          if (botIn.s && !p.in.s) p.wantDraw = true;
          if (botIn.d && !p.in.d) p.dashBuf = 0.11;
          p.in = botIn;
        }
      }
    }

    for (const p of this.players.values()) {
      if (p.alive) {
        if (this.phase === "playing") p.stats.timeAlive += dt;
        this._updatePlayer(p, dt);
      } else if (this.phase === "lobby" || (this.phase === "playing" && this.mode !== "last_archer")) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) this._spawnPlayer(p, this._bestRespawnSpot());
      }
    }

    this._updateArrows(dt);
    this._updateChests(dt);
    if (this.crown) this._updateCrown(dt);
    if (this.suddenDeath && this.phase === "playing") this._updateMeteors(dt);
    this._resolveCollisions();

    if (this.phase === "playing") {
      this._updateModeRules(dt);
    } else if (this.phase === "round_end") {
      this.phaseTimer -= realDt;
      if (this.phaseTimer <= 0) {
        if (this.matchWinner) this._enterMatchEnd();
        else this._startRound();
      }
    }
  }

  _bestRespawnSpot() {
    let best = this.arena.spawns[0], bestScore = -1;
    for (const spot of this.arena.spawns) {
      const sx = spot[0] * TILE + TILE / 2, sy = spot[1] * TILE + TILE / 2;
      let minD = 9999;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const d = Math.hypot(wrapDelta(p.x - sx, WORLD_W), wrapDelta(p.y - sy, WORLD_H));
        if (d < minD) minD = d;
      }
      if (minD > bestScore) { bestScore = minD; best = spot; }
    }
    return best;
  }

  // --- Player Physics & Actions ---

  _updatePlayer(p, dt) {
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.dropTimer > 0) p.dropTimer = Math.max(0, p.dropTimer - dt);
    if (p.emptyHintCd > 0) p.emptyHintCd = Math.max(0, p.emptyHintCd - dt);
    const prevDashCd = p.dashCd;
    if (p.dashCd > 0) {
      p.dashCd = Math.max(0, p.dashCd - dt);
      if (prevDashCd > 0 && p.dashCd === 0) this._syncPlayerStatus(p);
    }

    p.squashX += (1 - p.squashX) * Math.min(1, dt * 16);
    p.squashY += (1 - p.squashY) * Math.min(1, dt * 16);

    const lowG = this.isLowGravAt(p.x + p.w / 2, p.y + p.h / 2);
    const hasCrown = this.crown?.holder === p.id;
    const speedMult = (hasCrown ? 1.12 : 1.0) * (p.drawing && p.grounded ? 0.52 : 1.0);

    p.dashBuf = Math.max(0, p.dashBuf - dt);
    if (p.dashBuf > 0 && p.dashCd <= 0 && p.dashTimer <= 0) this._startDash(p);

    const pressedShoot = p.wantDraw || (p.in.s && !p.prevIn.s);
    p.wantDraw = false;
    if (pressedShoot && p.dashTimer <= 0) {
      if (p.quiver.length > 0) {
        p.drawing = true; p.drawTime = 0; p.aimAngle = p.facing > 0 ? 0 : Math.PI;
      } else if (p.emptyHintCd <= 0) {
        p.emptyHintCd = 0.7;
        audio.emptyQuiver();
        this.fx.callout(p.x + p.w / 2, p.y - 14, "EMPTY!", "#ff9aa2", 0.72);
      }
    }
    if (p.drawing) {
      if (p.quiver.length === 0) {
        p.drawing = false;
      } else {
        p.drawTime = Math.min(0.65, p.drawTime + dt);
        const stickMag = Math.hypot(p.in.x, p.in.y);
        if (stickMag > 0.22) {
          p.aimAngle = snapAimAngle(Math.atan2(p.in.y, p.in.x));
          if (Math.abs(p.in.x) > 0.2) p.facing = Math.sign(p.in.x);
        } else {
          p.aimAngle = p.facing > 0 ? 0 : Math.PI;
        }
        if (!p.in.s) {
          this._shoot(p);
          p.drawing = false;
          p.drawTime = 0;
        }
      }
    }

    p.coyote = p.grounded ? 0.1 : Math.max(0, p.coyote - dt);
    p.jumpBuf = Math.max(0, p.jumpBuf - dt);

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashVx; p.vy = p.dashVy;
      p.ghostTimer -= dt;
      if (p.ghostTimer <= 0) {
        p.ghostTimer = 0.024;
        this.afterimages.push({ x: p.x, y: p.y, w: p.w, h: p.h, facing: p.facing, color: p.palette.primary, light: p.palette.light, hatIdx: p.hatIdx, alpha: 0.65 });
      }
      if (p.jumpBuf > 0 && (p.grounded || p.coyote > 0)) {
        p.dashTimer = 0; p.vy = -JUMP_VEL * 0.94; p.vx = p.dashVx * 0.72;
        p.jumpBuf = 0; p.coyote = 0; p.squashX = 0.72; p.squashY = 1.35;
        audio.jump(true);
        this._burst(p.x + p.w / 2, p.y + p.h, p.palette.light, 10, 170, 0.3);
      } else if (p.dashTimer <= 0) {
        p.vx *= 0.48; p.vy *= 0.45;
      }
    } else {
      const moveX = Math.abs(p.in.x) > 0.22 ? Math.sign(p.in.x) * Math.min(1, Math.abs(p.in.x) * 1.25) : 0;
      if (Math.abs(moveX) > 0.1 && !p.drawing) p.facing = Math.sign(moveX);

      const accel = p.grounded ? (p.onIce ? ICE_ACCEL : GROUND_ACCEL) : AIR_ACCEL;
      p.vx = approach(p.vx, moveX * RUN_SPEED * speedMult, accel * dt);

      const grav = GRAVITY * (lowG ? 0.42 : 1.0);
      const maxFall = MAX_FALL * (lowG ? 0.55 : 1.0);
      p.vy = Math.min(p.vy + grav * dt, maxFall);

      p.wallDir = 0;
      if (!p.grounded) {
        if (this.blockedSolid(p.x + 2, p.y + 4, p.w, p.h - 8)) p.wallDir = 1;
        else if (this.blockedSolid(p.x - 2, p.y + 4, p.w, p.h - 8)) p.wallDir = -1;
      }
      if (p.wallDir !== 0 && p.vy > WALL_SLIDE_MAX && Math.sign(moveX) === p.wallDir) {
        p.vy = WALL_SLIDE_MAX;
        if (Math.random() < dt * 24) {
          this.fx.addParticle({
            x: p.x + (p.wallDir > 0 ? p.w : 0), y: p.y + p.h * 0.65,
            vx: -p.wallDir * (20 + Math.random() * 45), vy: -20 - Math.random() * 40,
            size: 3, color: "#cfd8ee", life: 0.25, maxLife: 0.25, grav: 200,
          });
        }
      }

      if (p.jumpBuf > 0 && p.onOneWay && p.in.y > 0.65) {
        p.dropTimer = 0.18; p.jumpBuf = 0; p.grounded = false; p.y = mod(p.y + 4, WORLD_H); p.vy = 140;
      } else if (p.jumpBuf > 0) {
        if (p.coyote > 0) {
          p.vy = -JUMP_VEL * (lowG ? 0.78 : 1.0); p.jumpBuf = 0; p.coyote = 0; p.grounded = false;
          p.squashX = 0.76; p.squashY = 1.28; audio.jump(false);
          this._burst(p.x + p.w / 2, p.y + p.h, "#d8e0f5", 6, 110, 0.25);
        } else if (p.wallDir !== 0) {
          p.vy = -WALL_JUMP_Y; p.vx = -p.wallDir * WALL_JUMP_X; p.facing = -p.wallDir; p.jumpBuf = 0;
          p.squashX = 0.75; p.squashY = 1.28; audio.wallJump();
          this._burst(p.x + (p.wallDir > 0 ? p.w : 0), p.y + p.h * 0.5, "#ffffff", 8, 150, 0.28);
        } else if (p.wings && p.airJumps > 0) {
          p.airJumps--; p.vy = -DOUBLE_JUMP_VEL; p.jumpBuf = 0;
          p.squashX = 0.78; p.squashY = 1.25; audio.jump(true);
          this.fx.shockwave(p.x + p.w / 2, p.y + p.h, "#7ce8ff", 30, 0.25);
          this._burst(p.x + p.w / 2, p.y + p.h, "#c4f5ff", 9, 140, 0.3);
        }
      }

      if (!p.in.j && p.vy < -280) p.vy = approach(p.vy, -280, 2600 * dt);
    }

    const prevGrounded = p.grounded, prevVy = p.vy;
    if (this._moveAxis(p, "x", p.vx * dt)) p.vx = 0;

    const prevBottom = p.y + p.h;
    const hitY = this._moveAxisY(p, p.vy * dt, prevBottom);
    p.grounded = hitY && p.vy > 0;
    if (hitY) p.vy = 0;

    p.onIce = false; p.onOneWay = false;
    if (p.grounded) {
      p.airJumps = p.wings ? 1 : 0;
      const footTy = mod(Math.floor((p.y + p.h + 2) / TILE), ROWS);
      const leftTx = mod(Math.floor((p.x + 2) / TILE), COLS);
      const rightTx = mod(Math.floor((p.x + p.w - 2) / TILE), COLS);
      p.onIce = this.isIceTile(leftTx, footTy) || this.isIceTile(rightTx, footTy);
      const tL = this.tileAt(leftTx, footTy), tR = this.tileAt(rightTx, footTy);
      p.onOneWay = (tL === "=" || tR === "=") && !this.isSolidTile(leftTx, footTy) && !this.isSolidTile(rightTx, footTy);

      if (!prevGrounded && prevVy > 220) {
        p.squashX = 1.26; p.squashY = 0.76;
        this._burst(p.x + p.w / 2, p.y + p.h, p.onIce ? "#a6ecff" : "#cfd8ee", 5, 85, 0.22);
      }

      if (Math.abs(p.vx) > 40) {
        p.runCycle += dt * Math.abs(p.vx) * 0.048;
        if (Math.random() < dt * 10) {
          this.fx.addParticle({
            x: p.x + p.w / 2, y: p.y + p.h - 2,
            vx: -Math.sign(p.vx) * (25 + Math.random() * 40), vy: -15 - Math.random() * 35,
            size: p.onIce ? 3.5 : 3, color: p.onIce ? "#b5f3ff" : "rgba(220,225,245,0.65)",
            life: 0.24, maxLife: 0.24, grav: 120,
          });
        }
      }
    }

    const centerTx = mod(Math.floor((p.x + p.w / 2) / TILE), COLS);
    const footCellTy = mod(Math.floor((p.y + p.h - 3) / TILE), ROWS);
    if (this.tileAt(centerTx, footCellTy) === "^" && p.vy >= -200) {
      p.vy = -SPRING_VEL; p.grounded = false; p.airJumps = p.wings ? 1 : 0;
      p.squashX = 0.68; p.squashY = 1.42;
      audio.springBounce(); this.fx.shake(4.5);
      this.fx.shockwave(centerTx * TILE + TILE / 2, footCellTy * TILE + TILE * 0.8, "#ff9f43", 55, 0.35);
      this._burst(centerTx * TILE + TILE / 2, footCellTy * TILE + TILE * 0.8, "#ffbe55", 14, 240, 0.4);
    }

    if (lowG && Math.random() < dt * 14) {
      this.fx.addParticle({
        x: p.x + Math.random() * p.w, y: p.y + Math.random() * p.h,
        vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 30,
        size: 2.5, color: "#d79eff", life: 0.4, maxLife: 0.4, grav: -20,
      });
    }

    this._updateCape(p, dt);
    p.prevIn = { j: p.in.j, s: p.in.s, d: p.in.d };
  }

  _startDash(p) {
    p.dashBuf = 0; p.dashTimer = DASH_DURATION; p.dashCd = DASH_COOLDOWN;
    p.drawing = false; p.drawTime = 0; p.stats.dashes++;

    let ang = p.facing > 0 ? 0 : Math.PI;
    if (Math.hypot(p.in.x, p.in.y) > 0.25) {
      ang = snapAimAngle(Math.atan2(p.in.y, p.in.x));
      if (Math.abs(p.in.x) > 0.15) p.facing = Math.sign(p.in.x);
    }
    p.dashVx = Math.cos(ang) * DASH_SPEED;
    p.dashVy = Math.sin(ang) * DASH_SPEED;
    p.squashX = 1.35; p.squashY = 0.72;
    audio.dash(); this.fx.shake(3);
    this._burst(p.x + p.w / 2, p.y + p.h / 2, p.palette.light, 10, 180, 0.28);
    this._syncPlayerStatus(p, "dash");
  }

  _shoot(p) {
    if (p.quiver.length === 0) return;
    const type = p.quiver.pop();
    const charge = clamp(p.drawTime / 0.5, 0, 1);
    const speed = BASE_ARROW_SPEED * (1 + charge * 0.28);
    const angle = p.aimAngle;

    p.stats.shotsFired++;
    audio.shoot(type, charge);
    this.fx.shake(type === "laser" || type === "bomb" ? 4.5 : 2.2);

    p.vx -= Math.cos(angle) * 55;
    p.vy -= Math.sin(angle) * 35;

    const sx = mod(p.x + p.w / 2 + Math.cos(angle) * 14 - ARROW_SIZE / 2, WORLD_W);
    const sy = mod(p.y + p.h * 0.45 + Math.sin(angle) * 14 - ARROW_SIZE / 2, WORLD_H);

    const spawnArrow = (ang, arrowType, spdMult = 1) => {
      const spd = (arrowType === "laser" ? 1680 : speed) * spdMult;
      this.arrows.push({
        x: sx, y: sy, w: ARROW_SIZE, h: ARROW_SIZE,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, angle: ang,
        type: arrowType, owner: p.id, ownerPalette: p.palette,
        originX: p.x + p.w / 2, originY: p.y + p.h / 2,
        age: 0, live: true, stuck: false, taken: false,
        bouncesLeft: arrowType === "laser" ? 3 : 0, fuse: arrowType === "bomb" ? 0.65 : 0, armed: false, trail: [],
      });
    };

    if (type === "triple") {
      spawnArrow(angle - 0.14, "normal", 0.96);
      spawnArrow(angle, "normal", 1.04);
      spawnArrow(angle + 0.14, "normal", 0.96);
      this._burst(sx, sy, ARROW_TYPES.triple.color, 12, 190, 0.3);
    } else {
      spawnArrow(angle, type);
      this._burst(sx, sy, ARROW_TYPES[type].accent, 7, 150, 0.24);
    }
    this._syncPlayerStatus(p, "shoot");
  }

  _moveAxis(e, axis, delta) {
    const size = axis === "x" ? e.w : e.h;
    const bound = axis === "x" ? WORLD_W : WORLD_H;
    e[axis] += delta;
    const hit = this.blockedSolid(e.x, e.y, e.w, e.h);
    if (hit) {
      e[axis] = delta > 0
        ? Math.floor((e[axis] + size - 0.01) / TILE) * TILE - size
        : (Math.floor(e[axis] / TILE) + 1) * TILE;
    }
    e[axis] = mod(e[axis], bound);
    return hit;
  }

  _moveAxisY(p, delta, prevBottom) {
    p.y += delta;
    if (this.blockedSolid(p.x, p.y, p.w, p.h)) {
      p.y = delta > 0
        ? Math.floor((p.y + p.h - 0.01) / TILE) * TILE - p.h
        : (Math.floor(p.y / TILE) + 1) * TILE;
      p.y = mod(p.y, WORLD_H);
      return true;
    }
    if (delta > 0 && p.dropTimer <= 0) {
      const newBottom = p.y + p.h;
      const platRow = Math.floor((newBottom - 0.01) / TILE);
      const platTop = platRow * TILE;
      if (prevBottom <= platTop + 6 && newBottom >= platTop) {
        const minTx = Math.floor((p.x + 2) / TILE);
        const maxTx = Math.floor((p.x + p.w - 2) / TILE);
        for (let tx = minTx; tx <= maxTx; tx++) {
          if (this.tileAt(tx, platRow) === "=") { p.y = mod(platTop - p.h, WORLD_H); return true; }
        }
      }
    }
    p.y = mod(p.y, WORLD_H);
    return false;
  }

  _updateCape(p, dt) {
    const anchorX = p.x + p.w / 2 - p.facing * 5;
    const anchorY = p.y + 11;
    if (!p.cape || p.cape.length !== 6) p.cape = Array.from({ length: 6 }, () => ({ x: anchorX, y: anchorY }));
    p.cape[0].x = anchorX; p.cape[0].y = anchorY;

    const segLen = 5.5;
    for (let i = 1; i < p.cape.length; i++) {
      const prev = p.cape[i - 1], cur = p.cape[i];
      if (Math.abs(cur.x - prev.x) > WORLD_W / 2) cur.x = prev.x;
      if (Math.abs(cur.y - prev.y) > WORLD_H / 2) cur.y = prev.y;
      cur.x += (-p.facing * 65 + Math.sin(this.worldTime * 11 + i) * 24) * dt;
      cur.y += 140 * dt;
      const dx = cur.x - prev.x, dy = cur.y - prev.y;
      const d = Math.hypot(dx, dy) || 0.001;
      if (d > segLen) { cur.x = prev.x + (dx / d) * segLen; cur.y = prev.y + (dy / d) * segLen; }
    }
  }

  // --- Arrows ---

  _updateArrows(dt) {
    const toRemove = new Set();

    for (const a of this.arrows) {
      a.age += dt;
      if (a.type === "bomb" && a.armed) {
        a.fuse -= dt;
        if (Math.random() < dt * 28) {
          this.fx.addParticle({
            x: a.x + a.w / 2, y: a.y + a.h / 2,
            vx: (Math.random() - 0.5) * 140, vy: -50 - Math.random() * 100,
            size: 3.5, color: a.fuse < 0.22 ? "#ffffff" : "#ff6b35", life: 0.2, maxLife: 0.2, grav: 240,
          });
        }
        if (a.fuse <= 0) { this._explode(a.x + a.w / 2, a.y + a.h / 2, 108, a.owner); toRemove.add(a); }
        continue;
      }

      if (a.stuck) {
        if (Math.random() < dt * 2.2) {
          this.fx.addParticle({
            x: a.x + a.w / 2 + (Math.random() - 0.5) * 10, y: a.y + a.h / 2 + (Math.random() - 0.5) * 10,
            vx: 0, vy: -18, size: 2.2, color: ARROW_TYPES[a.type]?.accent || "#fff", life: 0.35, maxLife: 0.35,
          });
        }
        continue;
      }

      a.trail.push({ x: a.x + a.w / 2, y: a.y + a.h / 2 });
      if (a.trail.length > (a.type === "laser" ? 14 : 9)) a.trail.shift();

      if (a.type === "seeker" && a.live) {
        let best = null, bestD = 420;
        for (const p of this.players.values()) {
          if (!p.alive || (p.id === a.owner && a.age < 0.35)) continue;
          const dx = wrapDelta(p.x + p.w / 2 - a.x, WORLD_W);
          const dy = wrapDelta(p.y + p.h / 2 - a.y, WORLD_H);
          const d = Math.hypot(dx, dy);
          if (d < bestD) { bestD = d; best = { dx, dy }; }
        }
        if (best) {
          const desired = Math.atan2(best.dy, best.dx), cur = Math.atan2(a.vy, a.vx);
          const diff = Math.atan2(Math.sin(desired - cur), Math.cos(desired - cur));
          const spd = Math.hypot(a.vx, a.vy), next = cur + clamp(diff, -5.8 * dt, 5.8 * dt);
          a.vx = Math.cos(next) * spd; a.vy = Math.sin(next) * spd;
        }
        if (Math.random() < dt * 32) {
          this.fx.addParticle({
            x: a.x + a.w / 2, y: a.y + a.h / 2,
            vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
            size: 3, color: "#f05dff", life: 0.3, maxLife: 0.3,
          });
        }
      }

      const lowG = this.isLowGravAt(a.x + a.w / 2, a.y + a.h / 2);
      if (a.type !== "laser") a.vy += ARROW_GRAVITY * (a.type === "ghost" ? 0.25 : lowG ? 0.38 : 1.0) * dt;

      const atx = mod(Math.floor((a.x + a.w / 2) / TILE), COLS);
      const aty = mod(Math.floor((a.y + a.h / 2) / TILE), ROWS);
      if (this.tileAt(atx, aty) === "^" && a.vy > -450) {
        a.vy = -820;
        this._burst(a.x + a.w / 2, a.y + a.h / 2, "#ffbe55", 6, 120, 0.25);
      }

      if (a.type === "ghost") {
        const wasInside = this.isSolidTile(atx, aty);
        a.x = mod(a.x + a.vx * dt, WORLD_W);
        a.y = mod(a.y + a.vy * dt, WORLD_H);
        a.angle = Math.atan2(a.vy, a.vx);
        if (wasInside && Math.random() < dt * 45) {
          this.fx.addParticle({ x: a.x + a.w / 2, y: a.y + a.h / 2, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, size: 3.5, color: "#b69eff", life: 0.28, maxLife: 0.28 });
        }
        if (a.age > 1.5) { this._burst(a.x + a.w / 2, a.y + a.h / 2, "#a58bff", 10, 120, 0.35); toRemove.add(a); }
        continue;
      }

      const subSteps = a.type === "laser" ? 3 : 1;
      const subDt = dt / subSteps;
      let stopped = false;

      for (let s = 0; s < subSteps; s++) {
        const oldX = a.x, oldY = a.y;
        const hitX = this._moveAxis(a, "x", a.vx * subDt);
        const hitY = this._moveAxis(a, "y", a.vy * subDt);

        if (hitX || hitY) {
          if (a.type === "laser") {
            if (a.bouncesLeft > 0) {
              a.bouncesLeft--;
              if (hitX) a.vx = -a.vx;
              if (hitY) a.vy = -a.vy;
              a.angle = Math.atan2(a.vy, a.vx);
              audio.arrowWall("laser");
              this._burst(a.x + a.w / 2, a.y + a.h / 2, "#38f3ff", 10, 220, 0.28);
              this.fx.shockwave(a.x + a.w / 2, a.y + a.h / 2, "#38f3ff", 28, 0.22);
            } else {
              this._burst(a.x + a.w / 2, a.y + a.h / 2, "#38f3ff", 12, 180, 0.3);
              toRemove.add(a); stopped = true; break;
            }
          } else if (a.type === "bomb") {
            a.stuck = true; a.live = false; a.armed = true; a.vx = 0; a.vy = 0;
            audio.arrowWall("normal");
            this._burst(a.x + a.w / 2, a.y + a.h / 2, "#ff6b35", 8, 120, 0.25);
            stopped = true; break;
          } else {
            a.stuck = true; a.live = false; a.vx = 0; a.vy = 0;
            if (a.type === "seeker") a.type = "normal";
            audio.arrowWall("normal");
            this._burst(a.x + a.w / 2, a.y + a.h / 2, "#d8e0f5", 5, 95, 0.22);
            stopped = true; break;
          }
        } else if (a.type === "laser" && Math.abs(a.x - oldX) < 100 && Math.abs(a.y - oldY) < 100) {
          this.laserBeams.push({ x1: oldX + a.w / 2, y1: oldY + a.h / 2, x2: a.x + a.w / 2, y2: a.y + a.h / 2, life: 0.24, maxLife: 0.24, color: "#38f3ff" });
        }
      }

      if (!stopped) {
        a.angle = Math.atan2(a.vy, a.vx);
        if (a.type === "laser" && a.age > 0.9) toRemove.add(a);
        else if (a.type === "bomb" && a.age > 1.35) { this._explode(a.x + a.w / 2, a.y + a.h / 2, 108, a.owner); toRemove.add(a); }
      }
    }

    if (toRemove.size > 0) this.arrows = this.arrows.filter((a) => !toRemove.has(a));
  }

  _explode(cx, cy, radius, ownerId) {
    audio.explosion();
    this.fx.shake(14);
    this.fx.flash("#ff7a29", 0.25);
    this.fx.shockwave(cx, cy, "#ff922b", radius * 1.15, 0.42);
    this.fx.shockwave(cx, cy, "#fff3b0", radius * 0.72, 0.3);
    this._burst(cx, cy, "#ff5533", 28, 360, 0.55);
    this._burst(cx, cy, "#ffdd55", 18, 250, 0.42);

    for (const a of this.arrows) {
      if (!a.stuck || a.type === "bomb") continue;
      const dx = wrapDelta(a.x - cx, WORLD_W), dy = wrapDelta(a.y - cy, WORLD_H);
      const d = Math.hypot(dx, dy);
      if (d < radius * 1.4 && d > 1) { a.stuck = false; a.vx = (dx / d) * 340; a.vy = (dy / d) * 340 - 140; }
    }

    for (const p of this.players.values()) {
      if (!p.alive || p.dashTimer > 0) continue;
      const dx = wrapDelta(p.x + p.w / 2 - cx, WORLD_W), dy = wrapDelta(p.y + p.h / 2 - cy, WORLD_H);
      if (Math.hypot(dx, dy) < radius) this._hitPlayer(p, ownerId, { reason: "bomb", label: "BOOM!", hx: cx, hy: cy });
    }
  }

  // --- Chests, Crown & Meteors ---

  _updateChests(dt) {
    this.chestTimer -= dt;
    const openCount = this.chests.filter((c) => !c.opened).length;
    if (this.chestTimer <= 0 && openCount < 2 && this.arena.chests.length > 0) {
      this.chestTimer = 7.5 + Math.random() * 4.5;
      const free = this.arena.chests.filter(([tx, ty]) => {
        const cx = tx * TILE + TILE / 2, cy = (ty + 1) * TILE - 14;
        return !this.chests.some((c) => !c.opened && Math.hypot(c.x - cx, c.y - cy) < 30);
      });
      if (free.length > 0) {
        const [tx, ty] = free[Math.floor(Math.random() * free.length)];
        const pool = ["bomb", "laser", "triple", "seeker", "ghost", "shield", "wings"];
        const reward = pool[Math.floor(Math.random() * pool.length)];
        const cx = tx * TILE + TILE / 2, cy = (ty + 1) * TILE - 14;
        this.chests.push({ x: cx, y: cy, w: 28, h: 24, reward, age: 0, opened: false, openAnim: 0 });
        audio.chestAppear();
        this.fx.shockwave(cx, cy, "#ffd43b", 52, 0.45);
        this._burst(cx, cy, "#ffe28a", 12, 160, 0.45);
      }
    }
    for (const c of this.chests) { c.age += dt; if (c.opened) c.openAnim += dt; }
    this.chests = this.chests.filter((c) => !c.opened || c.openAnim < 0.7);
  }

  _openChest(c, p) {
    if (c.opened) return;
    c.opened = true; p.stats.chestsOpened++;
    audio.chestOpen();
    this.fx.shockwave(c.x, c.y, "#ffd43b", 60, 0.4);
    this._burst(c.x, c.y, "#ffe28a", 18, 220, 0.5);

    if (c.reward === "shield") {
      p.shield = true; this.fx.callout(p.x + p.w / 2, p.y - 16, "AEGIS SHIELD!", "#ffd43b", 1.1);
    } else if (c.reward === "wings") {
      p.wings = true; p.airJumps = 1; this.fx.callout(p.x + p.w / 2, p.y - 16, "SKY WINGS!", "#6bf0ff", 1.1);
    } else {
      const info = ARROW_TYPES[c.reward];
      for (let i = 0; i < 2; i++) {
        if (p.quiver.length >= MAX_QUIVER) p.quiver.shift();
        p.quiver.push(c.reward);
      }
      this.fx.callout(p.x + p.w / 2, p.y - 16, `+2 ${info.name.toUpperCase()}!`, info.color, 1.1);
    }
    this._syncPlayerStatus(p, "pickup");
  }

  _updateCrown(dt) {
    const c = this.crown;
    if (c.dropCooldown > 0) c.dropCooldown -= dt;
    if (c.holder != null) {
      const p = this.players.get(c.holder);
      if (!p || !p.alive) { c.holder = null; return; }
      c.x = p.x + p.w / 2; c.y = p.y - 14;
      if (this.phase === "playing") {
        c.scoreAcc += dt;
        if (c.scoreAcc >= 0.85) {
          c.scoreAcc -= 0.85; p.score++;
          this.callbacks.onScoreChange?.(); this._syncPlayerStatus(p);
          this._burst(c.x, c.y, "#ffd43b", 6, 90, 0.35);
          if (p.score >= this.targetScore) this._finishMatch(p);
        }
      }
    } else {
      c.vy = Math.min(c.vy + 1100 * dt, 520);
      c.vx *= Math.pow(0.25, dt);
      const box = { x: c.x - 10, y: c.y - 10, w: 20, h: 20 };
      if (this._moveAxis(box, "x", c.vx * dt)) c.vx = -c.vx * 0.5;
      if (this._moveAxis(box, "y", c.vy * dt)) c.vy = c.vy > 180 ? -c.vy * 0.35 : 0;
      c.x = box.x + 10; c.y = box.y + 10;

      if (c.dropCooldown <= 0) {
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          const d = Math.hypot(wrapDelta(p.x + p.w / 2 - c.x, WORLD_W), wrapDelta(p.y + p.h / 2 - c.y, WORLD_H));
          if (d < 28) {
            c.holder = p.id; c.scoreAcc = 0; audio.crownGrab();
            this.fx.shockwave(c.x, c.y, "#ffd43b", 65, 0.45);
            this.fx.callout(p.x + p.w / 2, p.y - 24, "CROWN CLAIMED!", "#ffd43b", 1.15);
            this._syncPlayerStatus(p, "catch");
            break;
          }
        }
      }
    }
  }

  _dropCrown(x, y, vx, vy) {
    if (!this.crown) return;
    Object.assign(this.crown, { holder: null, x, y, vx, vy, dropCooldown: 0.45 });
  }

  _updateMeteors(dt) {
    this.meteorTimer -= dt;
    if (this.meteorTimer <= 0) {
      this.meteorTimer = Math.max(0.55, 1.25 - (this.roundTime - 32) * 0.03);
      const living = [...this.players.values()].filter((p) => p.alive);
      let mx = 80 + Math.random() * (WORLD_W - 160);
      if (living.length > 0 && Math.random() < 0.72) {
        const target = living[Math.floor(Math.random() * living.length)];
        mx = mod(target.x + target.w / 2 + (Math.random() - 0.5) * 140, WORLD_W);
      }
      this.meteors.push({ x: mx, y: -30, telegraph: 0.65, vy: 960, falling: false });
    }

    const done = new Set();
    for (const m of this.meteors) {
      if (m.telegraph > 0) { m.telegraph -= dt; if (m.telegraph <= 0) m.falling = true; }
      else {
        m.y += m.vy * dt;
        if (Math.random() < dt * 50) {
          this.fx.addParticle({ x: m.x + (Math.random() - 0.5) * 16, y: m.y, vx: (Math.random() - 0.5) * 70, vy: -120 - Math.random() * 100, size: 5, color: "#ff6b35", life: 0.3, maxLife: 0.3 });
        }
        const tx = mod(Math.floor(m.x / TILE), COLS), ty = Math.floor(m.y / TILE);
        if (ty >= 2 && (ty >= ROWS - 1 || this.isSolidTile(tx, ty))) {
          this._explode(m.x, Math.min(WORLD_H - 20, m.y), 92, null);
          done.add(m);
        }
      }
    }
    if (done.size > 0) this.meteors = this.meteors.filter((m) => !done.has(m));
  }

  // --- Collisions ---

  _overlap(a, b, pad = 0) {
    const dx = wrapDelta((a.x + a.w / 2) - (b.x + b.w / 2), WORLD_W);
    const dy = wrapDelta((a.y + a.h / 2) - (b.y + b.h / 2), WORLD_H);
    return Math.abs(dx) < (a.w + b.w) / 2 + pad && Math.abs(dy) < (a.h + b.h) / 2 + pad;
  }

  _resolveCollisions() {
    // 1. Arrow vs Arrow clash
    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i];
      if (!a.live || a.taken || a.type === "laser") continue;
      for (let j = i + 1; j < this.arrows.length; j++) {
        const b = this.arrows[j];
        if (!b.live || b.taken || b.type === "laser") continue;
        if (a.owner === b.owner && a.age < 0.2 && b.age < 0.2) continue;
        if (this._overlap(a, b, 5)) {
          a.vx = -a.vx * 0.35 + (Math.random() - 0.5) * 140; a.vy = -220 - Math.random() * 100;
          b.vx = -b.vx * 0.35 + (Math.random() - 0.5) * 140; b.vy = -220 - Math.random() * 100;
          a.live = false; b.live = false;
          audio.arrowWall("laser");
          this._burst(a.x, a.y, "#fff5b8", 14, 240, 0.35);
          this.fx.shockwave(a.x, a.y, "#ffffff", 34, 0.25);
          this.fx.callout(a.x, a.y - 16, "CLASH!", "#fff5b8", 0.95);
        }
      }
    }

    // 2. Arrows vs Chests
    for (const a of this.arrows) {
      if (!a.live || a.taken) continue;
      const owner = this.players.get(a.owner);
      if (!owner || !owner.alive) continue;
      for (const c of this.chests) {
        if (!c.opened && this._overlap(a, { x: c.x - c.w / 2, y: c.y - c.h / 2, w: c.w, h: c.h }, 4)) this._openChest(c, owner);
      }
    }

    // 3. Arrows vs Players
    for (const a of this.arrows) {
      if (a.taken) continue;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        if (!a.live) {
          if (a.type !== "bomb" && p.quiver.length < MAX_QUIVER && this._overlap(a, p, 8)) {
            a.taken = true; p.quiver.push(a.type === "normal" ? "normal" : a.type);
            audio.pickup();
            this._burst(a.x + a.w / 2, a.y + a.h / 2, p.palette.light, 5, 90, 0.22);
            this._syncPlayerStatus(p, "pickup");
          }
          continue;
        }
        if (a.owner === p.id && a.age < 0.2) continue;

        if (p.dashTimer > 0 && this._overlap(a, p, 14)) {
          a.taken = true; p.stats.catches++; p.dashCd = 0;
          const caughtType = a.type === "laser" || a.type === "ghost" ? a.type : (a.type === "bomb" ? "bomb" : "normal");
          if (p.quiver.length >= MAX_QUIVER) p.quiver.shift();
          p.quiver.push(caughtType);
          if (this.phase === "playing" && this.mode === "headhunters") { p.score++; this.callbacks.onScoreChange?.(); }

          this.fx.freeze(0.095); this.fx.shake(7); this.fx.flash("#ffe28a", 0.2);
          audio.catchArrow();
          this.fx.shockwave(p.x + p.w / 2, p.y + p.h / 2, "#ffd43b", 76, 0.42);
          this._burst(p.x + p.w / 2, p.y + p.h / 2, "#fff5b8", 20, 260, 0.42);
          this.fx.callout(p.x + p.w / 2, p.y - 20, "CATCH!", "#ffd43b", 1.35);
          this._syncPlayerStatus(p, "catch");
          break;
        }

        if (p.invuln <= 0 && p.dashTimer <= 0 && this._overlap(a, p, 1)) {
          if (a.type === "bomb") {
            a.taken = true; this._explode(p.x + p.w / 2, p.y + p.h / 2, 108, a.owner);
          } else {
            const dist = Math.hypot(wrapDelta(p.x - a.originX, WORLD_W), wrapDelta(p.y - a.originY, WORLD_H));
            let label = null;
            if (a.type === "laser" && a.bouncesLeft < 3) label = "RICOCHET!";
            else if (a.type === "ghost") label = "PHANTOM SNIPE!";
            else if (dist > 520) label = "SNIPED!";
            const shooter = this.players.get(a.owner);
            if (shooter && shooter.id !== p.id) {
              shooter.stats.hits++;
              if (dist > shooter.stats.longestKill) shooter.stats.longestKill = Math.round(dist);
            }
            this._hitPlayer(p, a.owner, { reason: "arrow", label, hx: p.x + p.w / 2, hy: p.y + p.h / 2, knockX: a.vx * 0.25 });
            if (a.type !== "laser") { a.live = false; a.vx *= 0.18; a.vy = -120; }
          }
          break;
        }
      }
    }
    this.arrows = this.arrows.filter((a) => !a.taken);

    // 4. Players vs Chests
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      for (const c of this.chests) {
        if (!c.opened && this._overlap(p, { x: c.x - c.w / 2, y: c.y - c.h / 2, w: c.w, h: c.h }, 4)) this._openChest(c, p);
      }
    }

    // 5. Head Stomp
    const list = [...this.players.values()];
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (!a.alive) continue;
      for (let j = 0; j < list.length; j++) {
        if (i === j) continue;
        const b = list[j];
        if (!b.alive || b.invuln > 0 || b.dashTimer > 0 || !this._overlap(a, b, 2)) continue;
        const dy = wrapDelta((a.y + a.h / 2) - (b.y + b.h / 2), WORLD_H);
        if (a.vy > 60 && dy < -PH * 0.35) {
          a.vy = -STOMP_BOUNCE; a.airJumps = a.wings ? 1 : 0; a.squashX = 1.3; a.squashY = 0.72; a.stats.stomps++;
          audio.stomp();
          this._hitPlayer(b, a.id, { reason: "stomp", label: "STOMP!", hx: b.x + b.w / 2, hy: b.y });
        }
      }
    }
  }

  _hitPlayer(victim, killerId, { reason = "arrow", label = null, hx = null, hy = null, knockX = 0 } = {}) {
    if (!victim.alive) return;

    if (victim.shield) {
      victim.shield = false; victim.invuln = 0.65;
      victim.vx = knockX || (victim.facing * -220); victim.vy = -260;
      this.fx.freeze(0.055); this.fx.shake(7); audio.shieldBreak();
      this.fx.shockwave(victim.x + victim.w / 2, victim.y + victim.h / 2, "#ffd43b", 64, 0.38);
      this._burst(victim.x + victim.w / 2, victim.y + victim.h / 2, "#ffe896", 20, 260, 0.45);
      this.fx.callout(victim.x + victim.w / 2, victim.y - 18, "SHIELD SAVED!", "#ffd43b", 1.05);
      this._syncPlayerStatus(victim, "hurt");
      return;
    }

    victim.alive = false; victim.drawing = false; victim.streak = 0; victim.stats.deaths++;
    victim.respawnTimer = this.phase === "lobby" ? 1.1 : 1.6;

    if (this.crown && this.crown.holder === victim.id) {
      this._dropCrown(victim.x + victim.w / 2, victim.y + victim.h / 2, (Math.random() - 0.5) * 260, -360);
    }

    if (victim.quiver.length > 0 && this.arrows.length < 28) {
      this.arrows.push({
        x: victim.x + victim.w / 2, y: victim.y + victim.h / 2, w: ARROW_SIZE, h: ARROW_SIZE,
        vx: (Math.random() - 0.5) * 240, vy: -260, angle: -Math.PI / 2, type: "normal",
        owner: victim.id, ownerPalette: victim.palette, originX: victim.x, originY: victim.y,
        age: 1, live: false, stuck: false, taken: false, bouncesLeft: 0, fuse: 0, armed: false, trail: [],
      });
    }

    const killer = killerId != null ? this.players.get(killerId) : null;
    if (killer) {
      if (killer.id === victim.id) {
        killer.stats.selfKills++;
        if (this.phase === "playing" && this.mode === "headhunters") { killer.score = Math.max(0, killer.score - 1); this.callbacks.onScoreChange?.(); }
        label = label || "OOPS!";
      } else {
        killer.stats.kills++; killer.streak++;
        if (reason === "bomb") killer.stats.bombKills++;
        if (this.phase === "playing" && this.mode === "headhunters") { killer.score += reason === "stomp" ? 2 : 1; this.callbacks.onScoreChange?.(); }
        if (killer.streak >= 3 && !label) label = `${killer.streak}× STREAK!`;
        this._syncPlayerStatus(killer, "kill");
      }
    }

    const living = [...this.players.values()].filter((p) => p.alive);
    const isFinalKill = this.phase === "playing" && this.mode === "last_archer" && this.players.size > 1 && living.length <= 1;

    this.fx.freeze(isFinalKill ? 0.13 : 0.065);
    this.fx.shake(isFinalKill ? 16 : 10);
    this.fx.flash(victim.palette.light, isFinalKill ? 0.34 : 0.18);
    audio.kill(isFinalKill);

    const cx = hx ?? (victim.x + victim.w / 2);
    const cy = hy ?? (victim.y + victim.h / 2);
    if (isFinalKill) { this.timeScale = 0.22; this.slowMoTimer = 0.95; this.camFocusX = cx; this.camFocusY = cy; }

    this.fx.shockwave(cx, cy, victim.palette.primary, isFinalKill ? 130 : 75, isFinalKill ? 0.65 : 0.4);
    this.fx.shockwave(cx, cy, "#ffffff", isFinalKill ? 80 : 42, 0.32);
    this._burst(cx, cy, victim.palette.primary, isFinalKill ? 34 : 22, isFinalKill ? 380 : 280, 0.65);
    this._burst(cx, cy, victim.palette.light, 14, 210, 0.5);
    this._burst(cx, cy, "#ffffff", 10, 170, 0.38);

    const calloutText = isFinalKill ? (label || "FINAL KILL!") : (label || (reason === "bomb" ? "BOOM!" : "KO!"));
    this.fx.callout(cx, cy - 22, calloutText, isFinalKill ? "#ffd43b" : victim.palette.light, isFinalKill ? 1.55 : 1.1);
    this._syncPlayerStatus(victim, "death");
  }

  // --- Mode Victory Conditions ---

  _updateModeRules(dt) {
    this.roundTime += dt;
    if (this.mode === "last_archer") {
      const living = [...this.players.values()].filter((p) => p.alive);
      if (!this.suddenDeath && this.roundTime >= 32 && living.length >= 2) {
        this.suddenDeath = true;
        audio.suddenDeath(); audio.setIntensity("sudden");
        this.fx.shake(12); this.fx.flash("#ff3b30", 0.3);
        this.fx.callout(WORLD_W / 2, WORLD_H * 0.32, "SUDDEN DEATH!", "#ff4d5a", 2.0);
      }
      if (this.players.size > 0 && living.length <= (this.players.size > 1 ? 1 : 0)) {
        const winner = living[0] || null;
        this.roundWinner = winner;
        if (winner) {
          winner.score++; this.roundBanner = `${winner.name} TAKES THE ROUND!`;
          audio.roundWin(); this.callbacks.onScoreChange?.();
          if (winner.score >= this.targetScore) this.matchWinner = winner;
        } else {
          this.roundBanner = "DOUBLE KO · DRAW!";
        }
        this.phase = "round_end"; this.phaseTimer = this.matchWinner ? 2.6 : 2.3;
        this.callbacks.onPhaseChange?.("round_end");
      }
    } else if (this.mode === "headhunters") {
      this.matchTime -= dt;
      if (this.matchTime <= 10 && !this.suddenDeath) {
        this.suddenDeath = true; audio.setIntensity("sudden");
        this.fx.callout(WORLD_W / 2, WORLD_H * 0.3, "FINAL 10 SECONDS!", "#ffbe2e", 1.6);
      }
      if (this.matchTime <= 0) {
        this.matchTime = 0;
        const sorted = [...this.players.values()].sort((a, b) => b.score - a.score || b.stats.kills - a.stats.kills);
        this._finishMatch(sorted[0] || null);
      }
    }
  }

  _finishMatch(winner) {
    this.matchWinner = winner; this.roundWinner = winner;
    this.roundBanner = winner ? `${winner.name} WINS!` : "MATCH COMPLETE!";
    this.timeScale = 0.25; this.slowMoTimer = 0.9;
    this.phase = "round_end"; this.phaseTimer = 2.0;
    this.callbacks.onPhaseChange?.("round_end");
  }

  _enterMatchEnd() {
    this.phase = "match_end"; this.timeScale = 1; this.slowMoTimer = 0; this.camZoom = 1;
    this.awards = this._computeAwards();
    audio.matchWin(); audio.setIntensity("lobby");
    this._broadcastLobbyMeta();
    this.callbacks.onPhaseChange?.("match_end");
  }

  _computeAwards() {
    const list = [...this.players.values()];
    if (list.length === 0) return [];
    const awards = [];
    const pickTop = (title, icon, fn, fmt, minVal = 1) => {
      let best = null, bestVal = -Infinity;
      for (const p of list) { const v = fn(p); if (v >= minVal && v > bestVal) { bestVal = v; best = p; } }
      if (best) awards.push({ title, icon, player: best, detail: fmt(bestVal, best) });
    };
    pickTop("Matrix Reflexes", "⚡", (p) => p.stats.catches, (v) => `${v} mid-air ${v === 1 ? "catch" : "catches"}`);
    pickTop("Sky Terror", "🥾", (p) => p.stats.stomps, (v) => `${v} head ${v === 1 ? "stomp" : "stomps"}`);
    pickTop("Eagle Eye", "🎯", (p) => p.stats.longestKill, (v) => `${Math.round(v / TILE)} tile snipe`, 220);
    pickTop("Demolitionist", "💥", (p) => p.stats.bombKills, (v) => `${v} explosive ${v === 1 ? "kill" : "kills"}`);
    pickTop("Treasure Hunter", "💎", (p) => p.stats.chestsOpened, (v) => `${v} ${v === 1 ? "chest" : "chests"} cracked`);
    pickTop("Trigger Happy", "🏹", (p) => p.stats.shotsFired, (v) => `${v} arrows loosed`, 5);
    pickTop("Oops!", "💀", (p) => p.stats.selfKills, (v) => `${v} self-eliminations`);
    return awards.slice(0, 4);
  }

  _initAmbient() {
    this.ambientParticles = Array.from({ length: 48 }, () => ({
      x: Math.random() * WORLD_W, y: Math.random() * WORLD_H,
      size: 1.5 + Math.random() * 2.8, speed: 12 + Math.random() * 32,
      phase: Math.random() * Math.PI * 2, alpha: 0.25 + Math.random() * 0.55,
    }));
  }

  _updateAmbient(dt) {
    const kind = this.arena.theme.ambientType;
    for (const a of this.ambientParticles) {
      if (kind === "snow") {
        a.y = mod(a.y + a.speed * dt, WORLD_H);
        a.x = mod(a.x + Math.sin(this.worldTime * 1.4 + a.phase) * 18 * dt, WORLD_W);
      } else if (kind === "embers" || kind === "sparks" || kind === "spores") {
        a.y = mod(a.y - a.speed * (kind === "sparks" ? 1.5 : 0.8) * dt, WORLD_H);
        a.x = mod(a.x + Math.sin(this.worldTime * 1.8 + a.phase) * 22 * dt, WORLD_W);
      } else {
        a.x = mod(a.x + 5 * dt, WORLD_W);
      }
    }
  }
}
