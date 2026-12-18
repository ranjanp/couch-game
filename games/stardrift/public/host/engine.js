// Core 120Hz Zero-G Orbital Combat & Co-Op Boss Raid Engine for Stardrift

import { clamp, mod, wrapDelta, normAngle } from "/shared/math.js";
import { nextFreeSlot, nextFreeIndex, findVipId, sanitizeName } from "/shared/roster.js";
import { FxManager } from "/shared/fx.js";
import {
  WORLD_W, WORLD_H, SQUAD_PALETTES, SHIP_MODELS,
  DEFAULT_NAMES, BOT_NAMES, WEAPONS, GAME_MODES,
} from "../shared/constants.js";
import { SECTORS, BOSS_SECTOR } from "./sectors.js";
import { updateBotInput } from "./ai.js";
import { audio } from "./audio.js";

export const STEP = 1 / 120;

const SHIP_RADIUS = 16;
const PILOT_RADIUS = 10;
const SHIP_ACCEL = 680;
const SHIP_MAX_SPEED = 365;
const PILOT_ACCEL = 360;
const PILOT_MAX_SPEED = 170;
const TURN_SPEED = 9.5;
const DASH_SPEED = 820;
const DASH_DUR = 0.16;
const DASH_CD = 0.95;
const FIRE_CD = 0.22;
const EJECT_SURVIVE_TIME = 4.5;

