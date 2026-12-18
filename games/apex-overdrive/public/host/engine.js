// Core 120Hz Arcade Drift Racing & Bumper Royale Engine for Apex Overdrive
// Uses /shared/math.js, /shared/roster.js, /shared/fx.js

import { clamp, normAngle } from "/shared/math.js";
import { nextFreeSlot, nextFreeIndex, findVipId, sanitizeName } from "/shared/roster.js";
import { FxManager } from "/shared/fx.js";
import {
  WORLD_W, WORLD_H, CAR_LIVERIES, CAR_MODELS,
  DEFAULT_NAMES, BOT_NAMES, ITEMS, GAME_MODES,
} from "../shared/constants.js";
import { TRACKS, SUMO_ARENA, queryTrack } from "./tracks.js";
import { updateBotInput } from "./ai.js";
import { audio } from "./audio.js";

export const STEP = 1 / 120;

const CAR_RADIUS = 15;
const BASE_TOP_SPEED = 365;
const SUMO_TOP_SPEED = 315;
const ACCEL = 490;
const BRAKE_DECEL = 620;
const TURN_RATE = 3.35;
const DRIFT_TURN_RATE = 3.85;
const JUMP_GRAVITY = 980;

const wrapDelta01 = (d) => ((d + 0.5) % 1 + 1) % 1 - 0.5;

export class RaceEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.players = new Map();
    this.nextBotId = -1;

    this.mode = "grand_prix";
    this.trackIndex = 0;
    this.track = TRACKS[0];
    this.totalLaps = 4;
    this.targetSumoWins = 3;

    this.phase = "lobby";
    this.phaseTimer = 0;
    this.countdownVal = 3;
    this.raceTime = 0;
    this.finishCountdown = -1;
    this.roundNumber = 0;

    this.knockoutTimer = 14;
    this.lastWarnSec = 99;
    this.knockoutOrder = [];

    this.sumoRadius = SUMO_ARENA.startRadius;
    this.sumoShrinkDelay = 3.5;

    this.itemOrbs = [];
    this.missiles = [];
    this.oils = [];
    this.pendingSkids = [];
    this.fx = new FxManager(WORLD_W, WORLD_H);
    this.ambient = [];

    this.worldTime = 0;
    this.roundBanner = "";
    this.roundWinner = null;
    this.matchWinner = null;
    this.awards = [];

    this._initItemsForCurrentTrack();
    this._initAmbient();
  }

  setMode(modeId) {
    const m = GAME_MODES.find((g) => g.id === modeId);
    if (!m) return;
    this.mode = m.id;
    this._initItemsForCurrentTrack();
    this._initAmbient();
    this.callbacks.onTrackChange?.();
    if (this.phase === "lobby") this._placeAllForLobby();
  }

  setTrack(idx) {
    const i = clamp(Number(idx) || 0, 0, TRACKS.length - 1);
    this.trackIndex = i;
    this.track = TRACKS[i];
    this._initItemsForCurrentTrack();
    this._initAmbient();
    this.callbacks.onTrackChange?.();
    if (this.phase === "lobby") this._placeAllForLobby();
  }

  addPlayer(id, { isBot = false, isKeyboard = false } = {}) {
    if (this.players.size >= 8) return null;
    const slot = nextFreeSlot(this.players);
    const colorIdx = nextFreeIndex(this.players, "colorIdx", CAR_LIVERIES.length, slot % CAR_LIVERIES.length);
    const modelIdx = slot % CAR_MODELS.length;
    const botCount = [...this.players.values()].filter((p) => p.isBot).length;
    const name = isBot
      ? BOT_NAMES[botCount % BOT_NAMES.length]
      : isKeyboard ? "HOST·P1" : DEFAULT_NAMES[slot % DEFAULT_NAMES.length];

    const car = {
      id, slot, isBot, isKeyboard, connected: true, ready: isBot || isKeyboard,
      name, colorIdx, livery: CAR_LIVERIES[colorIdx], modelIdx,
      x: 640, y: 360, z: 0, vx: 0, vy: 0, vz: 0, angle: 0, visualSlip: 0, spinTimer: 0, spinAngle: 0,
      drifting: false, driftDir: 0, driftTime: 0, driftTier: 0,
      boostTimer: 0, boostPower: 0, boostColor: "#00e5ff", drafting: false, padCooldown: 0, rampCooldown: 0,
      item: null, shieldTimer: 0, lastHitBy: null, lastHitTime: 0,
      trackInfo: null, lastS: 0, totalProgress: 0, lap: 1, lapStartTime: 0, bestLap: Infinity,
      finished: false, finishTime: 0, finishRank: 99, rank: slot + 1, alive: true, falling: false, score: 0,
      in: { mode: "arcade", steer: 0, sx: 0, sy: 0, drift: false, item: false, brake: false },
      prevIn: { drift: false, item: false },
      wantItem: false, prevWheelL: null, prevWheelR: null, stats: this._freshStats(), syncAcc: 0,
    };

    this.players.set(id, car);
    this._placeCarOnGrid(car, slot);

    audio.playerJoin();
    this._syncPlayerIdentity(car);
    this._syncPlayerStatus(car);
    this.callbacks.onRosterChange?.();
    return car;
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
    if (!connected) p.in = { mode: "arcade", steer: 0, sx: 0, sy: 0, drift: false, item: false, brake: false };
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
      colorIdx: p.colorIdx, modelIdx: p.modelIdx, ready: p.ready, vip: p.id === vipId,
      phase: this.phase, mode: this.mode, trackIndex: this.trackIndex,
    });
  }

  _syncPlayerStatus(p, haptic = null) {
    if (p.isBot || p.isKeyboard) return;
    const speed = Math.round(Math.hypot(p.vx, p.vy) * 0.42);
    this.callbacks.onSendPlayer?.(p.id, {
      to: p.id, t: "st", alive: p.alive && !p.falling, finished: p.finished,
      rank: p.rank, total: this.players.size,
      lap: Math.min(this.totalLaps, Math.max(1, p.lap)), totalLaps: this.totalLaps,
      speed, driftTier: p.driftTier, boosting: p.boostTimer > 0, item: p.item,
      shield: p.shieldTimer > 0, score: p.score, phase: this.phase, mode: this.mode, haptic,
    });
  }

  _broadcastMeta() {
    this.callbacks.onBroadcast?.({ to: "all", t: "meta", phase: this.phase, mode: this.mode, trackIndex: this.trackIndex });
  }

  handlePlayerMessage(id, d) {
    const p = this.players.get(id);
    if (!p || !d) return;

    if (d.t === "in") {
      const nextItem = Boolean(d.item);
      if (nextItem && !p.in.item) p.wantItem = true;
      p.in = {
        mode: d.mode === "stick" ? "stick" : "arcade",
        steer: clamp(Number(d.steer) || 0, -1, 1),
        sx: clamp(Number(d.sx) || 0, -1, 1),
        sy: clamp(Number(d.sy) || 0, -1, 1),
        drift: Boolean(d.drift), item: nextItem, brake: Boolean(d.brake),
      };
      return;
    }

    if (d.t === "custom") {
      const clean = sanitizeName(d.name);
      if (clean) p.name = clean;
      if (typeof d.colorIdx === "number") {
        p.colorIdx = ((Math.floor(d.colorIdx) % CAR_LIVERIES.length) + CAR_LIVERIES.length) % CAR_LIVERIES.length;
        p.livery = CAR_LIVERIES[p.colorIdx];
      }
      if (typeof d.modelIdx === "number") {
        p.modelIdx = ((Math.floor(d.modelIdx) % CAR_MODELS.length) + CAR_MODELS.length) % CAR_MODELS.length;
      }
      if (typeof d.ready === "boolean") p.ready = d.ready;
      audio.uiClick(1.1);
      this._syncPlayerIdentity(p);
      this.callbacks.onRosterChange?.();
      return;
    }

    if (d.t === "react" && typeof d.emoji === "string") {
      this.fx.reaction(p.name, p.livery.primary, d.emoji.slice(0, 4));
      return;
    }

    if (d.t === "vip" && id === this.getVipId()) {
      if (d.cmd === "mode" && typeof d.value === "string") {
        this.setMode(d.value); this.callbacks.onRosterChange?.(); this._broadcastMeta();
      } else if (d.cmd === "track") {
        this.setTrack(d.value); this.callbacks.onRosterChange?.(); this._broadcastMeta();
      } else if (d.cmd === "addBot") this.addBot();
      else if (d.cmd === "removeBot") this.removeBot();
      else if (d.cmd === "start" && (this.phase === "lobby" || this.phase === "match_end")) this.startMatch();
      else if (d.cmd === "lobby") this.returnToLobby();
    }
  }

  _freshStats() {
    return { driftDist: 0, boosts: 0, ultraDrifts: 0, hitsLanded: 0, ringOuts: 0, airTime: 0, itemsUsed: 0, topSpeed: 0 };
  }

  _burst(x, y, color, count, speed, life) {
    this.fx.burst(x, y, color, count, speed, life, { drag: 0.25 });
  }

  _placeCarOnGrid(car, gridIdx) {
    Object.assign(car, {
      z: 0, vx: 0, vy: 0, vz: 0, visualSlip: 0, spinTimer: 0, spinAngle: 0,
      drifting: false, driftDir: 0, driftTime: 0, driftTier: 0,
      boostTimer: 0, boostPower: 0, drafting: false, padCooldown: 0, rampCooldown: 0,
      item: null, shieldTimer: 0, lastHitBy: null, lastHitTime: 0,
      lap: 1, lapStartTime: 0, finished: false, finishTime: 0, finishRank: 99,
      alive: true, falling: false, prevWheelL: null, prevWheelR: null, wantItem: false,
    });

    if (this.mode === "bumper") {
      const count = Math.max(2, this.players.size);
      const ang = (gridIdx / count) * Math.PI * 2;
      car.x = SUMO_ARENA.cx + Math.cos(ang) * 175;
      car.y = SUMO_ARENA.cy + Math.sin(ang) * 175;
      car.angle = ang + Math.PI;
      car.trackInfo = null; car.totalProgress = 0;
    } else {
      const backDist = 42 + Math.floor(gridIdx / 2) * 38 + (gridIdx % 2) * 14;
      const sBack = backDist / this.track.totalLen;
      const pt = this.track.sampleAtS(1 - sBack);
      const lat = (gridIdx % 2 === 0 ? -1 : 1) * 22;
      car.x = pt.x + pt.nx * lat;
      car.y = pt.y + pt.ny * lat;
      car.angle = Math.atan2(pt.ty, pt.tx);
      car.trackInfo = queryTrack(this.track, car.x, car.y);
      car.lastS = car.trackInfo.s;
      car.totalProgress = -sBack;
    }
    this._syncPlayerStatus(car);
  }

  _placeAllForLobby() {
    this.missiles = []; this.oils = []; this.sumoRadius = SUMO_ARENA.startRadius;
    this.callbacks.onClearSkids?.();
    let i = 0;
    for (const p of this.players.values()) this._placeCarOnGrid(p, i++);
  }

  _initItemsForCurrentTrack() {
    const spawns = this.mode === "bumper" ? SUMO_ARENA.itemSpawns : this.track.itemSpawns;
    this.itemOrbs = spawns.map((sp, i) => ({ x: sp.x, y: sp.y, respawn: 0, phase: i * 0.9 }));
  }

  startMatch() {
    while (this.players.size < 4) if (!this.addBot()) break;
    for (const p of this.players.values()) {
      p.score = 0; p.bestLap = Infinity; p.stats = this._freshStats(); p.ready = true;
    }
    this.roundNumber = 0; this.matchWinner = null; this.awards = [];
    this._startRound();
  }

  returnToLobby() {
    this.phase = "lobby"; this.matchWinner = null; this.roundWinner = null; this.finishCountdown = -1;
    audio.setMusicMode("lobby");
    this._placeAllForLobby();
    this._initItemsForCurrentTrack();
    this._broadcastMeta();
    this.callbacks.onPhaseChange?.("lobby");
    this.callbacks.onHudChange?.();
  }

  _startRound() {
    this.roundNumber++;
    this.missiles = []; this.oils = [];
    this.fx.clearAll();
    this.raceTime = 0; this.finishCountdown = -1;
    this.knockoutTimer = 14; this.lastWarnSec = 99; this.knockoutOrder = [];
    this.sumoRadius = SUMO_ARENA.startRadius; this.sumoShrinkDelay = 3.2;
    this.roundWinner = null; this.roundBanner = "";

    this.callbacks.onClearSkids?.();
    this._initItemsForCurrentTrack();

    const list = [...this.players.values()].sort(() => Math.random() - 0.5);
    list.forEach((p, idx) => this._placeCarOnGrid(p, idx));
    this._updateRankings();

    this.phase = "countdown"; this.phaseTimer = 2.4; this.countdownVal = 3;
    audio.countdown(3); audio.setMusicMode("race");
    this._broadcastMeta();
    this.callbacks.onPhaseChange?.("countdown");
    this.callbacks.onHudChange?.();
  }

  // --- Main Fixed-Step Simulation ---

  step(realDt) {
    this.worldTime += realDt;
    this._updateAmbient(realDt);
    this.fx.updateReactions(realDt, this.worldTime);

    if (this.fx.tickHitStop(realDt)) return;

    const dt = realDt;
    this.fx.updateCamera(dt);
    this.fx.update(dt);

    if (this.phase === "countdown") {
      this.phaseTimer -= dt;
      const next = Math.ceil(this.phaseTimer / 0.72);
      if (next < this.countdownVal && next >= 1) { this.countdownVal = next; audio.countdown(next); }
      for (const p of this.players.values()) {
        if (Math.random() < dt * 8) {
          this.fx.addParticle({
            x: p.x - Math.cos(p.angle) * 16, y: p.y - Math.sin(p.angle) * 16,
            vx: -Math.cos(p.angle) * 45 + (Math.random() - 0.5) * 20,
            vy: -Math.sin(p.angle) * 45 + (Math.random() - 0.5) * 20,
            size: 3.5, color: "rgba(220,235,255,0.45)", life: 0.25, maxLife: 0.25, drag: 0.25,
          });
        }
      }
      if (this.phaseTimer <= 0) {
        this.phase = "playing";
        audio.countdown(0);
        this.fx.callout(WORLD_W / 2, WORLD_H / 2 - 30, this.mode === "bumper" ? "SMASH!" : "GO!", "#2ee58d", 2.0);
        this._broadcastMeta();
        this.callbacks.onPhaseChange?.("playing");
        for (const p of this.players.values()) {
          if (p.in.drift) {
            this._applyBoost(p, 160, 0.55, "#00e5ff");
            this.fx.callout(p.x, p.y - 24, "BOOST START!", "#00e5ff", 1.0);
          }
        }
      }
      return;
    }

    if (this.phase === "match_end") {
      this.fx.confetti(CAR_LIVERIES.map((l) => l.primary), 20, dt);
      return;
    }

    const activePlay = this.phase === "playing" || this.phase === "lobby";
    if (this.phase === "playing") this.raceTime += dt;

    for (const p of this.players.values()) {
      if (!p.alive || p.falling) continue;
      if ((p.isBot || p.finished) && activePlay) {
        const botIn = updateBotInput(p, this, dt);
        if (botIn.item && !p.in.item) p.wantItem = true;
        p.in = botIn;
      }
    }

    for (const p of this.players.values()) if (p.alive) this._updateCar(p, dt);

    this._resolveCarCollisions();
    if (this.mode !== "bumper") this._updateSlipstream();
    this._updateItems(dt);
    this._updateMissiles(dt);
    this._updateOils(dt);
    this._updateRankings();

    for (const p of this.players.values()) {
      if (!p.isBot && !p.isKeyboard) {
        p.syncAcc += dt;
        if (p.syncAcc >= 0.1) { p.syncAcc = 0; this._syncPlayerStatus(p); }
      }
    }

    if (this.phase === "playing") {
      this._updateModeRules(dt);
    } else if (this.phase === "round_end") {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.matchWinner) this._enterMatchEnd();
        else this._startRound();
      }
    }
  }

  _updateCar(p, dt) {
    if (p.falling) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vz -= 760 * dt; p.z += p.vz * dt; p.angle += 6.5 * dt;
      if (p.z < -210) {
        p.alive = false;
        this._burst(p.x, p.y, p.livery.primary, 22, 240, 0.55);
        this.fx.shockwave(p.x, p.y, p.livery.primary, 65, 0.35);
        audio.explosion();
        this._syncPlayerStatus(p, "death");
      }
      return;
    }

    if (p.padCooldown > 0) p.padCooldown -= dt;
    if (p.rampCooldown > 0) p.rampCooldown -= dt;
    if (p.shieldTimer > 0) p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);

    const pressedItem = p.wantItem || (p.in.item && !p.prevIn.item);
    p.wantItem = false;
    if (pressedItem && p.item && !p.finished) this._useItem(p);

    const wasAirborne = p.z > 1;
    if (p.z > 0 || p.vz > 0) {
      p.z += p.vz * dt; p.vz -= JUMP_GRAVITY * dt;
      if (this.phase === "playing") p.stats.airTime += dt;
      if (p.z <= 0) {
        p.z = 0; p.vz = 0;
        if (wasAirborne) {
          audio.land(); this.fx.shake(2.5);
          this._burst(p.x, p.y, "#dce8ff", 8, 120, 0.25);
          p.vx += Math.cos(p.angle) * 55; p.vy += Math.sin(p.angle) * 55;
        }
      }
    }
    const airborne = p.z > 1;

    if (p.spinTimer > 0) {
      p.spinTimer = Math.max(0, p.spinTimer - dt);
      p.spinAngle += 14 * dt;
      p.vx *= Math.pow(0.28, dt); p.vy *= Math.pow(0.28, dt);
      p.drifting = false; p.driftTime = 0; p.driftTier = 0;
    } else {
      p.spinAngle = 0;
      let steer = 0;
      const throttle = p.in.brake ? -0.35 : 1.0;

      if (p.in.mode === "stick") {
        if (Math.hypot(p.in.sx, p.in.sy) > 0.18) {
          steer = clamp(normAngle(Math.atan2(p.in.sy, p.in.sx) - p.angle) * 2.5, -1, 1);
        }
      } else {
        steer = p.in.steer;
      }

      const speed = Math.hypot(p.vx, p.vy);
      const surface = (this.mode !== "bumper" && p.trackInfo) ? p.trackInfo.surface : "asphalt";
      const isIce = surface === "ice", isDirt = surface === "dirt", isShoulder = surface === "shoulder";

      if (!airborne && p.in.drift && speed > 155) {
        if (!p.drifting && Math.abs(steer) > 0.18) {
          p.drifting = true; p.driftDir = Math.sign(steer); p.driftTime = 0; p.driftTier = 0;
        }
      } else if (p.drifting) {
        if (p.driftTier > 0) {
          const powers = [0, 165, 240, 330], durs = [0, 0.55, 0.88, 1.25], colors = ["", "#00e5ff", "#ffbe0b", "#ff4db8"];
          const tier = p.driftTier;
          this._applyBoost(p, powers[tier], durs[tier], colors[tier]);
          if (tier === 3) { p.stats.ultraDrifts++; this.fx.callout(p.x, p.y - 24, "ULTRA DRIFT!", "#ff4db8", 1.15); }
          else if (tier === 2) this.fx.callout(p.x, p.y - 22, "SUPER BOOST!", "#ffbe0b", 0.95);
        }
        p.drifting = false; p.driftDir = 0; p.driftTime = 0; p.driftTier = 0;
      }

      let turnInput = steer;
      if (p.drifting) {
        turnInput = p.driftDir * 0.85 + steer * 0.55;
        p.driftTime += dt;
        if (this.phase === "playing") p.stats.driftDist += speed * dt;
        const prevTier = p.driftTier;
        if (p.driftTime >= 1.6) p.driftTier = 3;
        else if (p.driftTime >= 0.95) p.driftTier = 2;
        else if (p.driftTime >= 0.4) p.driftTier = 1;
        if (p.driftTier > prevTier) {
          audio.driftTier(p.driftTier);
          this._burst(p.x, p.y, p.driftTier === 3 ? "#ff4db8" : p.driftTier === 2 ? "#ffbe0b" : "#00e5ff", 10, 180, 0.3);
          this._syncPlayerStatus(p, "driftTier");
        }
      }

      const speedTurnFactor = clamp(speed / 95, 0.35, 1.0);
      if (!airborne) p.angle = normAngle(p.angle + turnInput * (p.drifting ? DRIFT_TURN_RATE : TURN_RATE) * speedTurnFactor * dt);
      else p.angle = normAngle(p.angle + steer * 1.1 * dt);

      p.visualSlip += ((p.drifting ? p.driftDir * 0.44 : 0) - p.visualSlip) * Math.min(1, dt * 11);

      const fx = Math.cos(p.angle), fy = Math.sin(p.angle), rx = -fy, ry = fx;
      let vFwd = p.vx * fx + p.vy * fy, vLat = p.vx * rx + p.vy * ry;
      const baseMax = (this.mode === "bumper" ? SUMO_TOP_SPEED : BASE_TOP_SPEED)
        * (isShoulder && p.boostTimer <= 0 ? 0.78 : 1.0) * (p.drafting ? 1.13 : 1.0);
      const maxSpeed = baseMax + (p.boostTimer > 0 ? p.boostPower : 0);

      if (!airborne) {
        if (throttle > 0) vFwd = Math.min(maxSpeed, vFwd + (p.boostTimer > 0 ? ACCEL * 2.2 : ACCEL) * throttle * dt);
        else vFwd = Math.max(-130, vFwd - BRAKE_DECEL * dt);
        if (vFwd > maxSpeed) vFwd = Math.max(maxSpeed, vFwd - 340 * dt);
        const latGrip = p.drifting ? (isIce ? 2.0 : 3.2) : isIce ? 2.9 : isDirt ? 6.2 : 9.8;
        vLat *= Math.exp(-latGrip * dt);
      }

      p.vx = fx * vFwd + rx * vLat;
      p.vy = fy * vFwd + ry * vLat;
      const curSpeed = Math.hypot(p.vx, p.vy);
      if (curSpeed > p.stats.topSpeed) p.stats.topSpeed = curSpeed;
    }

    p.x += p.vx * dt; p.y += p.vy * dt;
    if (this.mode === "bumper") this._constrainSumo(p);
    else this._constrainTrack(p);

    if (!airborne) {
      const pads = this.mode === "bumper" ? SUMO_ARENA.boostPads : this.track.boostPads;
      if (p.padCooldown <= 0) {
        for (const pad of pads) {
          if (Math.hypot(p.x - pad.x, p.y - pad.y) < pad.radius + 8) {
            p.padCooldown = 0.45;
            this._applyBoost(p, 250, 0.85, "#00f0ff");
            p.vx += pad.tx * 95; p.vy += pad.ty * 95;
            break;
          }
        }
      }
      if (this.mode !== "bumper" && p.rampCooldown <= 0) {
        for (const ramp of this.track.jumpRamps) {
          if (Math.hypot(p.x - ramp.x, p.y - ramp.y) < ramp.radius + 6) {
            p.rampCooldown = 0.8; p.vz = 335; p.z = 2; p.drifting = false;
            p.vx += ramp.tx * 90; p.vy += ramp.ty * 90;
            audio.jumpRamp();
            this.fx.shockwave(ramp.x, ramp.y, "#ffbe0b", 42, 0.3);
            this._burst(p.x, p.y, "#ffbe0b", 10, 170, 0.3);
            this._syncPlayerStatus(p, "jump");
            break;
          }
        }
      }
    }

    const drawAngle = p.angle + p.visualSlip + p.spinAngle;
    const cosA = Math.cos(drawAngle), sinA = Math.sin(drawAngle);
    const backX = p.x - cosA * 12, backY = p.y - sinA * 12;
    const wheelL = { x: backX - sinA * 7.5, y: backY + cosA * 7.5 };
    const wheelR = { x: backX + sinA * 7.5, y: backY - cosA * 7.5 };

    const leaveSkids = !airborne && (p.drifting || p.spinTimer > 0);
    if (leaveSkids && p.prevWheelL && Math.hypot(wheelL.x - p.prevWheelL.x, wheelL.y - p.prevWheelL.y) < 40) {
      const skidColor = p.driftTier === 3 ? "rgba(255, 77, 184, 0.48)"
        : p.driftTier === 2 ? "rgba(255, 190, 11, 0.42)"
        : p.driftTier === 1 ? "rgba(0, 229, 255, 0.38)" : "rgba(10, 12, 20, 0.34)";
      this.pendingSkids.push(
        { x1: p.prevWheelL.x, y1: p.prevWheelL.y, x2: wheelL.x, y2: wheelL.y, color: skidColor, width: 3.4 },
        { x1: p.prevWheelR.x, y1: p.prevWheelR.y, x2: wheelR.x, y2: wheelR.y, color: skidColor, width: 3.4 }
      );
    }
    p.prevWheelL = leaveSkids ? wheelL : null;
    p.prevWheelR = leaveSkids ? wheelR : null;

    if (!airborne && p.drifting && Math.random() < dt * 42) {
      const col = p.driftTier === 3 ? "#ff4db8" : p.driftTier === 2 ? "#ffbe0b" : p.driftTier === 1 ? "#00e5ff" : "#cfd8f0";
      const w = Math.random() < 0.5 ? wheelL : wheelR;
      this.fx.addParticle({ x: w.x, y: w.y, vx: -p.vx * 0.25 + (Math.random() - 0.5) * 90, vy: -p.vy * 0.25 + (Math.random() - 0.5) * 90, size: p.driftTier > 0 ? 3.5 : 2.5, color: col, life: 0.26, maxLife: 0.26, drag: 0.25 });
    }
    if (p.boostTimer > 0 && Math.random() < dt * 55) {
      this.fx.addParticle({ x: backX + (Math.random() - 0.5) * 6, y: backY + (Math.random() - 0.5) * 6, vx: -cosA * 140 + (Math.random() - 0.5) * 50, vy: -sinA * 140 + (Math.random() - 0.5) * 50, size: 4.5 + Math.random() * 2.5, color: Math.random() < 0.45 ? "#ffffff" : p.boostColor, life: 0.22, maxLife: 0.22, drag: 0.25 });
    }
    if (!airborne && p.trackInfo && (p.trackInfo.surface === "dirt" || p.trackInfo.surface === "shoulder") && Math.hypot(p.vx, p.vy) > 150 && Math.random() < dt * 24) {
      this.fx.addParticle({ x: backX + (Math.random() - 0.5) * 10, y: backY + (Math.random() - 0.5) * 10, vx: -p.vx * 0.15 + (Math.random() - 0.5) * 45, vy: -p.vy * 0.15 + (Math.random() - 0.5) * 45, size: 4 + Math.random() * 3, color: "rgba(218, 152, 102, 0.55)", life: 0.34, maxLife: 0.34, drag: 0.25 });
    }

    p.prevIn = { drift: p.in.drift, item: p.in.item };
  }

  _applyBoost(p, power, duration, color = "#00e5ff") {
    p.boostPower = Math.max(p.boostPower, power);
    p.boostTimer = Math.max(p.boostTimer, duration);
    p.boostColor = color; p.stats.boosts++;
    audio.boost(power / 200);
    this.fx.shake(power > 260 ? 5.5 : 3);
    this.fx.shockwave(p.x, p.y, color, power > 260 ? 55 : 36, 0.28);
    this._syncPlayerStatus(p, "boost");
  }

  _constrainTrack(p) {
    const q = queryTrack(this.track, p.x, p.y, p.trackInfo ? p.trackInfo.sampleIdx : -1);
    p.trackInfo = q;

    if (q.dist > q.barrierDist) {
      const sign = Math.sign(q.signedDist) || 1;
      p.x = q.cx + q.nx * sign * q.barrierDist;
      p.y = q.cy + q.ny * sign * q.barrierDist;
      const outVel = (p.vx * q.nx + p.vy * q.ny) * sign;
      if (outVel > 0) {
        p.vx -= q.nx * sign * outVel * 1.35; p.vy -= q.ny * sign * outVel * 1.35;
        p.vx *= 0.92; p.vy *= 0.92;
        if (outVel > 95) { audio.bump(false); this._burst(p.x, p.y, this.track.theme.accent, 6, 150, 0.22); }
      }
    }

    const ds = wrapDelta01(q.s - p.lastS);
    p.lastS = q.s;
    p.totalProgress += ds;

    if (this.phase === "playing" && !p.finished) {
      const newLap = Math.floor(p.totalProgress) + 1;
      if (newLap > p.lap) {
        const lapDur = this.raceTime - p.lapStartTime;
        if (p.lap >= 1 && lapDur > 4 && lapDur < p.bestLap) p.bestLap = lapDur;
        p.lapStartTime = this.raceTime;
        p.lap = newLap;

        if (this.mode === "grand_prix") {
          if (p.lap > this.totalLaps) {
            p.finished = true; p.finishTime = this.raceTime;
            const finishedCount = [...this.players.values()].filter((c) => c.finished).length;
            p.finishRank = finishedCount;
            audio.finishFanfare();
            this.fx.shockwave(p.x, p.y, "#ffd43b", 90, 0.5);
            this._burst(p.x, p.y, "#ffd43b", 26, 280, 0.6);
            this.fx.callout(p.x, p.y - 28, finishedCount === 1 ? "🏆 WINNER!" : `#${finishedCount} FINISH!`, "#ffd43b", finishedCount === 1 ? 1.5 : 1.15);
            if (finishedCount === 1) {
              this.finishCountdown = 10; this.matchWinner = p; this.roundWinner = p;
              this.roundBanner = `${p.name} WINS THE GRAND PRIX!`;
            }
            this._syncPlayerStatus(p, "lap");
          } else {
            const isFinal = p.lap === this.totalLaps;
            audio.lapComplete(isFinal);
            if (isFinal) { audio.setMusicMode("final"); this.fx.callout(p.x, p.y - 26, "FINAL LAP!", "#ffbe0b", 1.3); }
            else this.fx.callout(p.x, p.y - 22, `LAP ${p.lap}/${this.totalLaps}`, "#00e5ff", 1.0);
            this._syncPlayerStatus(p, "lap");
          }
        }
      }
    }
  }

  _constrainSumo(p) {
    if (Math.hypot(p.x - SUMO_ARENA.cx, p.y - SUMO_ARENA.cy) > this.sumoRadius + 8 && p.z <= 2) {
      p.falling = true; p.vz = -40; p.drifting = false;
      audio.fallOff(); this.fx.shake(8);
      if (p.lastHitBy != null && this.worldTime - p.lastHitTime < 2.6) {
        const attacker = this.players.get(p.lastHitBy);
        if (attacker && attacker.id !== p.id) {
          attacker.stats.ringOuts++;
          this.fx.callout(p.x, p.y - 22, `RING OUT BY ${attacker.name}!`, attacker.livery.primary, 1.2);
          this._syncPlayerStatus(attacker, "hit");
          return;
        }
      }
      this.fx.callout(p.x, p.y - 22, "RING OUT!", "#ff4d5a", 1.15);
    }
  }

  _resolveCarCollisions() {
    const cars = [...this.players.values()].filter((c) => c.alive && !c.falling);
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (Math.abs(a.z - b.z) > 18) continue;
        const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
        if (dist <= 0.001 || dist >= CAR_RADIUS * 2) continue;

        const nx = dx / dist, ny = dy / dist, overlap = CAR_RADIUS * 2 - dist;
        a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;

        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn > 0) continue;

        const aTurbo = a.boostTimer > 0 || a.shieldTimer > 0;
        const bTurbo = b.boostTimer > 0 || b.shieldTimer > 0;
        const isSumo = this.mode === "bumper";
        const baseImp = -(1 + (isSumo ? 1.25 : 0.72)) * vn * 0.5;
        let impA = baseImp, impB = baseImp, heavy = false;

        if (aTurbo && !bTurbo) { impB += isSumo ? 340 : 120; impA *= 0.35; heavy = true; b.lastHitBy = a.id; b.lastHitTime = this.worldTime; a.stats.hitsLanded++; }
        else if (bTurbo && !aTurbo) { impA += isSumo ? 340 : 120; impB *= 0.35; heavy = true; a.lastHitBy = b.id; a.lastHitTime = this.worldTime; b.stats.hitsLanded++; }
        else {
          a.lastHitBy = b.id; a.lastHitTime = this.worldTime;
          b.lastHitBy = a.id; b.lastHitTime = this.worldTime;
          if (isSumo && Math.abs(vn) > 180) { impA += 110; impB += 110; heavy = true; }
        }

        a.vx -= nx * impA; a.vy -= ny * impA;
        b.vx += nx * impB; b.vy += ny * impB;

        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (heavy || Math.abs(vn) > 120) {
          audio.bump(heavy);
          this._burst(mx, my, heavy ? "#ffd43b" : "#ffffff", heavy ? 14 : 7, heavy ? 260 : 150, 0.3);
          if (heavy) {
            this.fx.freeze(0.045); this.fx.shake(7);
            this.fx.shockwave(mx, my, "#ffd43b", 55, 0.3);
            if (isSumo) this.fx.callout(mx, my - 20, "SMASH!", "#ffd43b", 1.15);
            this._syncPlayerStatus(a, "bump"); this._syncPlayerStatus(b, "bump");
          }
        }
      }
    }
  }

  _updateSlipstream() {
    const cars = [...this.players.values()].filter((c) => c.alive && c.z <= 2);
    for (const a of cars) {
      a.drafting = false;
      if (Math.hypot(a.vx, a.vy) < 240) continue;
      const fx = Math.cos(a.angle), fy = Math.sin(a.angle);
      for (const b of cars) {
        if (a === b) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 28 && d < 145 && (dx * fx + dy * fy) / d > 0.91) { a.drafting = true; break; }
      }
    }
  }

  _updateItems(dt) {
    for (const orb of this.itemOrbs) {
      if (orb.respawn > 0) { orb.respawn -= dt; continue; }
      if (this.mode === "bumper" && Math.hypot(orb.x - SUMO_ARENA.cx, orb.y - SUMO_ARENA.cy) > this.sumoRadius - 24) continue;
      for (const p of this.players.values()) {
        if (!p.alive || p.falling || p.finished || p.item) continue;
        if (Math.hypot(p.x - orb.x, p.y - orb.y) < 26) {
          orb.respawn = 5.5; p.item = this._rollItemFor(p);
          audio.itemPickup();
          const info = ITEMS[p.item];
          this.fx.shockwave(orb.x, orb.y, info.color, 44, 0.32);
          this._burst(orb.x, orb.y, info.color, 12, 180, 0.35);
          this._syncPlayerStatus(p, "pickup");
          break;
        }
      }
    }
  }

  _rollItemFor(p) {
    if (this.mode === "bumper") return ["nitro", "emp", "missile", "shield", "oil"][Math.floor(Math.random() * 5)];
    if (p.rank === 1) return ["oil", "shield", "emp", "nitro"][Math.floor(Math.random() * 4)];
    if (p.rank >= Math.max(3, this.players.size - 1)) return ["nitro", "nitro", "missile", "missile", "emp"][Math.floor(Math.random() * 5)];
    return ["nitro", "missile", "emp", "oil", "shield"][Math.floor(Math.random() * 5)];
  }

  _useItem(p) {
    const item = p.item;
    p.item = null; p.stats.itemsUsed++;

    if (item === "nitro") {
      this._applyBoost(p, 325, 1.25, "#00f0ff");
      this.fx.callout(p.x, p.y - 24, "⚡ NITRO!", "#00f0ff", 1.1);
    } else if (item === "shield") {
      p.shieldTimer = 7.0; audio.shieldUp();
      this.fx.shockwave(p.x, p.y, "#2ee58d", 52, 0.35);
      this.fx.callout(p.x, p.y - 24, "🛡️ SHIELD!", "#2ee58d", 1.0);
    } else if (item === "oil") {
      audio.oilDrop();
      this.oils.push({ x: p.x - Math.cos(p.angle) * 28, y: p.y - Math.sin(p.angle) * 28, owner: p.id, age: 0, life: 14, r: 22 });
    } else if (item === "emp") {
      audio.empBlast(); this.fx.shake(9);
      this.fx.shockwave(p.x, p.y, "#c76dff", 160, 0.42);
      this.fx.shockwave(p.x, p.y, "#ffffff", 110, 0.3);
      this._burst(p.x, p.y, "#c76dff", 20, 280, 0.45);
      this.fx.callout(p.x, p.y - 26, "💠 EMP BLAST!", "#c76dff", 1.15);
      this.missiles = this.missiles.filter((m) => Math.hypot(m.x - p.x, m.y - p.y) > 165);

      for (const other of this.players.values()) {
        if (other.id === p.id || !other.alive || other.falling) continue;
        const dx = other.x - p.x, dy = other.y - p.y, d = Math.hypot(dx, dy);
        if (d < 160 && d > 1) {
          if (other.shieldTimer > 0) { other.shieldTimer = 0; this.fx.callout(other.x, other.y - 20, "BLOCKED!", "#2ee58d", 0.95); continue; }
          const push = this.mode === "bumper" ? 410 : 210;
          other.vx += (dx / d) * push; other.vy += (dy / d) * push;
          other.vz = Math.max(other.vz, 175); other.z = Math.max(other.z, 2);
          other.spinTimer = Math.max(other.spinTimer, 0.6);
          other.lastHitBy = p.id; other.lastHitTime = this.worldTime;
          p.stats.hitsLanded++; this._syncPlayerStatus(other, "bump");
        }
      }
    } else if (item === "missile") {
      audio.missileLaunch();
      let target = null;
      if (this.mode === "bumper") {
        let bestD = Infinity;
        for (const other of this.players.values()) {
          if (other.id === p.id || !other.alive || other.falling) continue;
          const d = Math.hypot(other.x - p.x, other.y - p.y);
          if (d < bestD) { bestD = d; target = other.id; }
        }
      } else {
        const sorted = [...this.players.values()].filter((c) => c.alive && !c.finished).sort((a, b) => a.rank - b.rank);
        const myIdx = sorted.findIndex((c) => c.id === p.id);
        if (myIdx > 0) target = sorted[myIdx - 1].id;
        else if (sorted.length > 1) target = sorted[1].id;
      }
      this.missiles.push({ x: p.x + Math.cos(p.angle) * 20, y: p.y + Math.sin(p.angle) * 20, angle: p.angle, speed: 620, owner: p.id, target, age: 0, life: 3.4 });
    }
    this._syncPlayerStatus(p, "item");
  }

  _updateMissiles(dt) {
    const dead = new Set();
    for (const m of this.missiles) {
      m.age += dt; m.life -= dt;
      if (m.life <= 0) { dead.add(m); continue; }
      const tgt = m.target != null ? this.players.get(m.target) : null;
      if (tgt && tgt.alive && !tgt.falling) {
        m.angle = normAngle(m.angle + clamp(normAngle(Math.atan2(tgt.y - m.y, tgt.x - m.x) - m.angle), -5.2 * dt, 5.2 * dt));
      }
      m.x += Math.cos(m.angle) * m.speed * dt; m.y += Math.sin(m.angle) * m.speed * dt;
      if (Math.random() < dt * 60) {
        this.fx.addParticle({ x: m.x, y: m.y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, size: 4, color: Math.random() < 0.5 ? "#ff6b1a" : "#ffe28a", life: 0.28, maxLife: 0.28, drag: 0.25 });
      }
      for (const p of this.players.values()) {
        if (!p.alive || p.falling || p.z > 24 || (p.id === m.owner && m.age < 0.3)) continue;
        if (Math.hypot(p.x - m.x, p.y - m.y) < 22) {
          dead.add(m); audio.explosion(); this.fx.shake(10);
          this.fx.shockwave(m.x, m.y, "#ff4d5a", 72, 0.38);
          this._burst(m.x, m.y, "#ff6b1a", 22, 290, 0.45);
          this.pendingSkids.push({ scorch: true, x: m.x, y: m.y, r: 22 });
          if (p.shieldTimer > 0) { p.shieldTimer = 0; this.fx.callout(p.x, p.y - 22, "SHIELD BLOCK!", "#2ee58d", 1.05); }
          else {
            p.spinTimer = 0.85; p.vz = 240; p.z = 2;
            p.vx += Math.cos(m.angle) * (this.mode === "bumper" ? 360 : 120);
            p.vy += Math.sin(m.angle) * (this.mode === "bumper" ? 360 : 120);
            p.lastHitBy = m.owner; p.lastHitTime = this.worldTime;
            const owner = this.players.get(m.owner);
            if (owner && owner.id !== p.id) owner.stats.hitsLanded++;
            this.fx.callout(p.x, p.y - 24, "DIRECT HIT!", "#ff4d5a", 1.15);
            this._syncPlayerStatus(p, "death");
          }
          break;
        }
      }
    }
    if (dead.size > 0) this.missiles = this.missiles.filter((m) => !dead.has(m));
  }

  _updateOils(dt) {
    for (const o of this.oils) {
      o.age += dt; o.life -= dt;
      if (o.age < 0.25) continue;
      for (const p of this.players.values()) {
        if (!p.alive || p.falling || p.z > 8 || p.spinTimer > 0) continue;
        if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + 8) {
          if (p.shieldTimer > 0) { p.shieldTimer = 0; o.life = 0; this.fx.callout(p.x, p.y - 20, "SHIELDED!", "#2ee58d", 0.9); }
          else {
            p.spinTimer = 0.78; p.vx *= 0.55; p.vy *= 0.55; o.life = 0;
            audio.spinOut(); this._burst(o.x, o.y, "#ffbe0b", 10, 140, 0.35);
            this.fx.callout(p.x, p.y - 22, "SLIPPED!", "#ffbe0b", 1.0);
            this._syncPlayerStatus(p, "bump");
          }
          break;
        }
      }
    }
    this.oils = this.oils.filter((o) => o.life > 0);
  }

  _updateRankings() {
    const list = [...this.players.values()];
    if (this.mode === "bumper") {
      list.sort((a, b) => b.score - a.score || (b.alive ? 1 : 0) - (a.alive ? 1 : 0) || b.stats.ringOuts - a.stats.ringOuts);
    } else if (this.mode === "knockout") {
      list.sort((a, b) => {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (!a.alive && !b.alive) return this.knockoutOrder.indexOf(b.id) - this.knockoutOrder.indexOf(a.id);
        return b.totalProgress - a.totalProgress;
      });
    } else {
      list.sort((a, b) => {
        if (a.finished && b.finished) return a.finishRank - b.finishRank;
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        return b.totalProgress - a.totalProgress;
      });
    }
    list.forEach((p, idx) => { p.rank = idx + 1; });
  }

  _updateModeRules(dt) {
    if (this.mode === "grand_prix") {
      const allFinished = [...this.players.values()].every((p) => p.finished);
      if (this.finishCountdown > 0) this.finishCountdown -= dt;
      if (allFinished || (this.finishCountdown <= 0 && this.finishCountdown > -0.5)) this._enterMatchEnd();
    } else if (this.mode === "knockout") {
      const alive = [...this.players.values()].filter((p) => p.alive).sort((a, b) => b.totalProgress - a.totalProgress);
      if (alive.length <= 1) {
        this.matchWinner = alive[0] || null; this.roundWinner = this.matchWinner;
        this.roundBanner = this.matchWinner ? `${this.matchWinner.name} SURVIVES!` : "KNOCKOUT COMPLETE!";
        audio.finishFanfare(); this.phase = "round_end"; this.phaseTimer = 2.4;
        this.callbacks.onPhaseChange?.("round_end"); return;
      }
      if (alive.length === 2) audio.setMusicMode("final");
      this.knockoutTimer -= dt;
      const ceilSec = Math.ceil(this.knockoutTimer);
      if (ceilSec <= 3 && ceilSec >= 1 && ceilSec !== this.lastWarnSec) { this.lastWarnSec = ceilSec; audio.knockoutWarn(); }
      if (this.knockoutTimer <= 0) {
        const victim = alive[alive.length - 1];
        victim.alive = false; this.knockoutOrder.push(victim.id);
        audio.explosion(); this.fx.freeze(0.08); this.fx.shake(14); this.fx.flash("#ff2e55", 0.25);
        this.fx.shockwave(victim.x, victim.y, "#ff2e55", 110, 0.55);
        this._burst(victim.x, victim.y, victim.livery.primary, 30, 340, 0.65);
        this.pendingSkids.push({ scorch: true, x: victim.x, y: victim.y, r: 30 });
        this.fx.callout(victim.x, victim.y - 24, `${victim.name} KNOCKED OUT!`, "#ff4d5a", 1.35);
        this._syncPlayerStatus(victim, "death");
        this.knockoutTimer = 10; this.lastWarnSec = 99;
      }
    } else if (this.mode === "bumper") {
      if (this.sumoShrinkDelay > 0) this.sumoShrinkDelay -= dt;
      else if (this.sumoRadius > SUMO_ARENA.minRadius) {
        this.sumoRadius = Math.max(SUMO_ARENA.minRadius, this.sumoRadius - 10.5 * dt);
        if (this.sumoRadius < 175) audio.setMusicMode("final");
        if (Math.random() < dt * 24) {
          const ang = Math.random() * Math.PI * 2;
          this.fx.addParticle({ x: SUMO_ARENA.cx + Math.cos(ang) * this.sumoRadius, y: SUMO_ARENA.cy + Math.sin(ang) * this.sumoRadius, vx: Math.cos(ang) * 40, vy: Math.sin(ang) * 40 + 40, size: 5, color: "#ff4d5a", life: 0.45, maxLife: 0.45, shape: "rect", drag: 0.25 });
        }
      }
      const standing = [...this.players.values()].filter((p) => p.alive && !p.falling);
      if (this.players.size > 1 && standing.length <= 1) {
        const winner = standing[0] || null;
        this.roundWinner = winner;
        if (winner) {
          winner.score++; this.roundBanner = `${winner.name} RULES THE RING!`;
          audio.finishFanfare();
          if (winner.score >= this.targetSumoWins) this.matchWinner = winner;
        } else this.roundBanner = "DOUBLE RING OUT!";
        this.phase = "round_end"; this.phaseTimer = 2.4;
        this.callbacks.onPhaseChange?.("round_end"); this.callbacks.onHudChange?.();
      }
    }
  }

  _enterMatchEnd() {
    this._updateRankings();
    if (!this.matchWinner) this.matchWinner = [...this.players.values()].sort((a, b) => a.rank - b.rank)[0] || null;
    this.phase = "match_end"; this.awards = this._computeAwards();
    audio.finishFanfare(); audio.setMusicMode("lobby");
    this._broadcastMeta(); this.callbacks.onPhaseChange?.("match_end");
  }

  _computeAwards() {
    const list = [...this.players.values()], awards = [];
    const pick = (title, icon, fn, fmt, minVal = 1) => {
      let best = null, bestV = -Infinity;
      for (const p of list) { const v = fn(p); if (v >= minVal && v > bestV) { bestV = v; best = p; } }
      if (best) awards.push({ title, icon, player: best, detail: fmt(bestV) });
    };
    pick("Drift King", "💨", (p) => Math.round(p.stats.driftDist / 10), (v) => `${v}m powerslid`, 30);
    pick("Speed Demon", "⚡", (p) => Math.round(p.stats.topSpeed * 0.42), (v) => `${v} km/h peak`, 120);
    pick("Wrecking Ball", "💥", (p) => p.stats.ringOuts + p.stats.hitsLanded, (v) => `${v} rival smashes`);
    pick("Ultra Overdriver", "🔥", (p) => p.stats.ultraDrifts, (v) => `${v} Tier-3 drifts`);
    pick("Fastest Lap", "⏱️", (p) => (p.bestLap < 999 ? -p.bestLap : -9999), (v) => `${(-v).toFixed(2)}s lap`, -999);
    pick("Sky Pilot", "✈️", (p) => Number(p.stats.airTime.toFixed(1)), (v) => `${v}s airtime`, 1.0);
    return awards.slice(0, 4);
  }

  _initAmbient() {
    this.ambient = Array.from({ length: 40 }, () => ({
      x: Math.random() * WORLD_W, y: Math.random() * WORLD_H,
      size: 2 + Math.random() * 3, speed: 14 + Math.random() * 30,
      phase: Math.random() * Math.PI * 2, alpha: 0.2 + Math.random() * 0.45,
    }));
  }

  _updateAmbient(dt) {
    const kind = this.mode === "bumper" ? "clouds" : this.track.theme.ambient;
    for (const a of this.ambient) {
      if (kind === "snow") {
        a.y = (a.y + a.speed * dt) % WORLD_H;
        a.x = (a.x + Math.sin(this.worldTime * 1.4 + a.phase) * 18 * dt + WORLD_W) % WORLD_W;
      } else if (kind === "clouds") a.x = (a.x + a.speed * 0.7 * dt) % WORLD_W;
      else a.y = (a.y - a.speed * 0.5 * dt + WORLD_H) % WORLD_H;
    }
  }
}