export class SpaceEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.players = new Map();
    this.nextBotId = -1;

    this.mode = "dogfight"; // "dogfight" | "heist" | "boss"
    this.sectorMode = "rotate"; // "rotate" | 0..3
    this.sectorIndex = 0;
    this.sector = SECTORS[0];
    this.targetScore = 5;

    this.phase = "lobby"; // "lobby" | "countdown" | "playing" | "round_end" | "match_end"
    this.phaseTimer = 0;
    this.countdownVal = 3;
    this.roundNumber = 0;
    this.roundTime = 0;
    this.matchTime = 60;

    // World entities
    this.bullets = [];
    this.asteroids = [];
    this.pickups = []; // { x, y, vx, vy, kind: "core"|"weapon", weapon?, life }
    this.mines = [];   // Gravity mines { x, y, owner, age, life, radius }
    this.beams = [];   // Hyper beam flashes { x1, y1, x2, y2, color, life, maxLife }
    this.afterimages = [];
    this.stars = [];

    // Solar Forge beam state
    this.solarPhase = 0;
    this.solarAngle = 0;
    this.solarState = "idle"; // "idle" | "telegraph" | "firing"

    // Co-Op Dreadnought Boss state
    this.boss = null;
    this.drones = [];
    this.bossDefeated = false;

    this.fx = new FxManager(WORLD_W, WORLD_H, { wrapX: true });
    this.worldTime = 0;
    this.roundWinner = null;
    this.roundBanner = "";
    this.matchWinner = null;
    this.awards = [];

    this._initStars();
    this._spawnSectorAsteroids();
  }

  // --- Mode & Sector Setup ---

  setMode(modeId) {
    const m = GAME_MODES.find((g) => g.id === modeId);
    if (!m) return;
    this.mode = m.id;
    this.sector = this.mode === "boss" ? BOSS_SECTOR : SECTORS[this.sectorIndex];
    if (this.phase === "lobby") this._resetForLobby();
  }

  setSector(val) {
    if (val === "rotate") {
      this.sectorMode = "rotate";
    } else {
      const idx = clamp(Number(val) || 0, 0, SECTORS.length - 1);
      this.sectorMode = idx;
      this.sectorIndex = idx;
      if (this.mode !== "boss") {
        this.sector = SECTORS[idx];
        if (this.phase === "lobby") this._resetForLobby();
      }
    }
  }

  // --- Players & Wingmen ---

  addPlayer(id, { isBot = false, isKeyboard = false } = {}) {
    if (this.players.size >= 8) return null;
    const slot = nextFreeSlot(this.players);
    const colorIdx = nextFreeIndex(this.players, "colorIdx", SQUAD_PALETTES.length, slot % SQUAD_PALETTES.length);
    const shipIdx = slot % SHIP_MODELS.length;
    const botCount = [...this.players.values()].filter((p) => p.isBot).length;
    const name = isBot
      ? BOT_NAMES[botCount % BOT_NAMES.length]
      : isKeyboard ? "HOST·P1" : DEFAULT_NAMES[slot % DEFAULT_NAMES.length];

    const p = {
      id, slot, isBot, isKeyboard, connected: true, ready: isBot || isKeyboard,
      name, colorIdx, palette: SQUAD_PALETTES[colorIdx], shipIdx,
      score: 0,
      state: "ship", // "ship" | "pilot" | "dead"
      x: 640, y: 360, vx: 0, vy: 0, angle: 0,
      thrusting: false,
      fireCd: 0,
      dashTimer: 0, dashCd: 0, dashVx: 0, dashVy: 0, ghostTimer: 0,
      weapon: null, ammo: 0, shield: false,
      ejectTimer: 0, respawnTimer: 0, invuln: 0, portalCd: 0,
      in: { x: 0, y: 0, fire: false, dash: false },
      wantFire: false, wantDash: false,
      stats: this._freshStats(),
      syncAcc: 0,
    };

    this.players.set(id, p);
    const spot = this.sector.spawns[slot % this.sector.spawns.length];
    this._spawnShip(p, spot, this.phase === "playing" && this.mode === "dogfight");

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
    if (!this.players.has(id)) return;
    this.players.delete(id);
    this._updateVipFlags();
    this.callbacks.onRosterChange?.();
    this.callbacks.onHudChange?.();
  }

  setPlayerConnected(id, connected) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    if (!connected) p.in = { x: 0, y: 0, fire: false, dash: false };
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
      colorIdx: p.colorIdx, shipIdx: p.shipIdx, ready: p.ready, vip: p.id === vipId,
      phase: this.phase, mode: this.mode, sectorMode: this.sectorMode,
    });
  }

  _syncPlayerStatus(p, haptic = null) {
    if (p.isBot || p.isKeyboard) return;
    this.callbacks.onSendPlayer?.(p.id, {
      to: p.id, t: "st",
      state: p.state,
      ejectPct: p.state === "pilot" ? clamp(1 - p.ejectTimer / EJECT_SURVIVE_TIME, 0, 1) : 0,
      weapon: p.weapon,
      ammo: p.ammo,
      shield: p.shield,
      dashReady: p.dashCd <= 0.02,
      score: p.score,
      phase: this.phase,
      mode: this.mode,
      haptic,
    });
  }

  _broadcastMeta() {
    this.callbacks.onBroadcast?.({ to: "all", t: "meta", phase: this.phase, mode: this.mode, sectorMode: this.sectorMode });
  }

  handlePlayerMessage(id, d) {
    const p = this.players.get(id);
    if (!p || !d) return;

    if (d.t === "in") {
      const nextFire = Boolean(d.fire), nextDash = Boolean(d.dash);
      if (nextFire && !p.in.fire) p.wantFire = true;
      if (nextDash && !p.in.dash) p.wantDash = true;
      p.in = {
        x: clamp(Number(d.x) || 0, -1, 1),
        y: clamp(Number(d.y) || 0, -1, 1),
        fire: nextFire,
        dash: nextDash,
      };
      return;
    }

    if (d.t === "custom") {
      const clean = sanitizeName(d.name);
      if (clean) p.name = clean;
      if (typeof d.colorIdx === "number") {
        p.colorIdx = mod(Math.floor(d.colorIdx), SQUAD_PALETTES.length);
        p.palette = SQUAD_PALETTES[p.colorIdx];
      }
      if (typeof d.shipIdx === "number") p.shipIdx = mod(Math.floor(d.shipIdx), SHIP_MODELS.length);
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
        this.setMode(d.value); this.callbacks.onRosterChange?.(); this._broadcastMeta();
      } else if (d.cmd === "sector") {
        this.setSector(d.value); this.callbacks.onRosterChange?.(); this._broadcastMeta();
      } else if (d.cmd === "addBot") this.addBot();
      else if (d.cmd === "removeBot") this.removeBot();
      else if (d.cmd === "start" && (this.phase === "lobby" || this.phase === "match_end")) this.startMatch();
      else if (d.cmd === "lobby") this.returnToLobby();
    }
  }

  _freshStats() {
    return { shipKills: 0, pilotKOs: 0, deflects: 0, rescues: 0, warpsSurvived: 0, coresCollected: 0, bossDamage: 0 };
  }

  _burst(x, y, color, count, speed, life) {
    this.fx.burst(x, y, color, count, speed, life, { drag: 0.35 });
  }

  _spawnShip(p, [sx, sy], deadStart = false) {
    const angleToCenter = Math.atan2(WORLD_H / 2 - sy, WORLD_W / 2 - sx);
    Object.assign(p, {
      x: sx, y: sy, vx: 0, vy: 0, angle: angleToCenter, thrusting: false,
      state: deadStart ? "dead" : "ship",
      fireCd: 0, dashTimer: 0, dashCd: 0, dashVx: 0, dashVy: 0, ghostTimer: 0,
      weapon: null, ammo: 0, shield: false,
      ejectTimer: 0, respawnTimer: 0, invuln: 1.35, portalCd: 0,
      wantFire: false, wantDash: false,
    });
    if (!deadStart) {
      this._burst(sx, sy, p.palette.light, 14, 190, 0.45);
      this.fx.shockwave(sx, sy, p.palette.primary, 48, 0.35);
    }
    this._syncPlayerStatus(p);
  }

  // --- Match & Round Flow ---

  startMatch() {
    while (this.players.size < (this.mode === "boss" ? 3 : 3)) {
      if (!this.addBot()) break;
    }
    for (const p of this.players.values()) {
      p.score = 0; p.stats = this._freshStats(); p.ready = true;
    }
    this.roundNumber = 0;
    this.matchWinner = null;
    this.bossDefeated = false;
    this.awards = [];
    this._startRound();
  }

  returnToLobby() {
    this.phase = "lobby";
    this.matchWinner = null;
    this.roundWinner = null;
    this.boss = null;
    this.drones = [];
    this.sector = this.mode === "boss" ? BOSS_SECTOR : SECTORS[this.sectorIndex];
    audio.setMusicState("lobby");
    this._resetForLobby();
    this._broadcastMeta();
    this.callbacks.onPhaseChange?.("lobby");
    this.callbacks.onHudChange?.();
  }

  _resetForLobby() {
    this.bullets = []; this.pickups = []; this.mines = []; this.beams = []; this.afterimages = [];
    this.boss = null; this.drones = [];
    this._spawnSectorAsteroids();
    let i = 0;
    for (const p of this.players.values()) this._spawnShip(p, this.sector.spawns[i++ % this.sector.spawns.length]);
  }

  _startRound() {
    this.roundNumber++;
    if (this.mode === "boss") {
      this.sector = BOSS_SECTOR;
    } else if (this.sectorMode === "rotate") {
      if (this.roundNumber > 1) this.sectorIndex = (this.sectorIndex + 1) % SECTORS.length;
      this.sector = SECTORS[this.sectorIndex];
    } else {
      this.sector = SECTORS[this.sectorIndex];
    }

    this.bullets = []; this.pickups = []; this.mines = []; this.beams = []; this.afterimages = [];
    this.drones = [];
    this.fx.clearAll();
    this.roundWinner = null; this.roundBanner = "";
    this.roundTime = 0;
    this.matchTime = GAME_MODES.find((g) => g.id === "heist").duration;
    this.solarPhase = 0; this.solarAngle = Math.random() * Math.PI * 2; this.solarState = "idle";

    this._spawnSectorAsteroids();

    // Initialize Co-Op Dreadnought Boss!
    if (this.mode === "boss") {
      const maxHp = 260 + this.players.size * 115;
      this.boss = {
        x: WORLD_W / 2, y: WORLD_H / 2,
        vx: 0, vy: 0, angle: 0,
        radius: 66,
        hp: maxHp, maxHp,
        phase: 1,
        attackTimer: 1.6,
        spiralAngle: 0,
        laserTelegraph: 0,
        laserFiring: 0,
        laserAngle: 0,
        droneTimer: 4.5,
        hitFlash: 0,
      };
    } else {
      this.boss = null;
    }

    const spots = [...this.sector.spawns].sort(() => Math.random() - 0.5);
    let i = 0;
    for (const p of this.players.values()) this._spawnShip(p, spots[i++ % spots.length]);

    this.phase = "countdown";
    this.phaseTimer = 2.1;
    this.countdownVal = 3;
    audio.countdown(3);
    audio.setMusicState(this.mode === "boss" ? "boss" : "action");
    this._broadcastMeta();
    this.callbacks.onPhaseChange?.("countdown");
    this.callbacks.onHudChange?.();
  }

  _spawnSectorAsteroids() {
    this.asteroids = [];
    const count = this.sector.asteroidCount || 5;
    for (let i = 0; i < count; i++) {
      this._spawnAsteroid(30 + Math.random() * 14);
    }
  }

  _spawnAsteroid(r, x = null, y = null, vx = null, vy = null) {
    if (x === null) {
      // Spawn away from central hazard/boss
      const ang = Math.random() * Math.PI * 2;
      const dist = 210 + Math.random() * 250;
      x = mod(WORLD_W / 2 + Math.cos(ang) * dist, WORLD_W);
      y = mod(WORLD_H / 2 + Math.sin(ang) * dist, WORLD_H);
    }
    const spd = 25 + Math.random() * 48;
    const dir = Math.random() * Math.PI * 2;
    const verts = Array.from({ length: 8 }, (_, k) => {
      const a = (k / 8) * Math.PI * 2;
      const rad = r * (0.76 + Math.random() * 0.34);
      return [Math.cos(a) * rad, Math.sin(a) * rad];
    });
    this.asteroids.push({
      x, y,
      vx: vx ?? Math.cos(dir) * spd,
      vy: vy ?? Math.sin(dir) * spd,
      r, hp: r > 28 ? 3 : 1,
      rot: Math.random() * 6.28,
      vrot: (Math.random() - 0.5) * 1.4,
      crystal: Math.random() < (this.mode === "heist" ? 0.65 : 0.38),
      verts,
    });
  }

  // --- Main 120Hz Step ---

  step(realDt) {
    this.worldTime += realDt;
    this.fx.updateReactions(realDt, this.worldTime);
    if (this.fx.tickHitStop(realDt)) return;

    const dt = realDt;
    this.fx.updateCamera(dt);
    this.fx.update(dt);

    for (const g of this.afterimages) g.alpha -= dt * 3.8;
    this.afterimages = this.afterimages.filter((g) => g.alpha > 0);
    for (const bm of this.beams) bm.life -= dt;
    this.beams = this.beams.filter((bm) => bm.life > 0);

    if (this.phase === "countdown") {
      this.phaseTimer -= dt;
      const next = Math.ceil(this.phaseTimer / 0.65);
      if (next < this.countdownVal && next >= 1) { this.countdownVal = next; audio.countdown(next); }
      this._updateAsteroids(dt);
      if (this.phaseTimer <= 0) {
        this.phase = "playing";
        audio.countdown(0);
        this.fx.callout(WORLD_W / 2, WORLD_H / 2 - 40, this.mode === "boss" ? "ENGAGE TITAN!" : "LAUNCH!", "#38f3ff", 1.75);
        this._broadcastMeta();
        this.callbacks.onPhaseChange?.("playing");
      }
      return;
    }

    if (this.phase === "match_end") {
      this.fx.confetti(SQUAD_PALETTES.map((p) => p.primary), 20, dt);
      return;
    }

    const activePlay = this.phase === "playing" || this.phase === "lobby";
    if (this.phase === "playing") this.roundTime += dt;

    if (activePlay) {
      for (const p of this.players.values()) {
        if (p.isBot && p.state !== "dead") {
          const botIn = updateBotInput(p, this, dt);
          if (botIn.fire && !p.in.fire) p.wantFire = true;
          if (botIn.dash && !p.in.dash) p.wantDash = true;
          p.in = botIn;
        }
      }
    }

    for (const p of this.players.values()) {
      if (p.state !== "dead") {
        this._updatePilotOrShip(p, dt);
      } else if (this.phase === "lobby" || (this.phase === "playing" && this.mode === "heist")) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          this._spawnShip(p, this.sector.spawns[Math.floor(Math.random() * this.sector.spawns.length)]);
        }
      }
    }

    this._updateSolarCore(dt);
    this._updateAsteroids(dt);
    this._updateMines(dt);
    this._updateBullets(dt);
    this._updatePickups(dt);
    if (this.boss && this.phase === "playing") this._updateBoss(dt);
    this._resolveCollisions();

    // Sync ejected timer bar to phones smoothly
    for (const p of this.players.values()) {
      if (!p.isBot && !p.isKeyboard) {
        p.syncAcc += dt;
        if (p.syncAcc >= 0.12) { p.syncAcc = 0; this._syncPlayerStatus(p); }
      }
    }

    if (this.phase === "playing") {
      this._updateModeRules(dt);
    } else if (this.phase === "round_end") {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.matchWinner || this.mode === "boss") this._enterMatchEnd();
        else this._startRound();
      }
    }
  }

  // --- Ship & Ejected Pilot Physics ---

  _updatePilotOrShip(p, dt) {
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);
    if (p.portalCd > 0) p.portalCd = Math.max(0, p.portalCd - dt);
    const prevDashCd = p.dashCd;
    if (p.dashCd > 0) {
      p.dashCd = Math.max(0, p.dashCd - dt);
      if (prevDashCd > 0 && p.dashCd === 0) this._syncPlayerStatus(p);
    }

    const stickMag = Math.hypot(p.in.x, p.in.y);
    const isPilot = p.state === "pilot";

    // Ejected pilot countdown to ship warp-in!
    if (isPilot) {
      p.ejectTimer -= dt;
      if (p.ejectTimer <= 0) {
        this._warpShipBack(p, false);
        return;
      }
    }

    // Phase Dash (ships only)
    const wantDash = p.wantDash || p.in.dash;
    p.wantDash = false;
    if (!isPilot && wantDash && p.dashCd <= 0 && p.dashTimer <= 0) {
      p.dashTimer = DASH_DUR;
      p.dashCd = DASH_CD;
      const ang = stickMag > 0.2 ? Math.atan2(p.in.y, p.in.x) : p.angle;
      p.angle = ang;
      p.dashVx = Math.cos(ang) * DASH_SPEED;
      p.dashVy = Math.sin(ang) * DASH_SPEED;
      audio.dash();
      this.fx.shake(3);
      this._burst(p.x, p.y, p.palette.light, 10, 170, 0.28);
      this._syncPlayerStatus(p, "dash");
    }

    // Firing Plasma or Special Weapon (ships only)
    const wantFire = p.wantFire || p.in.fire;
    p.wantFire = false;
    if (!isPilot && wantFire && p.fireCd <= 0 && p.dashTimer <= 0) {
      this._fireWeapon(p);
    }

    // Thrust & Zero-G Momentum
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashVx;
      p.vy = p.dashVy;
      p.thrusting = true;
      p.ghostTimer -= dt;
      if (p.ghostTimer <= 0) {
        p.ghostTimer = 0.025;
        this.afterimages.push({ x: p.x, y: p.y, angle: p.angle, shipIdx: p.shipIdx, palette: p.palette, alpha: 0.65 });
      }
      if (p.dashTimer <= 0) { p.vx *= 0.48; p.vy *= 0.48; }
    } else {
      const accel = isPilot ? PILOT_ACCEL : SHIP_ACCEL;
      const maxSpd = isPilot ? PILOT_MAX_SPEED : SHIP_MAX_SPEED;

      if (stickMag > 0.16) {
        const desired = Math.atan2(p.in.y, p.in.x);
        const diff = normAngle(desired - p.angle);
        p.angle = normAngle(p.angle + clamp(diff, -TURN_SPEED * dt, TURN_SPEED * dt));
        p.vx += (p.in.x / stickMag) * Math.min(1, stickMag) * accel * dt;
        p.vy += (p.in.y / stickMag) * Math.min(1, stickMag) * accel * dt;
        p.thrusting = true;
      } else {
        p.thrusting = false;
      }

      // Gravity well pull (Singularity Core)!
      this._applyGravityWell(p, dt);

      // Gentle space stabilizer drag so zero-G feels silky and controllable
      const drag = Math.exp((isPilot ? -2.2 : -1.45) * dt);
      p.vx *= drag; p.vy *= drag;
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > maxSpd) { p.vx = (p.vx / spd) * maxSpd; p.vy = (p.vy / spd) * maxSpd; }
    }

    // Engine exhaust particles
    if (p.thrusting && Math.random() < dt * (isPilot ? 16 : 36)) {
      const bx = p.x - Math.cos(p.angle) * (isPilot ? 9 : 16);
      const by = p.y - Math.sin(p.angle) * (isPilot ? 9 : 16);
      this.fx.addParticle({
        x: bx + (Math.random() - 0.5) * 4, y: by + (Math.random() - 0.5) * 4,
        vx: -Math.cos(p.angle) * 110 + (Math.random() - 0.5) * 40,
        vy: -Math.sin(p.angle) * 110 + (Math.random() - 0.5) * 40,
        size: isPilot ? 2.5 : 3.8,
        color: p.dashTimer > 0 ? "#ffffff" : p.palette.primary,
        life: 0.22, maxLife: 0.22, drag: 0.35,
      });
    }

    // Integrate & wrap around screen edges (soft bounce in Co-Op Boss Raid)
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (this.mode === "boss") {
      if (p.x < 24) { p.x = 24; p.vx = Math.abs(p.vx) * 0.5; }
      if (p.x > WORLD_W - 24) { p.x = WORLD_W - 24; p.vx = -Math.abs(p.vx) * 0.5; }
      if (p.y < 52) { p.y = 52; p.vy = Math.abs(p.vy) * 0.5; }
      if (p.y > WORLD_H - 52) { p.y = WORLD_H - 52; p.vy = -Math.abs(p.vy) * 0.5; }
    } else {
      p.x = mod(p.x, WORLD_W);
      p.y = mod(p.y, WORLD_H);
    }

    // Wormhole teleport check!
    this._checkWormholes(p);

    // Event horizon / Solar core lethal contact check
    const well = this.sector.gravityWell;
    if (well && p.invuln <= 0 && Math.hypot(p.x - well.x, p.y - well.y) < well.eventHorizon) {
      this._damagePlayer(p, null, "CONSUMED!");
    }
    const sun = this.sector.solarCore;
    if (sun && p.invuln <= 0 && Math.hypot(p.x - sun.x, p.y - sun.y) < sun.r + 6) {
      this._damagePlayer(p, null, "SOLAR BURN!");
    }
  }

  _applyGravityWell(e, dt, mult = 1) {
    const well = this.sector.gravityWell;
    if (!well) return;
    const dx = well.x - e.x, dy = well.y - e.y;
    const d2 = dx * dx + dy * dy;
    const d = Math.sqrt(d2);
    if (d > well.influenceR || d < 12) return;
    const force = (well.strength * mult) / Math.max(d2, 2200);
    e.vx += (dx / d) * force * dt;
    e.vy += (dy / d) * force * dt;
  }

  _checkWormholes(e) {
    if (e.portalCd > 0 || !this.sector.wormholes.length) return;
    for (const wh of this.sector.wormholes) {
      if (Math.hypot(e.x - wh.x, e.y - wh.y) < wh.r) {
        const dest = this.sector.wormholes.find((w) => w.id === wh.pair);
        if (!dest) continue;
        const spd = Math.hypot(e.vx, e.vy);
        const dir = spd > 10 ? Math.atan2(e.vy, e.vx) : (e.angle || 0);
        e.x = dest.x + Math.cos(dir) * (dest.r + 12);
        e.y = dest.y + Math.sin(dir) * (dest.r + 12);
        e.portalCd = 0.45;
        audio.wormhole();
        this.fx.shockwave(wh.x, wh.y, wh.color, 44, 0.28);
        this.fx.shockwave(dest.x, dest.y, dest.color, 48, 0.32);
        break;
      }
    }
  }

  _fireWeapon(p) {
    const ang = p.angle;
    const noseX = mod(p.x + Math.cos(ang) * 20, WORLD_W);
    const noseY = mod(p.y + Math.sin(ang) * 20, WORLD_H);

    // Recoil kick
    p.vx -= Math.cos(ang) * 32;
    p.vy -= Math.sin(ang) * 32;

    if (p.weapon === "beam") {
      p.fireCd = 0.42;
      this._fireHyperBeam(p, noseX, noseY, ang);
      this._consumeAmmo(p);
      return;
    }

    if (p.weapon === "mine") {
      p.fireCd = 0.4;
      audio.laser("mine");
      this.mines.push({ x: mod(p.x - Math.cos(ang) * 24, WORLD_W), y: mod(p.y - Math.sin(ang) * 24, WORLD_H), owner: p.id, palette: p.palette, age: 0, life: 9, radius: 135 });
      this._consumeAmmo(p);
      return;
    }

    if (p.weapon === "scatter") {
      p.fireCd = 0.28;
      audio.laser("scatter");
      for (const spread of [-0.22, 0, 0.22]) {
        this._spawnBullet(p, noseX, noseY, ang + spread, 720, "#32f096", false, 5.5);
      }
      this._consumeAmmo(p);
      return;
    }

    if (p.weapon === "seeker") {
      p.fireCd = 0.36;
      audio.laser("seeker");
      for (const spread of [-0.35, 0.35]) {
        this._spawnBullet(p, noseX, noseY, ang + spread, 540, "#ff5ec9", true, 6.5);
      }
      this._consumeAmmo(p);
      return;
    }

    // Standard rapid plasma cannon
    p.fireCd = FIRE_CD;
    audio.laser("plasma");
    this._spawnBullet(p, noseX, noseY, ang, 760, p.palette.primary, false, 5);
    this._syncPlayerStatus(p, "fire");
  }

  _consumeAmmo(p) {
    p.ammo--;
    if (p.ammo <= 0) { p.weapon = null; p.ammo = 0; }
    this._syncPlayerStatus(p, "fire");
  }

  _spawnBullet(owner, x, y, angle, speed, color, homing = false, r = 5, fromBoss = false) {
    this.bullets.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle, r, color, homing, fromBoss,
      owner: fromBoss ? "boss" : owner.id,
      age: 0, life: homing ? 2.6 : 1.35, portalCd: 0,
      trail: [],
    });
  }

  _fireHyperBeam(p, sx, sy, ang) {
    audio.laser("beam");
    this.fx.shake(8);
    const len = 1150;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;
    this.beams.push({ x1: sx, y1: sy, x2: ex, y2: ey, color: "#38f3ff", life: 0.34, maxLife: 0.34 });

    // Segment distance test against ships, asteroids, drones, and boss!
    const hitSeg = (tx, ty, rad) => {
      const dx = ex - sx, dy = ey - sy;
      const t = clamp(((tx - sx) * dx + (ty - sy) * dy) / (dx * dx + dy * dy), 0, 1);
      return Math.hypot(tx - (sx + dx * t), ty - (sy + dy * t)) < rad + 12;
    };

    if (this.mode !== "boss") {
      for (const other of this.players.values()) {
        if (other.id === p.id || other.state === "dead" || other.invuln > 0 || other.dashTimer > 0) continue;
        if (hitSeg(other.x, other.y, other.state === "pilot" ? PILOT_RADIUS : SHIP_RADIUS)) {
          this._damagePlayer(other, p.id, "VAPORIZED!");
        }
      }
    }
    for (const ast of [...this.asteroids]) {
      if (hitSeg(ast.x, ast.y, ast.r)) this._damageAsteroid(ast, 3, p.id);
    }
    for (const dr of [...this.drones]) {
      if (hitSeg(dr.x, dr.y, dr.r)) { dr.hp = 0; this._burst(dr.x, dr.y, "#ff4268", 12, 200, 0.35); }
    }
    if (this.boss && this.boss.hp > 0 && hitSeg(this.boss.x, this.boss.y, this.boss.radius)) {
      this._damageBoss(38, p.id, this.boss.x, this.boss.y);
    }
  }

  _warpShipBack(p, rescuedByAlly = false, rescuer = null) {
    p.state = "ship";
    p.invuln = 1.4;
    p.ejectTimer = 0;
    p.dashCd = 0;
    p.stats.warpsSurvived++;
    audio.shipWarpIn();
    this.fx.shockwave(p.x, p.y, p.palette.primary, 66, 0.42);
    this._burst(p.x, p.y, "#ffffff", 16, 220, 0.42);
    if (rescuedByAlly && rescuer) {
      rescuer.stats.rescues++;
      this.fx.callout(p.x, p.y - 24, `RESCUED BY ${rescuer.name}!`, "#32f096", 1.15);
      this._syncPlayerStatus(rescuer, "pickup");
    } else {
      this.fx.callout(p.x, p.y - 24, "SHIP WARPED!", p.palette.light, 1.1);
    }
    this._syncPlayerStatus(p, "warp");
  }

  // --- Hazards, Bullets, Asteroids, Pickups & Dreadnought Boss ---

  _updateSolarCore(dt) {
    const sun = this.sector.solarCore;
    if (!sun) return;
    this.solarPhase = (this.solarPhase + dt) % sun.cycleDur;
    this.solarAngle += sun.rotSpeed * dt;

    if (this.solarPhase < sun.cycleDur - sun.telegraphDur - sun.beamDur) {
      this.solarState = "idle";
    } else if (this.solarPhase < sun.cycleDur - sun.beamDur) {
      this.solarState = "telegraph";
    } else {
      this.solarState = "firing";
      // Check twin opposing beams against ships/pilots!
      for (const p of this.players.values()) {
        if (p.state === "dead" || p.invuln > 0 || p.dashTimer > 0) continue;
        const dx = p.x - sun.x, dy = p.y - sun.y;
        const perp = Math.abs(-Math.sin(this.solarAngle) * dx + Math.cos(this.solarAngle) * dy);
        if (perp < (p.state === "pilot" ? PILOT_RADIUS : SHIP_RADIUS) + 12) {
          this._damagePlayer(p, null, "SOLAR FLARE!");
        }
      }
    }
  }

  _updateAsteroids(dt) {
    for (const a of this.asteroids) {
      a.x = mod(a.x + a.vx * dt, WORLD_W);
      a.y = mod(a.y + a.vy * dt, WORLD_H);
      a.rot += a.vrot * dt;
    }
    // Keep sector lively by gently replenishing shattered asteroids
    if (this.asteroids.length < Math.max(3, this.sector.asteroidCount - 2) && Math.random() < dt * 0.4) {
      this._spawnAsteroid(34 + Math.random() * 10);
    }
  }

  _damageAsteroid(ast, dmg, killerId) {
    ast.hp -= dmg;
    if (ast.hp > 0) {
      audio.asteroidCrack();
      this._burst(ast.x, ast.y, ast.crystal ? "#ffbe2e" : "#9aa6c9", 5, 110, 0.25);
      return;
    }
    this.asteroids = this.asteroids.filter((x) => x !== ast);
    audio.asteroidCrack();
    this._burst(ast.x, ast.y, ast.crystal ? "#ffbe2e" : "#8f9bbf", 14, 190, 0.42);

    // Split large asteroid into 2 smaller chunks!
    if (ast.r > 28) {
      for (let k = 0; k < 2; k++) {
        const ang = Math.random() * Math.PI * 2;
        this._spawnAsteroid(17 + Math.random() * 5, ast.x + Math.cos(ang) * 14, ast.y + Math.sin(ang) * 14, Math.cos(ang) * 75, Math.sin(ang) * 75);
      }
    }

    // Drop Star Cores (Heist) or Special Weapon Cores!
    if (this.mode === "heist") {
      const coreCount = ast.crystal ? 3 : 1;
      for (let i = 0; i < coreCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        this.pickups.push({ x: ast.x, y: ast.y, vx: Math.cos(ang) * 95, vy: Math.sin(ang) * 95, kind: "core", life: 16 });
      }
    }
    if (ast.crystal && Math.random() < (this.mode === "heist" ? 0.35 : 0.72)) {
      const keys = Object.keys(WEAPONS);
      const weapon = keys[Math.floor(Math.random() * keys.length)];
      this.pickups.push({ x: ast.x, y: ast.y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, kind: "weapon", weapon, life: 14 });
    }
    void killerId;
  }

  _updateMines(dt) {
    const dead = new Set();
    for (const m of this.mines) {
      m.age += dt; m.life -= dt;
      if (m.life <= 0) { dead.add(m); continue; }
      if (m.age < 0.35) continue;

      for (const p of this.players.values()) {
        if (p.state === "dead" || (p.id === m.owner && m.age < 1.0)) continue;
        if (this.mode === "boss") continue;
        const dx = wrapDelta(m.x - p.x, WORLD_W), dy = wrapDelta(m.y - p.y, WORLD_H);
        const d = Math.hypot(dx, dy);
        if (d < m.radius && d > 1) {
          // Pull rival toward mine!
          p.vx += (dx / d) * 320 * dt;
          p.vy += (dy / d) * 320 * dt;
          if (d < 30 && p.dashTimer <= 0 && p.invuln <= 0) {
            dead.add(m);
            audio.explosion();
            this.fx.shake(10);
            this.fx.shockwave(m.x, m.y, "#c77dff", 95, 0.4);
            this._burst(m.x, m.y, "#c77dff", 22, 280, 0.45);
            this._damagePlayer(p, m.owner, "WARP MINE!");
            break;
          }
        }
      }
    }
    if (dead.size > 0) this.mines = this.mines.filter((m) => !dead.has(m));
  }

  _updateBullets(dt) {
    const dead = new Set();
    for (const b of this.bullets) {
      b.age += dt; b.life -= dt;
      if (b.portalCd > 0) b.portalCd -= dt;
      if (b.life <= 0) { dead.add(b); continue; }

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 7) b.trail.shift();

      // Homing seeker curve
      if (b.homing) {
        let best = null, bestD = 420;
        if (this.mode === "boss" && !b.fromBoss) {
          if (this.boss && this.boss.hp > 0) best = { dx: this.boss.x - b.x, dy: this.boss.y - b.y };
        } else {
          for (const p of this.players.values()) {
            if (p.state === "dead" || p.id === b.owner) continue;
            const dx = wrapDelta(p.x - b.x, WORLD_W), dy = wrapDelta(p.y - b.y, WORLD_H);
            const d = Math.hypot(dx, dy);
            if (d < bestD) { bestD = d; best = { dx, dy }; }
          }
        }
        if (best) {
          const desired = Math.atan2(best.dy, best.dx), cur = Math.atan2(b.vy, b.vx);
          const next = cur + clamp(normAngle(desired - cur), -5.2 * dt, 5.2 * dt);
          const spd = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(next) * spd; b.vy = Math.sin(next) * spd; b.angle = next;
        }
      }

      // Black Hole bends plasma shots into dramatic orbital curves!
      this._applyGravityWell(b, dt, 1.5);
      b.angle = Math.atan2(b.vy, b.vx);

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (this.mode !== "boss") {
        b.x = mod(b.x, WORLD_W);
        b.y = mod(b.y, WORLD_H);
      } else if (b.x < 0 || b.x > WORLD_W || b.y < 0 || b.y > WORLD_H) {
        dead.add(b); continue;
      }

      this._checkWormholes(b);

      if (this.sector.gravityWell && Math.hypot(b.x - this.sector.gravityWell.x, b.y - this.sector.gravityWell.y) < this.sector.gravityWell.eventHorizon) {
        dead.add(b);
      }
    }
    if (dead.size > 0) this.bullets = this.bullets.filter((b) => !dead.has(b));
  }

  _updatePickups(dt) {
    for (const pk of this.pickups) {
      pk.life -= dt;
      pk.x = mod(pk.x + pk.vx * dt, WORLD_W);
      pk.y = mod(pk.y + pk.vy * dt, WORLD_H);
      pk.vx *= Math.pow(0.22, dt);
      pk.vy *= Math.pow(0.22, dt);

      // Magnetic vacuum toward nearby ships!
      for (const p of this.players.values()) {
        if (p.state !== "ship") continue;
        const dx = wrapDelta(p.x - pk.x, WORLD_W), dy = wrapDelta(p.y - pk.y, WORLD_H);
        const d = Math.hypot(dx, dy);
        if (d < 85 && d > 1) {
          pk.vx += (dx / d) * 420 * dt;
          pk.vy += (dy / d) * 420 * dt;
        }
        if (d < 26) {
          pk.life = 0;
          if (pk.kind === "core") {
            p.score++; p.stats.coresCollected++;
            audio.pickup(true);
            this._burst(pk.x, pk.y, "#ffbe2e", 6, 120, 0.25);
            this.callbacks.onHudChange?.();
            this._syncPlayerStatus(p, "core");
          } else if (pk.kind === "weapon") {
            const info = WEAPONS[pk.weapon];
            if (pk.weapon === "shield") {
              p.shield = true;
              this.fx.callout(p.x, p.y - 22, "🛡️ NOVA SHIELD!", info.color, 1.0);
            } else {
              p.weapon = pk.weapon;
              p.ammo = info.ammo;
              this.fx.callout(p.x, p.y - 22, `${info.icon} ${info.name.toUpperCase()}!`, info.color, 1.05);
            }
            audio.pickup(false);
            this.fx.shockwave(pk.x, pk.y, info.color, 44, 0.32);
            this._syncPlayerStatus(p, "pickup");
          }
          break;
        }
      }
    }
    this.pickups = this.pickups.filter((pk) => pk.life > 0);
  }

  // --- Co-Op 3-Phase Dreadnought Titan Boss ---

  _updateBoss(dt) {
    const boss = this.boss;
    if (!boss || boss.hp <= 0) return;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);

    // Gentle figure-8 orbital drift in center of arena
    boss.x = WORLD_W / 2 + Math.sin(this.worldTime * 0.45) * 140;
    boss.y = WORLD_H / 2 + Math.sin(this.worldTime * 0.9) * 65;
    boss.angle += (0.55 + boss.phase * 0.22) * dt;

    // Phase transitions at 66% and 33% HP!
    const hpRatio = boss.hp / boss.maxHp;
    const nextPhase = hpRatio <= 0.33 ? 3 : hpRatio <= 0.66 ? 2 : 1;
    if (nextPhase > boss.phase) {
      boss.phase = nextPhase;
      audio.bossPhase();
      this.fx.shake(16);
      this.fx.flash("#ff4268", 0.32);
      this.fx.shockwave(boss.x, boss.y, "#ff4268", 220, 0.65);
      this.fx.callout(boss.x, boss.y - 75, `TITAN PHASE ${boss.phase}!`, "#ff4268", 1.65);
      // Drop weapon cores as a reward for cracking a phase!
      for (let i = 0; i < 2; i++) {
        const keys = Object.keys(WEAPONS);
        const w = keys[Math.floor(Math.random() * keys.length)];
        const ang = Math.random() * Math.PI * 2;
        this.pickups.push({ x: boss.x + Math.cos(ang) * 90, y: boss.y + Math.sin(ang) * 90, vx: Math.cos(ang) * 130, vy: Math.sin(ang) * 130, kind: "weapon", weapon: w, life: 16 });
      }
    }

    // Attack 1: Radial / Spiral Plasma Volleys
    boss.attackTimer -= dt;
    if (boss.attackTimer <= 0) {
      boss.attackTimer = boss.phase === 3 ? 0.85 : boss.phase === 2 ? 1.15 : 1.45;
      const count = boss.phase === 3 ? 12 : boss.phase === 2 ? 8 : 6;
      boss.spiralAngle += 0.38;
      for (let i = 0; i < count; i++) {
        const a = boss.spiralAngle + (i / count) * Math.PI * 2;
        this._spawnBullet(null, boss.x + Math.cos(a) * boss.radius, boss.y + Math.sin(a) * boss.radius, a, 280 + boss.phase * 35, "#ff4268", false, 6, true);
      }
    }

    // Attack 2 (Phase 2+): Sweeping Dreadnought Death Beam!
    if (boss.phase >= 2) {
      if (boss.laserFiring > 0) {
        boss.laserFiring -= dt;
        boss.laserAngle += (boss.phase === 3 ? 0.62 : 0.44) * dt;
        for (const p of this.players.values()) {
          if (p.state === "dead" || p.invuln > 0 || p.dashTimer > 0) continue;
          const dx = p.x - boss.x, dy = p.y - boss.y;
          const perp = Math.abs(-Math.sin(boss.laserAngle) * dx + Math.cos(boss.laserAngle) * dy);
          if (perp < 22) this._damagePlayer(p, "boss", "TITAN BEAM!");
        }
      } else if (boss.laserTelegraph > 0) {
        boss.laserTelegraph -= dt;
        if (boss.laserTelegraph <= 0) {
          boss.laserFiring = 2.6;
          audio.laser("beam");
          this.fx.shake(7);
        }
      } else if (Math.random() < dt * (boss.phase === 3 ? 0.25 : 0.16)) {
        boss.laserTelegraph = 1.4;
        boss.laserAngle = Math.random() * Math.PI * 2;
      }
    }

    // Attack 3: Hunter Drones
    boss.droneTimer -= dt;
    if (boss.droneTimer <= 0 && this.drones.length < (boss.phase + 2)) {
      boss.droneTimer = 5.5 - boss.phase * 0.9;
      const a = Math.random() * Math.PI * 2;
      this.drones.push({ x: boss.x + Math.cos(a) * 80, y: boss.y + Math.sin(a) * 80, vx: 0, vy: 0, r: 12, hp: 2, angle: a });
    }

    // Update drones
    for (const dr of this.drones) {
      let target = null, bestD = Infinity;
      for (const p of this.players.values()) {
        if (p.state !== "ship") continue;
        const d = Math.hypot(p.x - dr.x, p.y - dr.y);
        if (d < bestD) { bestD = d; target = p; }
      }
      if (target) {
        const ang = Math.atan2(target.y - dr.y, target.x - dr.x);
        dr.angle = ang;
        dr.vx += Math.cos(ang) * 280 * dt;
        dr.vy += Math.sin(ang) * 280 * dt;
      }
      dr.vx *= Math.exp(-1.8 * dt); dr.vy *= Math.exp(-1.8 * dt);
      dr.x += dr.vx * dt; dr.y += dr.vy * dt;

      for (const p of this.players.values()) {
        if (p.state === "dead" || p.invuln > 0) continue;
        if (Math.hypot(p.x - dr.x, p.y - dr.y) < dr.r + (p.state === "pilot" ? PILOT_RADIUS : SHIP_RADIUS)) {
          if (p.dashTimer > 0) {
            dr.hp = 0; this._burst(dr.x, dr.y, "#ffbe2e", 12, 220, 0.35);
          } else {
            dr.hp = 0; this._damagePlayer(p, "boss", "DRONE HIT!");
          }
        }
      }
    }
    this.drones = this.drones.filter((dr) => dr.hp > 0);
  }

  _damageBoss(dmg, attackerId, hx, hy) {
    if (!this.boss || this.boss.hp <= 0) return;
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.boss.hitFlash = 0.08;
    audio.bossHit();
    this._burst(hx, hy, "#ffbe2e", 6, 150, 0.25);

    const attacker = this.players.get(attackerId);
    if (attacker) {
      attacker.stats.bossDamage += dmg;
      attacker.score = Math.round(attacker.stats.bossDamage);
    }

    if (this.boss.hp <= 0) {
      // BOSS DESTROYED — SQUADRON VICTORY!
      this.bossDefeated = true;
      audio.explosion();
      audio.victory();
      this.fx.freeze(0.14);
      this.fx.shake(20);
      this.fx.flash("#ffffff", 0.5);
      this.fx.shockwave(this.boss.x, this.boss.y, "#ffbe2e", 340, 0.9);
      this.fx.shockwave(this.boss.x, this.boss.y, "#38f3ff", 220, 0.7);
      this._burst(this.boss.x, this.boss.y, "#ff4268", 48, 420, 0.9);
      this._burst(this.boss.x, this.boss.y, "#ffbe2e", 32, 340, 0.8);
      this.drones = [];
      this.bullets = [];

      const mvp = [...this.players.values()].sort((a, b) => b.stats.bossDamage - a.stats.bossDamage)[0] || null;
      this.matchWinner = mvp;
      this.roundWinner = mvp;
      this.roundBanner = "TITAN DESTROYED · SQUADRON VICTORY!";
      this.phase = "round_end";
      this.phaseTimer = 2.8;
      this.callbacks.onPhaseChange?.("round_end");
    }
  }

  // --- Collisions: Bolts, Deflects, Pilot Splats, Co-Op Rescues ---

  _resolveCollisions() {
    const isCoop = this.mode === "boss";

    // 1. Bullets vs Asteroids, Boss, Drones, and Players
    const deadBullets = new Set();
    for (const b of this.bullets) {
      // vs Asteroids
      let hit = false;
      for (const ast of this.asteroids) {
        if (Math.hypot(wrapDelta(b.x - ast.x, WORLD_W), wrapDelta(b.y - ast.y, WORLD_H)) < ast.r + b.r) {
          deadBullets.add(b);
          this._damageAsteroid(ast, 1, b.owner);
          hit = true;
          break;
        }
      }
      if (hit) continue;

      // vs Co-Op Boss & Drones (player bullets only)
      if (!b.fromBoss && this.boss && this.boss.hp > 0) {
        if (Math.hypot(b.x - this.boss.x, b.y - this.boss.y) < this.boss.radius + b.r) {
          deadBullets.add(b);
          this._damageBoss(b.homing ? 16 : 10, b.owner, b.x, b.y);
          continue;
        }
        for (const dr of this.drones) {
          if (Math.hypot(b.x - dr.x, b.y - dr.y) < dr.r + b.r + 3) {
            deadBullets.add(b);
            dr.hp--;
            if (dr.hp <= 0) {
              this._burst(dr.x, dr.y, "#ff4268", 12, 190, 0.35);
              audio.asteroidCrack();
            }
            hit = true;
            break;
          }
        }
        if (hit) continue;
      }

      // vs Players
      for (const p of this.players.values()) {
        if (p.state === "dead") continue;
        if (b.owner === p.id && b.age < 0.22) continue;
        if (isCoop && !b.fromBoss) continue; // no friendly fire in Co-Op!

        const rad = (p.state === "pilot" ? PILOT_RADIUS : SHIP_RADIUS) + b.r;
        const d = Math.hypot(wrapDelta(b.x - p.x, WORLD_W), wrapDelta(b.y - p.y, WORLD_H));

        // PHASE DASH BOLT DEFLECT!
        if (p.state === "ship" && p.dashTimer > 0 && d < rad + 12) {
          b.vx = -b.vx * 1.35;
          b.vy = -b.vy * 1.35;
          b.angle = Math.atan2(b.vy, b.vx);
          b.owner = p.id;
          b.fromBoss = false;
          b.color = "#ffbe2e";
          b.life = 1.5;
          p.dashCd = 0; // Instant dash refresh on deflect!
          p.stats.deflects++;
          audio.deflect();
          this.fx.freeze(0.065);
          this.fx.shake(5);
          this.fx.shockwave(p.x, p.y, "#ffbe2e", 56, 0.32);
          this._burst(b.x, b.y, "#ffffff", 14, 220, 0.32);
          this.fx.callout(p.x, p.y - 24, "DEFLECT!", "#ffbe2e", 1.2);
          this._syncPlayerStatus(p, "deflect");
          break;
        }

        if (p.invuln <= 0 && d < rad) {
          deadBullets.add(b);
          this._damagePlayer(p, b.owner);
          break;
        }
      }
    }
    if (deadBullets.size > 0) this.bullets = this.bullets.filter((b) => !deadBullets.has(b));

    // 2. Ship vs Ejected Pilot (Splat enemy pilot in competitive, or RESCUE ally in Co-Op!)
    for (const ship of this.players.values()) {
      if (ship.state !== "ship") continue;
      for (const pilot of this.players.values()) {
        if (pilot.id === ship.id || pilot.state !== "pilot") continue;
        const d = Math.hypot(wrapDelta(ship.x - pilot.x, WORLD_W), wrapDelta(ship.y - pilot.y, WORLD_H));
        if (d < SHIP_RADIUS + PILOT_RADIUS + 4) {
          if (isCoop) {
            this._warpShipBack(pilot, true, ship);
          } else if (pilot.invuln <= 0) {
            this._damagePlayer(pilot, ship.id, "SPLATTED!");
          }
        }
      }
    }

    // 3. Ship vs Boss body bump in Co-Op
    if (this.boss && this.boss.hp > 0) {
      for (const p of this.players.values()) {
        if (p.state === "dead") continue;
        const dx = p.x - this.boss.x, dy = p.y - this.boss.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < this.boss.radius + 16) {
          p.vx = (dx / d) * 320;
          p.vy = (dy / d) * 320;
          if (p.invuln <= 0 && p.dashTimer <= 0) this._damagePlayer(p, "boss");
        }
      }
    }
  }

  _damagePlayer(victim, attackerId, customLabel = null) {
    if (victim.state === "dead") return;

    // Nova Shield absorbs 1 hit!
    if (victim.state === "ship" && victim.shield) {
      victim.shield = false;
      victim.invuln = 0.7;
      audio.deflect();
      this.fx.shake(6);
      this.fx.shockwave(victim.x, victim.y, "#ffbe2e", 60, 0.35);
      this._burst(victim.x, victim.y, "#ffe599", 18, 240, 0.4);
      this.fx.callout(victim.x, victim.y - 22, "SHIELD SAVED!", "#ffbe2e", 1.05);
      this._syncPlayerStatus(victim, "hurt");
      return;
    }

    const attacker = attackerId && attackerId !== "boss" ? this.players.get(attackerId) : null;

    // Star Heist bounty spill when ship shatters!
    if (this.mode === "heist" && victim.score > 0) {
      const spill = Math.max(1, Math.floor(victim.score * 0.4));
      victim.score -= spill;
      for (let i = 0; i < Math.min(spill, 10); i++) {
        const ang = Math.random() * Math.PI * 2;
        this.pickups.push({ x: victim.x, y: victim.y, vx: Math.cos(ang) * (120 + Math.random() * 100), vy: Math.sin(ang) * (120 + Math.random() * 100), kind: "core", life: 16 });
      }
      this.callbacks.onHudChange?.();
    }

    if (victim.state === "ship") {
      // HULL SHATTERED -> EJECT SPACE PILOT!
      victim.state = "pilot";
      victim.ejectTimer = EJECT_SURVIVE_TIME;
      victim.invuln = 0.55;
      victim.weapon = null; victim.ammo = 0;
      const ejAng = Math.random() * Math.PI * 2;
      victim.vx = Math.cos(ejAng) * 165;
      victim.vy = Math.sin(ejAng) * 165;
      if (attacker && attacker.id !== victim.id) attacker.stats.shipKills++;

      audio.eject();
      this.fx.freeze(0.06);
      this.fx.shake(10);
      this.fx.flash(victim.palette.light, 0.2);
      this.fx.shockwave(victim.x, victim.y, victim.palette.primary, 78, 0.42);
      this._burst(victim.x, victim.y, victim.palette.primary, 24, 300, 0.55);
      this._burst(victim.x, victim.y, "#ffffff", 12, 200, 0.4);
      this.fx.callout(victim.x, victim.y - 24, customLabel || "EJECTED!", "#ffbe2e", 1.15);
      this._syncPlayerStatus(victim, "eject");
      this.callbacks.onHudChange?.();
    } else {
      // EJECTED PILOT HIT -> PERMANENT ELIMINATION!
      victim.state = "dead";
      victim.respawnTimer = this.phase === "lobby" ? 1.2 : 1.8;
      if (attacker && attacker.id !== victim.id) {
        attacker.stats.pilotKOs++;
        this._syncPlayerStatus(attacker, "kill");
      }

      audio.pilotKO();
      this.fx.freeze(0.09);
      this.fx.shake(13);
      this.fx.flash(victim.palette.primary, 0.25);
      this.fx.shockwave(victim.x, victim.y, victim.palette.primary, 100, 0.52);
      this._burst(victim.x, victim.y, victim.palette.primary, 28, 320, 0.6);
      this.fx.callout(victim.x, victim.y - 24, customLabel || "PILOT KO!", "#ff4268", 1.35);
      this._syncPlayerStatus(victim, "death");
      this.callbacks.onHudChange?.();
    }
  }

  // --- Mode Victory Rules ---

  _updateModeRules(dt) {
    if (this.mode === "dogfight") {
      const alive = [...this.players.values()].filter((p) => p.state !== "dead");
      if (this.players.size > 0 && alive.length <= (this.players.size > 1 ? 1 : 0)) {
        const winner = alive[0] || null;
        this.roundWinner = winner;
        if (winner) {
          winner.score++;
          this.roundBanner = `${winner.name} CLAIMS THE SECTOR!`;
          audio.victory();
          this.callbacks.onHudChange?.();
          if (winner.score >= this.targetScore) this.matchWinner = winner;
        } else {
          this.roundBanner = "MUTUAL ANNIHILATION!";
        }
        this.phase = "round_end";
        this.phaseTimer = 2.4;
        this.callbacks.onPhaseChange?.("round_end");
      }
    } else if (this.mode === "heist") {
      this.matchTime -= dt;
      if (this.matchTime <= 0) {
        this.matchTime = 0;
        const top = [...this.players.values()].sort((a, b) => b.score - a.score || b.stats.shipKills - a.stats.shipKills)[0] || null;
        this.matchWinner = top; this.roundWinner = top;
        this.roundBanner = top ? `${top.name} TAKES THE BOUNTY!` : "HEIST COMPLETE!";
        audio.victory();
        this.phase = "round_end"; this.phaseTimer = 2.2;
        this.callbacks.onPhaseChange?.("round_end");
      }
    } else if (this.mode === "boss") {
      const alive = [...this.players.values()].filter((p) => p.state !== "dead");
      if (alive.length === 0) {
        this.bossDefeated = false;
        this.matchWinner = null;
        this.roundBanner = "SQUADRON WIPED OUT · TRY AGAIN!";
        this.phase = "round_end";
        this.phaseTimer = 2.5;
        this.callbacks.onPhaseChange?.("round_end");
      }
    }
  }

  _enterMatchEnd() {
    this.phase = "match_end";
    this.awards = this._computeAwards();
    audio.setMusicState("lobby");
    this._broadcastMeta();
    this.callbacks.onPhaseChange?.("match_end");
  }

  _computeAwards() {
    const list = [...this.players.values()], awards = [];
    const pick = (title, icon, fn, fmt, minVal = 1) => {
      let best = null, bestV = -Infinity;
      for (const p of list) { const v = fn(p); if (v >= minVal && v > bestV) { bestV = v; best = p; } }
      if (best) awards.push({ title, icon, player: best, detail: fmt(bestV) });
    };
    pick("Titan Slayer", "☠️", (p) => Math.round(p.stats.bossDamage), (v) => `${v} boss dmg`, 50);
    pick("Jedi Reflexes", "🛡️", (p) => p.stats.deflects, (v) => `${v} bolts deflected`);
    pick("Ace Hunter", "🎯", (p) => p.stats.pilotKOs, (v) => `${v} pilot eliminations`);
    pick("Guardian Angel", "💚", (p) => p.stats.rescues, (v) => `${v} teammates rescued`);
    pick("Houdini", "✨", (p) => p.stats.warpsSurvived, (v) => `${v} ejections survived`);
    pick("Star Magnate", "💎", (p) => p.stats.coresCollected, (v) => `${v} star cores mined`, 3);
    pick("Hull Breaker", "💥", (p) => p.stats.shipKills, (v) => `${v} hulls shattered`);
    return awards.slice(0, 4);
  }

  _initStars() {
    this.stars = Array.from({ length: 110 }, (_, i) => ({
      x: (i * 193 + 37) % WORLD_W,
      y: (i * 127 + 61) % WORLD_H,
      size: i % 9 === 0 ? 2.4 : i % 3 === 0 ? 1.7 : 1.1,
      phase: i * 1.3,
      layer: i % 3,
    }));
  }
}
