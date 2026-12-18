// 120Hz fixed-timestep simulation engine for Bento Blades

import {
  WORLD_W, WORLD_H, TABLE, PLAYER_R, BLADE_R, MAX_POWERS,
  PALETTES, FOOD_CHARS, POWERUPS, POWERUP_MAP, GAME_MODES, BOT_NAMES,
} from "../shared/constants.js";
import { ARENAS } from "./arenas.js";
import { computeBotInput } from "./ai.js";
import { audio as defaultAudio } from "./audio.js";
import { FxManager } from "/shared/fx.js";
import { clamp, normAngle, approach } from "/shared/math.js";
import { nextFreeSlot, nextFreeIndex, findVipId, sanitizeName } from "/shared/roster.js";

export const STEP = 1 / 120;
export const KB_PLAYER_ID = "host-kb";

const MOVE_SPEED = 305;
const DUMPLING_SPEED_MULT = 0.87;
const DASH_SPEED = 780;
const DASH_DUR = 0.165;
const DASH_CD = 1.15;
const GHOST_DASH_CD = 0.82;
const SLASH_DUR = 0.135;
const SLASH_CD = 0.25;
const SLASH_RANGE = 62;
const CHARGE_THRESHOLD = 0.15;
const CHARGE_FULL = 0.52;
const DUMPLING_TARGET = 35;
const DUMPLING_TIME = 90;
const BRAWL_SUDDEN_DEATH = 34;

function circleRectPush(cx, cy, r, rect) {
  const nx = clamp(cx, rect.x, rect.x + rect.w);
  const ny = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - nx;
  const dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 0.0001) {
    const d = Math.sqrt(d2);
    const pen = r - d;
    return { x: (dx / d) * pen, y: (dy / d) * pen, nx: dx / d, ny: dy / d };
  }
  // Center is inside rect — push out along shallowest axis
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: -(left + r), y: 0, nx: -1, ny: 0 };
  if (m === right) return { x: right + r, y: 0, nx: 1, ny: 0 };
  if (m === top) return { x: 0, y: -(top + r), nx: 0, ny: -1 };
  return { x: 0, y: bottom + r, nx: 0, ny: 1 };
}

function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export class BentoEngine {
  constructor({
    audio = defaultAudio,
    onSendPlayer = () => {},
    onBroadcast = () => {},
    onPhaseChange = () => {},
    onRosterChange = () => {},
    onHudChange = () => {},
  } = {}) {
    this.audio = audio;
    this.onSendPlayer = onSendPlayer;
    this.onBroadcast = onBroadcast;
    this.onPhaseChange = onPhaseChange;
    this.onRosterChange = onRosterChange;
    this.onHudChange = onHudChange;

    this.fx = new FxManager(WORLD_W, WORLD_H, { wrapX: false });
    this.players = new Map();
    this.botCounter = 1;

    this.mode = "brawl"; // "brawl" | "dumpling" | "coop"
    this.arenaMode = "rotate"; // "rotate" | 0..4
    this.arenaIdx = 0;
    this.arena = ARENAS[0];

    this.phase = "lobby"; // "lobby" | "countdown" | "playing" | "round_end" | "match_end"
    this.paused = false;
    this.worldTime = 0;
    this.phaseTimer = 0;
    this.roundNum = 1;
    this.roundTime = 0;
    this.matchTime = 0;
    this.targetScore = 10;
    this.suddenDeathInset = 0;

    // Arena dynamic states
    this.hibachiTimer = 0;
    this.hibachiState = "cool"; // "cool" | "warn" | "hot"
    this.gatesOpen = true;
    this.gateLerp = 1; // 1 = open, 0 = closed
    this.switchCooldown = 0;
    this.bumperHits = [];
    this.ventActive = false;

    // World entities
    this.blades = [];
    this.crates = [];
    this.firePatches = [];
    this.decoys = [];
    this.slicedHalves = [];
    this.avocadoPits = [];
    this.splatters = [];
    this.afterimages = [];
    this.slashArcs = [];
    this.nextBladeId = 1;
    this.crateTimer = 3.5;

    // Golden Dumpling mode state
    this.dumpling = null;

    // Co-Op Chef's Rush state
    this.wave = 1;
    this.maxWaves = 5;
    this.waveBannerTimer = 0;
    this.enemies = [];
    this.enemyShots = [];
    this.telegraphs = [];
    this.boss = null;
    this.coopVictory = false;
    this.nextEnemyId = 1;

    // Results
    this.roundBanner = "";
    this.roundBannerColor = "#ffc83d";
    this.matchWinner = null;
    this.awards = [];

    this._loadArena(0, true);
  }

  // --- Roster & Lobby Management ---

  getVipId() {
    return findVipId(this.players);
  }

  addPlayer(id, { isBot = false, isKeyboard = false, name = null } = {}) {
    if (this.players.has(id)) return this.players.get(id);
    if (this.players.size >= 8) {
      // If a real human joins a full room with bots, free a bot slot!
      if (!isBot) {
        const bot = [...this.players.values()].reverse().find((p) => p.isBot);
        if (bot) this.players.delete(bot.id);
        else return null;
      } else {
        return null;
      }
    }

    const slot = nextFreeSlot(this.players);
    const colorIdx = nextFreeIndex(this.players, "colorIdx", PALETTES.length, slot % PALETTES.length);
    const charIdx = nextFreeIndex(this.players, "charIdx", FOOD_CHARS.length, slot % FOOD_CHARS.length);
    const defaultName = isBot
      ? BOT_NAMES[(this.botCounter++ - 1) % BOT_NAMES.length]
      : isKeyboard
        ? "CHEF KB"
        : FOOD_CHARS[charIdx].short;

    const p = {
      id,
      slot,
      isBot,
      isKeyboard,
      connected: true,
      ready: isBot || isKeyboard,
      name: name || defaultName,
      colorIdx,
      charIdx,
      palette: PALETTES[colorIdx],
      food: FOOD_CHARS[charIdx],
      score: 0,
      stats: this._freshStats(),
      // Live physics state
      x: TABLE.cx,
      y: TABLE.cy,
      vx: 0,
      vy: 0,
      facing: 0,
      alive: true,
      respawnTimer: 0,
      needsRevive: false,
      reviveProg: 0,
      sosTimer: 0,
      invuln: 0.8,
      frozenTimer: 0,
      burnTimer: 0,
      portalCd: 0,
      // Combat state
      bladesHeld: 1,
      maxBlades: 1,
      powers: [],
      charging: false,
      chargeTime: 0,
      curveSign: 1,
      slashTimer: 0,
      slashCooldown: 0,
      slashAngle: 0,
      slashHitIds: new Set(),
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      // Visual polish
      walkPhase: 0,
      squash: 1,
      blinkTimer: 1.5 + Math.random() * 3,
      sweat: false,
      streak: 0,
      // Buffered input
      inp: { sx: 0, sy: 0, act: false, dash: false, actTap: false, actTapTimer: 0, actRel: false, dashBuf: 0 },
      pendingHaptic: null,
      ai: null,
    };

    this.players.set(id, p);
    this._spawnFighter(p, slot);
    if (!isBot) this.audio.playerJoin?.();

    this._sendYou(p);
    this._broadcastMeta();
    this.onRosterChange();
    return p;
  }

  _freshStats() {
    return {
      slices: 0,
      deaths: 0,
      parries: 0,
      recallSlices: 0,
      closeCalls: 0,
      powersPicked: 0,
      dumplingPts: 0,
      revives: 0,
      bossDamage: 0,
      roundWins: 0,
    };
  }

  removePlayer(id) {
    if (!this.players.delete(id)) return;
    this.blades = this.blades.filter((b) => b.ownerId !== id);
    if (this.dumpling?.holderId === id) this.dumpling.holderId = null;
    this._broadcastMeta();
    this.onRosterChange();
  }

  setPlayerConnected(id, connected) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    if (!connected) {
      p.inp.sx = 0;
      p.inp.sy = 0;
      p.inp.act = false;
      p.inp.dash = false;
    } else {
      this._sendYou(p);
    }
    this._broadcastMeta();
    this.onRosterChange();
  }

  addBot() {
    if (this.players.size >= 8) return null;
    const id = `bot-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
    this.audio.uiClick?.(1.15);
    return this.addPlayer(id, { isBot: true });
  }

  removeBot() {
    const bot = [...this.players.values()].reverse().find((p) => p.isBot);
    if (!bot) return false;
    this.removePlayer(bot.id);
    return true;
  }

  setMode(modeId) {
    if (!GAME_MODES.some((m) => m.id === modeId)) return;
    this.mode = modeId;
    this._broadcastMeta();
    this.onRosterChange();
  }

  setArena(val) {
    if (val === "rotate") {
      this.arenaMode = "rotate";
    } else {
      const idx = clamp(Number(val) || 0, 0, ARENAS.length - 1);
      this.arenaMode = idx;
      if (this.phase === "lobby") this._loadArena(idx, true);
    }
    this._broadcastMeta();
    this.onRosterChange();
  }

  togglePause() {
    if (this.phase !== "playing" && this.phase !== "countdown") return;
    this.paused = !this.paused;
    this.audio.uiClick?.(this.paused ? 0.85 : 1.15);
    this._broadcastMeta();
    this.onPhaseChange(this.phase);
  }

  // --- Player Message & Input Buffering ---

  handlePlayerMessage(id, d) {
    if (!d || typeof d !== "object") return;
    const p = this.players.get(id);
    if (!p) return;

    if (d.t === "in") {
      const inp = p.inp;
      if (typeof d.sx === "number") inp.sx = clamp(d.sx, -1, 1);
      if (typeof d.sy === "number") inp.sy = clamp(d.sy, -1, 1);

      if (typeof d.act === "boolean") {
        if (d.act && !inp.act) {
          inp.actTap = true;
          inp.actTapTimer = 0.14;
        }
        if (!d.act && inp.act) {
          inp.actRel = true;
        }
        inp.act = d.act;
      }

      if (typeof d.dash === "boolean") {
        if (d.dash && !inp.dash) {
          inp.dashBuf = 0.14;
        }
        inp.dash = d.dash;
      }
      return;
    }

    if (d.t === "custom") {
      if (typeof d.name === "string") {
        const clean = sanitizeName(d.name, 9);
        if (clean) p.name = clean;
      }
      if (typeof d.colorIdx === "number") {
        p.colorIdx = ((d.colorIdx % PALETTES.length) + PALETTES.length) % PALETTES.length;
        p.palette = PALETTES[p.colorIdx];
      }
      if (typeof d.charIdx === "number") {
        p.charIdx = ((d.charIdx % FOOD_CHARS.length) + FOOD_CHARS.length) % FOOD_CHARS.length;
        p.food = FOOD_CHARS[p.charIdx];
      }
      if (typeof d.ready === "boolean") p.ready = d.ready;
      this._sendYou(p);
      this.onRosterChange();
      return;
    }

    if (d.t === "react" && typeof d.emoji === "string") {
      this.fx.reaction(p.name, p.palette.light, d.emoji.slice(0, 4));
      return;
    }

    if (d.t === "sos" && this.mode === "coop" && !p.alive && p.needsRevive) {
      if (p.sosTimer <= 0) {
        p.sosTimer = 1.6;
        this.fx.shockwave(p.x, p.y, "#4ef5a3", 86, 0.55);
        this.fx.callout(p.x, p.y - 26, `RE-PLATE ${p.name}!`, "#4ef5a3", 0.9, 1.15);
        this.audio.uiClick?.(1.35);
      }
      return;
    }

    if (d.t === "vip" && id === this.getVipId()) {
      this._handleVip(d);
    }
  }

  _handleVip(d) {
    if (d.cmd === "mode") {
      const idx = GAME_MODES.findIndex((m) => m.id === this.mode);
      const next = GAME_MODES[(idx + 1) % GAME_MODES.length].id;
      this.audio.uiClick?.(1.0);
      this.setMode(next);
    } else if (d.cmd === "arena") {
      const opts = ["rotate", 0, 1, 2, 3, 4];
      const idx = opts.indexOf(this.arenaMode);
      const next = opts[(idx + 1) % opts.length];
      this.audio.uiClick?.(1.08);
      this.setArena(next);
    } else if (d.cmd === "addBot") {
      this.addBot();
    } else if (d.cmd === "remBot") {
      this.removeBot();
    } else if (d.cmd === "start" || d.cmd === "rematch") {
      this.startMatch();
    } else if (d.cmd === "lobby") {
      this.returnToLobby();
    } else if (d.cmd === "pause") {
      this.togglePause();
    }
  }

  // --- Match & Round Lifecycle ---

  startMatch() {
    // Auto-fill solo / zero-player sessions so anyone can play immediately!
    if (this.players.size === 0) {
      this.addPlayer(KB_PLAYER_ID, { isKeyboard: true });
    }
    const targetMin = this.mode === "coop" ? 3 : 4;
    while (this.players.size < targetMin) {
      this.addBot();
    }

    for (const p of this.players.values()) {
      p.score = 0;
      p.stats = this._freshStats();
      p.streak = 0;
    }

    this.paused = false;
    this.roundNum = 1;
    this.matchWinner = null;
    this.awards = [];
    this.coopVictory = false;
    this.targetScore = this.players.size >= 5 ? 12 : 10;

    const startArena = this.arenaMode === "rotate" ? 0 : this.arenaMode;
    this._startRound(startArena);
  }

  returnToLobby() {
    this.paused = false;
    this.phase = "lobby";
    this.matchWinner = null;
    this.boss = null;
    this.enemies = [];
    this.enemyShots = [];
    this.telegraphs = [];
    this.dumpling = null;
    this.suddenDeathInset = 0;
    this.audio.setIntensity?.({ inMatch: false, intense: false });

    const idx = this.arenaMode === "rotate" ? this.arenaIdx : this.arenaMode;
    this._loadArena(idx, true);
    for (const p of this.players.values()) {
      p.ready = p.isBot || p.isKeyboard;
      this._spawnFighter(p, p.slot);
    }

    this._broadcastMeta();
    this.onPhaseChange(this.phase);
    this.onRosterChange();
  }

  _loadArena(idx, clearSplatters = true) {
    this.arenaIdx = ((idx % ARENAS.length) + ARENAS.length) % ARENAS.length;
    this.arena = ARENAS[this.arenaIdx];
    this.hibachiTimer = 0;
    this.hibachiState = "cool";
    this.gatesOpen = true;
    this.gateLerp = 1;
    this.switchCooldown = 0;
    this.ventActive = false;
    this.bumperHits = this.arena.bumpers.map(() => 0);

    this.blades = [];
    this.crates = [];
    this.firePatches = [];
    this.decoys = [];
    this.slicedHalves = [];
    this.avocadoPits = [];
    this.afterimages = [];
    this.slashArcs = [];
    this.enemyShots = [];
    this.telegraphs = [];
    if (clearSplatters) this.splatters = [];
  }

  _startRound(arenaIdx) {
    this._loadArena(arenaIdx, true);
    this.fx.clearRoundFx();
    this.suddenDeathInset = 0;
    this.roundTime = 0;
    this.crateTimer = 2.6;

    const list = [...this.players.values()].sort((a, b) => a.slot - b.slot);
    // Shuffle spawn slots slightly each round so nobody starts in the exact same corner
    const shift = (this.roundNum - 1) * 3;
    list.forEach((p, idx) => {
      this._spawnFighter(p, (idx + shift) % this.arena.spawns.length);
    });

    if (this.mode === "dumpling") {
      this.matchTime = DUMPLING_TIME;
      this.dumpling = {
        x: TABLE.cx,
        y: TABLE.cy,
        vx: 0,
        vy: 0,
        holderId: null,
        holdTime: 0,
        scoreTick: 0,
        pickupLock: 0,
        bob: 0,
      };
    } else {
      this.dumpling = null;
    }

    if (this.mode === "coop") {
      this.wave = 1;
      this.enemies = [];
      this.boss = null;
      this._spawnCoopWave(1);
    } else {
      this.enemies = [];
      this.boss = null;
    }

    // Spawn 2 juicy steamer crates right away for instant fun!
    this._spawnCrate();
    this._spawnCrate();

    this.phase = "countdown";
    this.phaseTimer = 2.1;
    this._lastCountNum = 4;
    this.audio.setIntensity?.({ inMatch: true, intense: false });
    this._broadcastMeta();
    this.onPhaseChange(this.phase);
    this.onHudChange();
  }

  _spawnFighter(p, spawnIdx) {
    const sp = this.arena.spawns[spawnIdx % this.arena.spawns.length];
    p.x = sp.x;
    p.y = sp.y;
    p.vx = 0;
    p.vy = 0;
    p.facing = Math.atan2(TABLE.cy - sp.y, TABLE.cx - sp.x);
    p.alive = true;
    p.respawnTimer = 0;
    p.needsRevive = false;
    p.reviveProg = 0;
    p.sosTimer = 0;
    p.invuln = this.phase === "lobby" ? 0.5 : 0.9;
    p.frozenTimer = 0;
    p.burnTimer = 0;
    p.portalCd = 0;
    p.powers = [];
    p.maxBlades = 1;
    p.bladesHeld = 1;
    p.charging = false;
    p.chargeTime = 0;
    p.slashTimer = 0;
    p.slashCooldown = 0;
    p.dashTimer = 0;
    p.dashCooldown = 0;
    p.squash = 1;
    p.inp.actTap = false;
    p.inp.actRel = false;
    p.inp.dashBuf = 0;
  }

  getSolidWalls() {
    const list = [...this.arena.walls];
    for (const g of this.arena.gates) {
      const rect = this.getGateRect(g);
      // Only treat gate as separate solid wall when noticeably protruded
      if (this.gateLerp < 0.92) list.push(rect);
    }
    return list;
  }

  getGateRect(g) {
    const t = this.gateLerp;
    return {
      x: g.closed.x + (g.open.x - g.closed.x) * t,
      y: g.closed.y + (g.open.y - g.closed.y) * t,
      w: g.closed.w + (g.open.w - g.closed.w) * t,
      h: g.closed.h + (g.open.h - g.closed.h) * t,
    };
  }

  // --- Main Fixed-Timestep Simulation ---

  step(dt) {
    this.worldTime += dt;
    this.fx.updateReactions(dt, this.worldTime);
    if (this.paused) return;

    if (this.fx.tickHitStop(dt)) return;
    this.fx.updateCamera(dt);
    this.fx.update(dt);

    // Celebratory confetti on match podium
    if (this.phase === "match_end") {
      this.fx.confetti(PALETTES.map((p) => p.primary), 28, dt);
      this._stepCosmetics(dt);
      return;
    }

    // Countdown before round starts
    if (this.phase === "countdown") {
      this.phaseTimer -= dt;
      const n = Math.ceil(this.phaseTimer / 0.65);
      if (n !== this._lastCountNum && n >= 1 && n <= 3) {
        this._lastCountNum = n;
        this.audio.countdown?.(false);
      }
      if (this.phaseTimer <= 0) {
        this.phase = "playing";
        this.audio.countdown?.(true);
        this.fx.callout(TABLE.cx, TABLE.cy - 20, "CHOP!", "#ffc83d", 1.75, 0.8);
        this.fx.shake(7);
        this._broadcastMeta();
        this.onPhaseChange(this.phase);
      }
      this._stepCosmetics(dt);
      return;
    }

    // Round-end celebration pause
    if (this.phase === "round_end") {
      this.phaseTimer -= dt;
      this._stepCosmetics(dt);
      this._stepHalves(dt);
      if (this.phaseTimer <= 0) {
        this.roundNum++;
        const nextArena = this.arenaMode === "rotate"
          ? (this.arenaIdx + 1) % ARENAS.length
          : this.arenaMode;
        this._startRound(nextArena);
      }
      return;
    }

    // Active simulation (both live Lobby warm-up and Playing!)
    if (this.phase === "playing") {
      this.roundTime += dt;
    }

    this._stepArenaGimmicks(dt);
    this._stepPlayers(dt);
    this._stepBlades(dt);
    this._stepCrates(dt);
    this._stepFirePatches(dt);
    this._stepDecoys(dt);
    this._stepHalves(dt);
    this._stepCosmetics(dt);

    if (this.phase === "playing") {
      if (this.mode === "brawl") this._stepBrawlRules(dt);
      else if (this.mode === "dumpling") this._stepDumplingMode(dt);
      else if (this.mode === "coop") this._stepCoopMode(dt);
    }
  }

  _stepCosmetics(dt) {
    for (const a of this.afterimages) a.life -= dt;
    this.afterimages = this.afterimages.filter((a) => a.life > 0);

    for (const s of this.slashArcs) s.life -= dt;
    this.slashArcs = this.slashArcs.filter((s) => s.life > 0);

    for (let i = 0; i < this.bumperHits.length; i++) {
      this.bumperHits[i] = Math.max(0, this.bumperHits[i] - dt * 5);
    }
  }

  _stepArenaGimmicks(dt) {
    // 1. Hibachi sizzling teppan cycle
    if (this.arena.hibachi) {
      const h = this.arena.hibachi;
      this.hibachiTimer = (this.hibachiTimer + dt) % h.cycle;
      const prev = this.hibachiState;
      this.hibachiState = this.hibachiTimer >= h.hotAt ? "hot" : this.hibachiTimer >= h.warnAt ? "warn" : "cool";
      if (this.hibachiState === "hot" && prev !== "hot") {
        this.audio.sizzle?.();
        this.fx.callout(h.x + h.w / 2, h.y + h.h / 2, "SIZZLE!", "#ff6b35", 1.0, 0.75);
      }
      if (this.hibachiState === "hot" && Math.random() < dt * 18) {
        this.fx.addParticle({
          x: h.x + 12 + Math.random() * (h.w - 24),
          y: h.y + 12 + Math.random() * (h.h - 24),
          vx: (Math.random() - 0.5) * 35,
          vy: -45 - Math.random() * 55,
          size: 3 + Math.random() * 3,
          color: Math.random() < 0.5 ? "#ff9838" : "#ffe066",
          life: 0.45,
          maxLife: 0.45,
          grav: -20,
          shape: "circle",
        });
      }
    }

    // 2. Dim Sum periodic Steam Vents
    if (this.arena.vents.length > 0) {
      const v0 = this.arena.vents[0];
      const cyc = this.worldTime % v0.cycle;
      this.ventActive = cyc >= v0.onAt && cyc <= v0.offAt;
      if (this.ventActive) {
        for (const v of this.arena.vents) {
          if (Math.random() < dt * 26) {
            this.fx.addParticle({
              x: v.x + (Math.random() - 0.5) * 44,
              y: v.y + (Math.random() - 0.5) * 20,
              vx: v.dx * 260 + (Math.random() - 0.5) * 35,
              vy: v.dy * 260 + (Math.random() - 0.5) * 35,
              size: 6 + Math.random() * 7,
              color: "rgba(255,255,255,0.65)",
              life: 0.55,
              maxLife: 0.55,
              shape: "circle",
            });
          }
        }
      }
    }

    // 3. Butcher Block floor switches & smooth pocket gates
    if (this.switchCooldown > 0) this.switchCooldown -= dt;
    const targetLerp = this.gatesOpen ? 1 : 0;
    this.gateLerp = approach(this.gateLerp, targetLerp, dt * 3.8);
  }

  _inIceZone(x, y) {
    for (const z of this.arena.iceZones) {
      const dx = (x - z.x) / z.rx;
      const dy = (y - z.y) / z.ry;
      if (dx * dx + dy * dy <= 1) return true;
    }
    return false;
  }

  _conveyorVel(x, y) {
    for (const c of this.arena.conveyors) {
      if (pointInRect(x, y, c)) return { vx: c.vx, vy: c.vy };
    }
    return null;
  }

  _tryPortal(entity, isBlade = false) {
    if (entity.portalCd > 0 || this.arena.portals.length === 0) return;
    for (const port of this.arena.portals) {
      if (Math.hypot(entity.x - port.x, entity.y - port.y) < port.r) {
        const dest = this.arena.portals[port.pair];
        if (!dest) continue;
        entity.x = dest.x;
        entity.y = dest.y;
        entity.portalCd = isBlade ? 0.45 : 0.72;
        this.audio.portal?.();
        this.fx.shockwave(port.x, port.y, port.color, 44, 0.3);
        this.fx.shockwave(dest.x, dest.y, dest.color, 52, 0.36);
        this.fx.burst(dest.x, dest.y, dest.color, 10, 150, 0.35);
        return;
      }
    }
  }

  // --- Player Movement, Combat, Dash, Recall ---

  _stepPlayers(dt) {
    const walls = this.getSolidWalls();
    const inset = this.suddenDeathInset;

    for (const p of this.players.values()) {
      // Respawn logic (lobby warm-up & Golden Dumpling mode)
      if (!p.alive) {
        if (p.sosTimer > 0) p.sosTimer -= dt;
        if (this.phase === "lobby" || this.mode === "dumpling") {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            this._respawnSafe(p);
          }
        }
        continue;
      }

      // Compute bot AI input seamlessly
      if (p.isBot) {
        const aiIn = computeBotInput(p, this, dt);
        this.handlePlayerMessage(p.id, { t: "in", ...aiIn });
      }

      const inp = p.inp;
      if (inp.actTapTimer > 0) {
        inp.actTapTimer -= dt;
        if (inp.actTapTimer <= 0) inp.actTap = false;
      }
      if (inp.dashBuf > 0) inp.dashBuf -= dt;

      if (p.invuln > 0) p.invuln -= dt;
      if (p.slashCooldown > 0) p.slashCooldown -= dt;
      if (p.dashCooldown > 0) p.dashCooldown -= dt;
      if (p.portalCd > 0) p.portalCd -= dt;
      p.squash = approach(p.squash, 1, dt * 5.5);

      p.blinkTimer -= dt;
      if (p.blinkTimer <= -0.13) p.blinkTimer = 2.0 + Math.random() * 3.5;

      // Frozen by Frost Glaze!
      if (p.frozenTimer > 0) {
        p.frozenTimer -= dt;
        p.vx *= Math.pow(0.05, dt);
        p.vy *= Math.pow(0.05, dt);
        p.charging = false;
        p.chargeTime = 0;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this._resolveFighterBounds(p, walls, inset);
        continue;
      }

      // Facing follows stick whenever moved
      const stickLen = Math.hypot(inp.sx, inp.sy);
      if (stickLen > 0.14) {
        p.facing = Math.atan2(inp.sy, inp.sx);
      }

      // --- Dash Activation ---
      if (inp.dashBuf > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0) {
        inp.dashBuf = 0;
        const hasGhost = p.powers.includes("ghost");
        p.dashTimer = DASH_DUR;
        p.dashCooldown = hasGhost ? GHOST_DASH_CD : DASH_CD;
        p.charging = false;
        p.chargeTime = 0;
        p.dashDirX = stickLen > 0.14 ? inp.sx / stickLen : Math.cos(p.facing);
        p.dashDirY = stickLen > 0.14 ? inp.sy / stickLen : Math.sin(p.facing);
        p.facing = Math.atan2(p.dashDirY, p.dashDirX);
        p.vx = p.dashDirX * DASH_SPEED;
        p.vy = p.dashDirY * DASH_SPEED;
        p.squash = 1.32;
        this.audio.dash?.(hasGhost);
        this.fx.burst(p.x, p.y, hasGhost ? "#4ef5a3" : p.food.crumb, 8, 120, 0.28);

        // Decoy Puff power-up drops a smiling explosive food decoy behind!
        if (p.powers.includes("decoy")) {
          this.decoys.push({
            ownerId: p.id,
            charIdx: p.charIdx,
            colorIdx: p.colorIdx,
            x: p.x,
            y: p.y,
            facing: p.facing,
            life: 6.5,
          });
        }
      }

      // --- Action Button: Quick Cleave / Curved Boomerang Throw / Telekinetic Recall / Bomb ---
      const myOutBlades = this.blades.filter((b) => b.ownerId === p.id);
      const canAction = p.dashTimer <= 0;

      if (canAction) {
        if (p.bladesHeld > 0) {
          // Fast tap pressed & released between simulation frames → instant Quick Cleave!
          if (inp.actTap && inp.actRel) {
            inp.actTap = false;
            inp.actRel = false;
            p.charging = false;
            p.chargeTime = 0;
            if (p.slashCooldown <= 0) this._doCleave(p);
          } else if (inp.actTap && !p.charging && p.slashCooldown <= 0) {
            inp.actTap = false;
            p.charging = true;
            p.chargeTime = 0;
          } else if (p.charging) {
            p.chargeTime += dt;
            if (inp.actRel || !inp.act) {
              inp.actRel = false;
              const heldFor = p.chargeTime;
              p.charging = false;
              p.chargeTime = 0;
              if (heldFor < CHARGE_THRESHOLD) {
                this._doCleave(p);
              } else {
                const charge = clamp((heldFor - CHARGE_THRESHOLD) / (CHARGE_FULL - CHARGE_THRESHOLD), 0.16, 1);
                this._throwBoomerang(p, charge);
              }
            }
          }
        } else if (myOutBlades.length > 0) {
          // Unarmed with blades in the world: Tap Action → Detonate Popcorn Bomb + Telekinetic Recall!
          p.charging = false;
          p.chargeTime = 0;
          if (inp.actTap || inp.act) {
            const wasTap = inp.actTap;
            inp.actTap = false;
            inp.actRel = false;
            let detonatedAny = false;
            if (wasTap && p.powers.includes("bomb")) {
              for (const b of myOutBlades) {
                if ((b.state === "fly" || b.state === "return") && !b.bombUsed) {
                  this._detonatePopcornBomb(b, p);
                  detonatedAny = true;
                }
              }
            }
            let recalledAny = false;
            for (const b of myOutBlades) {
              if (b.state !== "recall") {
                b.state = "recall";
                b.recallTime = 0;
                b.hitSet.clear();
                recalledAny = true;
              }
            }
            if (recalledAny && !detonatedAny) {
              this.audio.recall?.();
              p.pendingHaptic = "recall";
            }
          }
        } else {
          // Failsafe: if somehow 0 held and 0 out, restore 1 blade
          p.bladesHeld = 1;
        }
      }

      // Clear stale release flag if not charging
      if (!p.charging) inp.actRel = false;

      // --- Movement Integration ---
      if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        p.vx = p.dashDirX * DASH_SPEED;
        p.vy = p.dashDirY * DASH_SPEED;
        if (Math.random() < dt * 55) {
          this.afterimages.push({
            x: p.x,
            y: p.y,
            charIdx: p.charIdx,
            color: p.powers.includes("ghost") ? "#4ef5a3" : p.palette.primary,
            facing: p.facing,
            life: 0.16,
            maxLife: 0.16,
          });
        }
        // Ghost Dash slices enemies & opens crates on contact!
        if (p.powers.includes("ghost")) {
          this._checkGhostDashHits(p);
        }
      } else {
        let maxSpd = MOVE_SPEED;
        if (p.charging) maxSpd *= 0.44;
        if (this.dumpling?.holderId === p.id) maxSpd *= DUMPLING_SPEED_MULT;

        const targetVx = inp.sx * maxSpd;
        const targetVy = inp.sy * maxSpd;
        const onIce = this._inIceZone(p.x, p.y);
        const accel = onIce ? 5.2 : 17.5;
        p.vx += (targetVx - p.vx) * Math.min(1, accel * dt);
        p.vy += (targetVy - p.vy) * Math.min(1, accel * dt);

        if (Math.hypot(p.vx, p.vy) > 35) {
          p.walkPhase += dt * 15;
        }
      }

      // Conveyor belt drift
      const belt = this._conveyorVel(p.x, p.y);
      if (belt && p.dashTimer <= 0) {
        p.x += belt.vx * dt;
        p.y += belt.vy * dt;
      }

      // Steam vent gust push
      if (this.ventActive && p.dashTimer <= 0) {
        for (const v of this.arena.vents) {
          const along = (p.x - v.x) * v.dx + (p.y - v.y) * v.dy;
          const across = Math.abs((p.x - v.x) * (-v.dy) + (p.y - v.y) * v.dx);
          if (along > -12 && along < v.range && across < v.width * 0.55) {
            p.vx += v.dx * 760 * dt;
            p.vy += v.dy * 760 * dt;
          }
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      this._resolveFighterBounds(p, walls, inset);
      this._tryPortal(p, false);

      // Butcher Block floor switches
      if (this.switchCooldown <= 0 && this.arena.switches.length > 0) {
        for (const sw of this.arena.switches) {
          if (Math.hypot(p.x - sw.x, p.y - sw.y) < sw.r + PLAYER_R * 0.55) {
            this.gatesOpen = !this.gatesOpen;
            this.switchCooldown = 1.05;
            this.audio.switchClick?.();
            this.fx.shockwave(sw.x, sw.y, "#ffc83d", 52, 0.35);
            this.fx.callout(sw.x, sw.y - 26, this.gatesOpen ? "GATES OPEN!" : "GATES SHUT!", "#ffc83d", 0.9, 0.9);
            break;
          }
        }
      }

      // Hibachi hot zone hazard
      if (this.arena.hibachi && this.hibachiState === "hot" && p.dashTimer <= 0) {
        if (pointInRect(p.x, p.y, this.arena.hibachi)) {
          p.burnTimer += dt;
          if (p.burnTimer >= 0.48) {
            this._slicePlayer(p, null, Math.atan2(p.vy, p.vx), { reason: "SIZZLED!" });
            continue;
          }
        } else {
          p.burnTimer = Math.max(0, p.burnTimer - dt * 2.5);
        }
      } else {
        p.burnTimer = 0;
      }

      // Co-Op Re-Plate revive check
      if (this.mode === "coop") {
        for (const mate of this.players.values()) {
          if (mate.id === p.id || mate.alive || !mate.needsRevive) continue;
          const d = Math.hypot(p.x - mate.x, p.y - mate.y);
          if (d < 50) {
            mate.reviveProg += p.dashTimer > 0 ? 1.2 : dt * 1.9;
            if (mate.reviveProg >= 1) {
              this._reviveCoopTeammate(mate, p);
            }
          }
        }
      }

      p.sweat = p.bladesHeld === 0;
    }

    // Active Quick Cleave hit pass AFTER all players process input so same-tick cleaves CLASH fairly!
    for (const p of this.players.values()) {
      if (p.alive && p.slashTimer > 0) {
        this._checkCleaveHits(p);
        p.slashTimer -= dt;
      }
    }

    // Soft fighter-vs-fighter body push so snacks don't stack on top of each other
    const aliveList = [...this.players.values()].filter((p) => p.alive);
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const a = aliveList[i];
        const b = aliveList[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = PLAYER_R * 2;
        if (d > 0.01 && d < minD) {
          const push = (minD - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  _resolveFighterBounds(p, walls, inset) {
    const minX = TABLE.left + PLAYER_R + inset;
    const maxX = TABLE.right - PLAYER_R - inset;
    const minY = TABLE.top + PLAYER_R + inset;
    const maxY = TABLE.bottom - PLAYER_R - inset;
    p.x = clamp(p.x, minX, maxX);
    p.y = clamp(p.y, minY, maxY);

    for (const r of walls) {
      const push = circleRectPush(p.x, p.y, PLAYER_R, r);
      if (push) {
        p.x += push.x;
        p.y += push.y;
      }
    }

    // Dim Sum spring bumpers
    for (let i = 0; i < this.arena.bumpers.length; i++) {
      const bm = this.arena.bumpers[i];
      const dx = p.x - bm.x;
      const dy = p.y - bm.y;
      const d = Math.hypot(dx, dy);
      const minD = PLAYER_R + bm.r;
      if (d > 0.01 && d < minD) {
        const nx = dx / d;
        const ny = dy / d;
        p.x = bm.x + nx * minD;
        p.y = bm.y + ny * minD;
        p.vx = nx * 420;
        p.vy = ny * 420;
        this.bumperHits[i] = 1;
        this.audio.bumper?.();
        this.fx.burst(bm.x + nx * bm.r, bm.y + ny * bm.r, "#9bf7bf", 6, 130, 0.25);
      }
    }
  }

  _doCleave(p) {
    p.slashTimer = SLASH_DUR;
    p.slashCooldown = SLASH_CD;
    p.slashAngle = p.facing;
    p.slashHitIds.clear();
    p.squash = 1.24;
    // Slight crisp lunge forward
    p.vx += Math.cos(p.facing) * 145;
    p.vy += Math.sin(p.facing) * 145;

    this.slashArcs.push({
      x: p.x,
      y: p.y,
      angle: p.facing,
      color: p.powers.includes("fire") ? "#ff6832" : p.powers.includes("ice") ? "#4de2ff" : p.palette.light,
      accent: p.palette.primary,
      life: SLASH_DUR + 0.05,
      maxLife: SLASH_DUR + 0.05,
    });
    this.audio.slash?.();

    // Frost Glaze melee freeze wave!
    if (p.powers.includes("ice")) {
      this._emitFrostPulse(p, p.x + Math.cos(p.facing) * 32, p.y + Math.sin(p.facing) * 32, 74);
    }
  }

  _checkCleaveHits(p) {
    const reach = SLASH_RANGE;
    const halfCone = 1.38;

    // 1. PARRY incoming enemy blades!
    for (const b of this.blades) {
      if (b.ownerId === p.id) continue;
      if (b.state !== "fly" && b.state !== "return" && b.state !== "recall") continue;
      if (p.slashHitIds.has(`b-${b.id}`)) continue;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d <= reach + BLADE_R) {
        const angDiff = Math.abs(normAngle(Math.atan2(dy, dx) - p.slashAngle));
        if (angDiff <= halfCone + 0.25) {
          p.slashHitIds.add(`b-${b.id}`);
          this._parryBlade(p, b);
        }
      }
    }

    // 2. PARRY Co-Op peppercorn projectiles!
    for (const shot of this.enemyShots) {
      if (shot.friendly) continue;
      const dx = shot.x - p.x;
      const dy = shot.y - p.y;
      if (Math.hypot(dx, dy) <= reach + shot.r + 6) {
        const angDiff = Math.abs(normAngle(Math.atan2(dy, dx) - p.slashAngle));
        if (angDiff <= halfCone + 0.25) {
          shot.friendly = true;
          shot.ownerId = p.id;
          const spd = Math.max(Math.hypot(shot.vx, shot.vy) * 1.65, 680);
          shot.vx = Math.cos(p.slashAngle) * spd;
          shot.vy = Math.sin(p.slashAngle) * spd;
          shot.color = p.palette.light;
          p.stats.parries++;
          p.pendingHaptic = "parry";
          this.audio.parry?.();
          this.fx.freeze(0.045);
          this.fx.shake(8);
          this.fx.burst(shot.x, shot.y, "#ffffff", 12, 220, 0.3);
          this.fx.callout(shot.x, shot.y - 18, "PARRY!", "#ffc83d", 1.05, 0.75);
        }
      }
    }

    // 3. Slice crates
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (Math.hypot(c.x - p.x, c.y - p.y) <= reach + c.r) {
        const angDiff = Math.abs(normAngle(Math.atan2(c.y - p.y, c.x - p.x) - p.slashAngle));
        if (angDiff <= halfCone) {
          this._openCrate(i, p);
        }
      }
    }

    // 4. Hit explosive decoys
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const dc = this.decoys[i];
      if (dc.ownerId === p.id) continue;
      if (Math.hypot(dc.x - p.x, dc.y - p.y) <= reach + PLAYER_R) {
        this._triggerDecoy(i, p);
      }
    }

    // 5. Slice enemy fighters (or CLASH if they are cleaving too!)
    if (this.mode !== "coop") {
      for (const foe of this.players.values()) {
        if (foe.id === p.id || !foe.alive || p.slashHitIds.has(foe.id)) continue;
        const dx = foe.x - p.x;
        const dy = foe.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d <= reach + PLAYER_R) {
          const angDiff = Math.abs(normAngle(Math.atan2(dy, dx) - p.slashAngle));
          if (angDiff <= halfCone) {
            p.slashHitIds.add(foe.id);
            if (foe.slashTimer > 0) {
              // CLASH!
              foe.slashHitIds.add(p.id);
              const nx = d > 0.01 ? dx / d : 1;
              const ny = d > 0.01 ? dy / d : 0;
              p.vx = -nx * 440;
              p.vy = -ny * 440;
              foe.vx = nx * 440;
              foe.vy = ny * 440;
              p.invuln = Math.max(p.invuln, 0.2);
              foe.invuln = Math.max(foe.invuln, 0.2);
              p.stats.parries++;
              foe.stats.parries++;
              p.pendingHaptic = "parry";
              foe.pendingHaptic = "parry";
              this.audio.parry?.();
              this.fx.freeze(0.055);
              this.fx.shake(10);
              this.fx.burst((p.x + foe.x) / 2, (p.y + foe.y) / 2, "#fff5b8", 16, 280, 0.35);
              this.fx.callout((p.x + foe.x) / 2, (p.y + foe.y) / 2 - 20, "CLASH!", "#ffc83d", 1.18, 0.8);
            } else {
              this._slicePlayer(foe, p, p.slashAngle);
            }
          }
        }
      }
    } else {
      // Co-Op enemies & boss
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (p.slashHitIds.has(`e-${e.id}`)) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        if (Math.hypot(dx, dy) <= reach + e.r) {
          const angDiff = Math.abs(normAngle(Math.atan2(dy, dx) - p.slashAngle));
          if (angDiff <= halfCone) {
            p.slashHitIds.add(`e-${e.id}`);
            this._damageEnemy(e, p, 1, p.slashAngle);
          }
        }
      }
    }
  }

  _checkGhostDashHits(p) {
    if (this.mode !== "coop") {
      for (const foe of this.players.values()) {
        if (foe.id === p.id || !foe.alive) continue;
        if (Math.hypot(foe.x - p.x, foe.y - p.y) < PLAYER_R * 2 + 8) {
          this._slicePlayer(foe, p, Math.atan2(p.dashDirY, p.dashDirX), { label: "GHOST SLICE!" });
        }
      }
    } else {
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (Math.hypot(e.x - p.x, e.y - p.y) < PLAYER_R + e.r + 8 && e.hitCd <= 0) {
          this._damageEnemy(e, p, 1, Math.atan2(p.dashDirY, p.dashDirX));
          e.hitCd = 0.25;
        }
      }
    }
    for (let i = this.crates.length - 1; i >= 0; i--) {
      if (Math.hypot(this.crates[i].x - p.x, this.crates[i].y - p.y) < PLAYER_R + this.crates[i].r + 6) {
        this._openCrate(i, p);
      }
    }
  }

  _parryBlade(parrier, blade) {
    // Return blade slot gracefully to original owner if it was stolen or bounced
    blade.parriedBy = parrier.id;
    blade.ownerId = parrier.id;
    blade.palette = parrier.palette;
    blade.state = "fly";
    blade.age = 0;
    blade.hitSet.clear();
    const spd = Math.max(Math.hypot(blade.vx, blade.vy) * 1.42, 980);
    blade.vx = Math.cos(parrier.slashAngle) * spd;
    blade.vy = Math.sin(parrier.slashAngle) * spd;
    blade.curveRate = 0; // Parried blades rocket laser-straight!
    blade.parried = true;

    parrier.stats.parries++;
    parrier.pendingHaptic = "parry";
    this.audio.parry?.();
    this.fx.freeze(0.055);
    this.fx.shake(11);
    this.fx.flash("#ffffff", 0.2);
    this.fx.burst(blade.x, blade.y, "#fff8cc", 18, 300, 0.36);
    this.fx.shockwave(blade.x, blade.y, parrier.palette.light, 64, 0.32);
    this.fx.callout(blade.x, blade.y - 20, "PARRY!", "#ffc83d", 1.25, 0.85);
  }

  _throwBoomerang(p, charge) {
    const count = p.powers.includes("multi") && p.bladesHeld >= 2 ? 2 : 1;
    p.bladesHeld = Math.max(0, p.bladesHeld - count);
    p.slashCooldown = 0.16;
    p.squash = 0.84;

    const baseSpd = 620 + charge * 350;
    // Choose curve sign toward center if near an edge so throws bend nicely into the arena
    const side = Math.sin(p.facing) * (TABLE.cx - p.x) - Math.cos(p.facing) * (TABLE.cy - p.y);
    const defaultCurve = Math.abs(side) > 90 ? Math.sign(side) : p.curveSign;
    p.curveSign *= -1;

    for (let i = 0; i < count; i++) {
      const spread = count === 2 ? (i === 0 ? -0.17 : 0.17) : 0;
      const ang = p.facing + spread;
      const curveDir = count === 2 ? (i === 0 ? 1 : -1) : defaultCurve;

      this.blades.push({
        id: this.nextBladeId++,
        ownerId: p.id,
        originalOwnerId: p.id,
        palette: p.palette,
        x: p.x + Math.cos(ang) * (PLAYER_R + 12),
        y: p.y + Math.sin(ang) * (PLAYER_R + 12),
        vx: Math.cos(ang) * baseSpd,
        vy: Math.sin(ang) * baseSpd,
        spin: 0,
        state: "fly", // "fly" | "return" | "stuck" | "recall"
        age: 0,
        recallTime: 0,
        curveRate: curveDir * (1.25 - charge * 0.35),
        fire: p.powers.includes("fire"),
        ice: p.powers.includes("ice"),
        bomb: p.powers.includes("bomb"),
        bombUsed: false,
        tele: p.powers.includes("tele"),
        parried: false,
        portalCd: 0,
        fireDropTimer: 0,
        trail: [],
        hitSet: new Set(),
        hitsInThrow: 0,
      });
    }

    this.audio.throwBlade?.(charge);
    p.pendingHaptic = "throw";
  }

  // --- Boomerang Simulation ---

  _stepBlades(dt) {
    const walls = this.getSolidWalls();
    const inset = this.suddenDeathInset;

    for (let i = this.blades.length - 1; i >= 0; i--) {
      const b = this.blades[i];
      const owner = this.players.get(b.ownerId);
      b.age += dt;
      if (b.portalCd > 0) b.portalCd -= dt;

      // Update glossy ribbon trail
      if (b.state !== "stuck") {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 10) b.trail.shift();
        b.spin += dt * (b.state === "recall" ? 36 : 26);
      } else {
        b.trail.length = 0;
      }

      // Ignited if flying over sizzling Hibachi!
      if (this.arena.hibachi && this.hibachiState === "hot" && b.state !== "stuck" && pointInRect(b.x, b.y, this.arena.hibachi)) {
        if (!b.fire) {
          b.fire = true;
          this.fx.burst(b.x, b.y, "#ff6832", 8, 130, 0.3);
        }
      }

      // Fire blade drops scorching ember patches
      if (b.fire && b.state !== "stuck") {
        b.fireDropTimer -= dt;
        if (b.fireDropTimer <= 0) {
          b.fireDropTimer = 0.085;
          this.firePatches.push({
            x: b.x,
            y: b.y,
            r: 22,
            ownerId: b.ownerId,
            life: 2.1,
            maxLife: 2.1,
          });
        }
      }

      // --- State-specific Motion ---
      if (b.state === "fly") {
        // Curved boomerang hook!
        const spd = Math.hypot(b.vx, b.vy);
        let ang = Math.atan2(b.vy, b.vx);

        if (b.tele && owner && owner.alive && Math.hypot(owner.inp.sx, owner.inp.sy) > 0.25) {
          const want = Math.atan2(owner.inp.sy, owner.inp.sx);
          const diff = normAngle(want - ang);
          ang += clamp(diff, -5.6 * dt, 5.6 * dt);
        } else {
          ang += b.curveRate * dt;
        }

        const newSpd = Math.max(220, spd * Math.pow(0.45, dt));
        b.vx = Math.cos(ang) * newSpd;
        b.vy = Math.sin(ang) * newSpd;

        // Steam vents bend flying blades!
        if (this.ventActive) {
          for (const v of this.arena.vents) {
            const along = (b.x - v.x) * v.dx + (b.y - v.y) * v.dy;
            const across = Math.abs((b.x - v.x) * (-v.dy) + (b.y - v.y) * v.dx);
            if (along > -12 && along < v.range && across < v.width * 0.6) {
              b.vx += v.dx * 920 * dt;
              b.vy += v.dy * 920 * dt;
            }
          }
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.age >= 0.48 || newSpd <= 260) {
          b.state = "return";
          b.hitSet.clear();
        }
      } else if (b.state === "return") {
        if (owner && owner.alive) {
          const dx = owner.x - b.x;
          const dy = owner.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d > 1) {
            const wantVx = (dx / d) * 580;
            const wantVy = (dy / d) * 580;
            b.vx += (wantVx - b.vx) * Math.min(1, 5.5 * dt);
            b.vy += (wantVy - b.vy) * Math.min(1, 5.5 * dt);
          }
        } else {
          b.vx *= Math.pow(0.15, dt);
          b.vy *= Math.pow(0.15, dt);
          if (Math.hypot(b.vx, b.vy) < 40) b.state = "stuck";
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      } else if (b.state === "recall") {
        b.recallTime += dt;
        if (!owner || !owner.alive) {
          b.state = "stuck";
          b.vx = 0;
          b.vy = 0;
        } else {
          const dx = owner.x - b.x;
          const dy = owner.y - b.y;
          const d = Math.hypot(dx, dy);
          const pullSpd = Math.min(1180, 820 + b.recallTime * 580);
          if (d > 1) {
            b.vx = (dx / d) * pullSpd;
            b.vy = (dy / d) * pullSpd;
          }
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }
      } else if (b.state === "stuck") {
        // Ride Kaiten conveyor belts even while stuck/grounded!
        const belt = this._conveyorVel(b.x, b.y);
        if (belt) {
          b.x = clamp(b.x + belt.vx * dt, TABLE.left + BLADE_R, TABLE.right - BLADE_R);
          b.y = clamp(b.y + belt.vy * dt, TABLE.top + BLADE_R, TABLE.bottom - BLADE_R);
        }
      }

      // Portals work on flying/returning blades!
      if (b.state === "fly" || b.state === "return") {
        this._tryPortal(b, true);
      }

      // --- Wall, Bumper & Border Collisions (skipped during ghostly Telekinetic Recall!) ---
      if (b.state === "fly" || b.state === "return") {
        // Bumpers ricochet blades at thrilling high speed!
        for (let bi = 0; bi < this.arena.bumpers.length; bi++) {
          const bm = this.arena.bumpers[bi];
          const dx = b.x - bm.x;
          const dy = b.y - bm.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.01 && d < BLADE_R + bm.r) {
            const nx = dx / d;
            const ny = dy / d;
            b.x = bm.x + nx * (BLADE_R + bm.r + 2);
            b.y = bm.y + ny * (BLADE_R + bm.r + 2);
            const dot = b.vx * nx + b.vy * ny;
            b.vx = (b.vx - 2 * dot * nx) * 1.24;
            b.vy = (b.vy - 2 * dot * ny) * 1.24;
            const sp = Math.hypot(b.vx, b.vy);
            if (sp > 1180) { b.vx = (b.vx / sp) * 1180; b.vy = (b.vy / sp) * 1180; }
            b.state = "fly";
            b.age = Math.min(b.age, 0.12);
            b.hitSet.clear();
            this.bumperHits[bi] = 1;
            this.audio.bumper?.();
            this.fx.burst(b.x, b.y, "#ffc83d", 8, 170, 0.25);
          }
        }

        // Solid walls
        let embedded = false;
        for (const r of walls) {
          const push = circleRectPush(b.x, b.y, BLADE_R, r);
          if (push) {
            b.x += push.x;
            b.y += push.y;
            const sp = Math.hypot(b.vx, b.vy);
            const impactDot = sp > 1 ? Math.abs((b.vx * push.nx + b.vy * push.ny) / sp) : 1;
            if (impactDot < 0.42 && sp > 240) {
              // Shallow glance: deflect smoothly along wall!
              const dot = b.vx * push.nx + b.vy * push.ny;
              b.vx -= 2 * dot * push.nx;
              b.vy -= 2 * dot * push.ny;
            } else {
              b.state = "stuck";
              b.vx = 0;
              b.vy = 0;
              embedded = true;
              this.audio.wallStick?.();
              this.fx.burst(b.x, b.y, "#e8cba0", 5, 95, 0.22);
            }
            break;
          }
        }

        // Table outer rim
        if (!embedded) {
          const minX = TABLE.left + BLADE_R + inset;
          const maxX = TABLE.right - BLADE_R - inset;
          const minY = TABLE.top + BLADE_R + inset;
          const maxY = TABLE.bottom - BLADE_R - inset;
          if (b.x <= minX || b.x >= maxX || b.y <= minY || b.y >= maxY) {
            b.x = clamp(b.x, minX, maxX);
            b.y = clamp(b.y, minY, maxY);
            b.state = "stuck";
            b.vx = 0;
            b.vy = 0;
            this.audio.wallStick?.();
            this.fx.burst(b.x, b.y, "#d4a971", 5, 95, 0.22);
          }
        }
      } else {
        b.x = clamp(b.x, TABLE.left + BLADE_R, TABLE.right - BLADE_R);
        b.y = clamp(b.y, TABLE.top + BLADE_R, TABLE.bottom - BLADE_R);
      }

      // --- Catching & Stealing ---
      if (owner && owner.alive && (b.state !== "fly" || b.age > 0.14)) {
        if (Math.hypot(owner.x - b.x, owner.y - b.y) <= PLAYER_R + BLADE_R + 10) {
          owner.bladesHeld = Math.min(owner.maxBlades, owner.bladesHeld + 1);
          owner.squash = 1.15;
          owner.pendingHaptic = "catch";
          this.audio.catchBlade?.();
          this.fx.burst(b.x, b.y, owner.palette.light, 6, 110, 0.2);
          this.blades.splice(i, 1);
          continue;
        }
      }

      // Unarmed rival can YOINK an idle stuck blade!
      if (b.state === "stuck") {
        let stolen = false;
        for (const other of this.players.values()) {
          if (!other.alive || other.id === b.ownerId || other.bladesHeld >= other.maxBlades) continue;
          if (Math.hypot(other.x - b.x, other.y - b.y) <= PLAYER_R + BLADE_R + 6) {
            // Return blade capacity to original owner via clean ownership handoff
            other.bladesHeld = Math.min(other.maxBlades, other.bladesHeld + 1);
            if (owner) owner.bladesHeld = Math.min(owner.maxBlades, owner.bladesHeld + 1);
            this.audio.catchBlade?.();
            this.fx.callout(other.x, other.y - 24, "YOINK!", other.palette.light, 0.9, 0.75);
            this.blades.splice(i, 1);
            stolen = true;
            break;
          }
        }
        if (stolen) continue;
      }

      // --- Deadly Blade Collisions while moving ---
      if (b.state === "fly" || b.state === "return" || b.state === "recall") {
        const bladeAng = Math.atan2(b.vy, b.vx);

        // Open crates with thrown blades!
        for (let ci = this.crates.length - 1; ci >= 0; ci--) {
          const c = this.crates[ci];
          if (Math.hypot(c.x - b.x, c.y - b.y) <= BLADE_R + c.r + 4) {
            this._openCrate(ci, owner);
          }
        }

        // Trigger decoys
        for (let di = this.decoys.length - 1; di >= 0; di--) {
          const dc = this.decoys[di];
          if (dc.ownerId === b.ownerId) continue;
          if (Math.hypot(dc.x - b.x, dc.y - b.y) <= BLADE_R + PLAYER_R) {
            this._triggerDecoy(di, owner);
          }
        }

        // Hit rival players (PvP)
        if (this.mode !== "coop") {
          for (const foe of this.players.values()) {
            if (!foe.alive || foe.id === b.ownerId || b.hitSet.has(foe.id)) continue;
            const d = Math.hypot(foe.x - b.x, foe.y - b.y);
            if (d <= PLAYER_R + BLADE_R + 2) {
              if (foe.dashTimer > 0) {
                if (!b.hitSet.has(`cc-${foe.id}`)) {
                  b.hitSet.add(`cc-${foe.id}`);
                  foe.stats.closeCalls++;
                }
                continue;
              }
              b.hitSet.add(foe.id);
              b.hitsInThrow++;
              if (b.ice) {
                this._emitFrostPulse(owner, b.x, b.y, 76);
              }
              const isRecall = b.state === "recall";
              if (isRecall && owner) owner.stats.recallSlices++;
              this._slicePlayer(foe, owner, bladeAng, {
                combo: b.hitsInThrow,
                label: isRecall ? "RECALL SLICE!" : b.parried ? "PARRY KO!" : null,
              });
            }
          }
        } else {
          // Hit Co-Op enemies & boss!
          for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
            const e = this.enemies[ei];
            if (b.hitSet.has(`e-${e.id}`)) continue;
            if (Math.hypot(e.x - b.x, e.y - b.y) <= e.r + BLADE_R + 3) {
              b.hitSet.add(`e-${e.id}`);
              b.hitsInThrow++;
              if (b.ice) e.frozenTimer = Math.max(e.frozenTimer || 0, 1.5);
              this._damageEnemy(e, owner, b.state === "recall" ? 2 : 1, bladeAng);
            }
          }
        }
      }
    }
  }

  _detonatePopcornBomb(blade, owner) {
    blade.bombUsed = true;
    const rad = 126;
    this.audio.explosion?.();
    this.fx.shake(14);
    this.fx.flash("#ffe38a", 0.24);
    this.fx.shockwave(blade.x, blade.y, "#ffb830", rad, 0.36);
    this.fx.burst(blade.x, blade.y, "#fff7d6", 24, 340, 0.55);
    this.fx.burst(blade.x, blade.y, "#ff6832", 14, 260, 0.42);
    this.fx.callout(blade.x, blade.y - 24, "POPCORN BOOM!", "#ffc83d", 1.15, 0.9);

    if (this.mode !== "coop") {
      for (const foe of this.players.values()) {
        if (!foe.alive || foe.id === owner.id) continue;
        if (Math.hypot(foe.x - blade.x, foe.y - blade.y) <= rad) {
          this._slicePlayer(foe, owner, Math.atan2(foe.y - blade.y, foe.x - blade.x), { label: "POPPED!" });
        }
      }
    } else {
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (Math.hypot(e.x - blade.x, e.y - blade.y) <= rad + e.r) {
          this._damageEnemy(e, owner, 3, Math.atan2(e.y - blade.y, e.x - blade.x));
        }
      }
    }
  }

  _emitFrostPulse(owner, x, y, rad) {
    this.audio.freeze?.();
    this.fx.shockwave(x, y, "#4de2ff", rad, 0.32);
    this.fx.burst(x, y, "#b8f4ff", 10, 140, 0.35);
    if (this.mode !== "coop") {
      for (const foe of this.players.values()) {
        if (!foe.alive || (owner && foe.id === owner.id) || foe.invuln > 0 || foe.dashTimer > 0) continue;
        if (Math.hypot(foe.x - x, foe.y - y) <= rad) {
          foe.frozenTimer = Math.max(foe.frozenTimer, 1.55);
          this.fx.callout(foe.x, foe.y - 26, "FROZEN!", "#4de2ff", 0.95, 0.8);
        }
      }
    } else {
      for (const e of this.enemies) {
        if (Math.hypot(e.x - x, e.y - y) <= rad + e.r) {
          e.frozenTimer = Math.max(e.frozenTimer || 0, 1.6);
        }
      }
    }
  }

  // --- Slicing, Power-Ups, Fire & Decoys ---

  _slicePlayer(victim, killer, sliceAng, { combo = 1, label = null, reason = null } = {}) {
    if (!victim.alive) return false;
    if (victim.invuln > 0 || victim.dashTimer > 0) return false;

    // Tempura Shield absorbs 1 fatal slice!
    const shieldIdx = victim.powers.indexOf("shield");
    if (shieldIdx !== -1) {
      victim.powers.splice(shieldIdx, 1);
      victim.invuln = 0.55;
      victim.vx += Math.cos(sliceAng) * 280;
      victim.vy += Math.sin(sliceAng) * 280;
      this.audio.shieldBreak?.();
      this.fx.shake(7);
      this.fx.shockwave(victim.x, victim.y, "#ffd84d", 52, 0.28);
      this.fx.burst(victim.x, victim.y, "#ffe082", 18, 240, 0.42);
      this.fx.callout(victim.x, victim.y - 26, "CRISPY BLOCK!", "#ffd84d", 1.0, 0.85);
      victim.pendingHaptic = "parry";
      return false;
    }

    // SLICED CLEANLY IN HALF!
    victim.alive = false;
    victim.charging = false;
    victim.chargeTime = 0;
    victim.frozenTimer = 0;
    victim.streak = 0;
    victim.stats.deaths++;
    victim.pendingHaptic = "dead";

    if (this.phase === "lobby") {
      victim.respawnTimer = 1.25;
    } else if (this.mode === "dumpling") {
      victim.respawnTimer = 2.35;
    } else if (this.mode === "coop") {
      victim.needsRevive = true;
      victim.reviveProg = 0;
    }

    // Drop Golden Dumpling into the air if victim was holding it!
    if (this.dumpling && this.dumpling.holderId === victim.id) {
      this.dumpling.holderId = null;
      this.dumpling.holdTime = 0;
      this.dumpling.pickupLock = 0.4;
      this.dumpling.x = victim.x;
      this.dumpling.y = victim.y;
      const popAng = sliceAng + (Math.random() - 0.5) * 1.4;
      this.dumpling.vx = Math.cos(popAng) * 280;
      this.dumpling.vy = Math.sin(popAng) * 280;
      this.fx.callout(victim.x, victim.y - 34, "DUMPLING LOOSE!", "#ffc83d", 1.15, 1.0);
    }

    // Persistent sauce splatter on the tabletop!
    this.splatters.push({
      x: victim.x,
      y: victim.y,
      color: victim.food.splat,
      r: 22 + Math.random() * 14,
      seed: Math.random() * 100,
    });
    if (this.splatters.length > 48) this.splatters.shift();

    // Two tumbling food halves splitting right along the blade cut!
    const perpX = -Math.sin(sliceAng);
    const perpY = Math.cos(sliceAng);
    for (const side of [-1, 1]) {
      this.slicedHalves.push({
        x: victim.x + perpX * side * 7,
        y: victim.y + perpY * side * 7,
        vx: perpX * side * (135 + Math.random() * 65) + Math.cos(sliceAng) * 65,
        vy: perpY * side * (135 + Math.random() * 65) + Math.sin(sliceAng) * 65,
        angle: sliceAng,
        vrot: side * (5.5 + Math.random() * 4.5),
        side,
        charIdx: victim.charIdx,
        colorIdx: victim.colorIdx,
        life: this.mode === "coop" ? 999 : 14,
        ownerId: victim.id,
      });
    }

    // Avocado pops out a glossy rolling pit!
    if (victim.food.hasPit) {
      this.avocadoPits.push({
        x: victim.x,
        y: victim.y,
        vx: Math.cos(sliceAng + 0.5) * 230,
        vy: Math.sin(sliceAng + 0.5) * 230,
        life: 14,
      });
    }

    // Award score & juicy callouts
    if (killer && killer.id !== victim.id) {
      killer.stats.slices++;
      killer.streak++;
      killer.pendingHaptic = "slice";
      if (this.phase === "playing" && this.mode === "brawl") {
        killer.score++;
      }
      const text = combo >= 3 ? "BENTO FEAST!"
        : combo === 2 ? "DOUBLE SLICE!"
        : label || (killer.streak >= 3 ? `${killer.streak}× STREAK!` : "SLICED!");
      this.fx.callout(victim.x, victim.y - 24, text, killer.palette.light, combo >= 2 ? 1.32 : 1.05, 0.95);
      this.onHudChange();
    } else if (reason) {
      this.fx.callout(victim.x, victim.y - 24, reason, "#ff6832", 1.1, 0.95);
    }

    this.audio.slice?.(combo);
    this.fx.freeze(0.048);
    this.fx.shake(11);
    this.fx.burst(victim.x, victim.y, victim.food.splat, 18, 250, 0.48);
    this.fx.burst(victim.x, victim.y, victim.food.crumb, 10, 180, 0.36);
    this.fx.shockwave(victim.x, victim.y, victim.palette.primary, 54, 0.28);
    return true;
  }

  _stepHalves(dt) {
    const walls = this.getSolidWalls();
    for (const h of this.slicedHalves) {
      h.life -= dt;
      const belt = this._conveyorVel(h.x, h.y);
      if (belt) {
        h.x += belt.vx * dt;
        h.y += belt.vy * dt;
      }
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.vx *= Math.pow(0.03, dt);
      h.vy *= Math.pow(0.03, dt);
      h.angle += h.vrot * dt;
      h.vrot *= Math.pow(0.05, dt);
      h.x = clamp(h.x, TABLE.left + 16, TABLE.right - 16);
      h.y = clamp(h.y, TABLE.top + 16, TABLE.bottom - 16);
      for (const r of walls) {
        const push = circleRectPush(h.x, h.y, 14, r);
        if (push) { h.x += push.x; h.y += push.y; }
      }
    }
    this.slicedHalves = this.slicedHalves.filter((h) => h.life > 0);

    for (const pit of this.avocadoPits) {
      pit.life -= dt;
      pit.x += pit.vx * dt;
      pit.y += pit.vy * dt;
      pit.vx *= Math.pow(0.35, dt);
      pit.vy *= Math.pow(0.35, dt);
      if (pit.x < TABLE.left + 9 || pit.x > TABLE.right - 9) pit.vx *= -0.75;
      if (pit.y < TABLE.top + 9 || pit.y > TABLE.bottom - 9) pit.vy *= -0.75;
      pit.x = clamp(pit.x, TABLE.left + 9, TABLE.right - 9);
      pit.y = clamp(pit.y, TABLE.top + 9, TABLE.bottom - 9);
    }
    this.avocadoPits = this.avocadoPits.filter((p) => p.life > 0);
  }

  _spawnCrate() {
    if (this.crates.length >= 3) return;
    const spots = this.arena.crateSpots;
    if (!spots.length) return;
    const spot = spots[Math.floor(Math.random() * spots.length)];
    // Avoid overlapping existing crate
    if (this.crates.some((c) => Math.hypot(c.x - spot.x, c.y - spot.y) < 60)) return;
    const pow = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    this.crates.push({
      x: spot.x,
      y: spot.y,
      r: 22,
      powerId: pow.id,
      bob: Math.random() * 6.28,
      life: 24,
    });
    this.fx.shockwave(spot.x, spot.y, pow.color, 44, 0.35);
  }

  _stepCrates(dt) {
    this.crateTimer -= dt;
    if (this.crateTimer <= 0) {
      this.crateTimer = 6.2;
      this._spawnCrate();
    }
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.bob += dt * 4;
      c.life -= dt;
      const belt = this._conveyorVel(c.x, c.y);
      if (belt) {
        c.x = clamp(c.x + belt.vx * dt, TABLE.left + 30, TABLE.right - 30);
        c.y = clamp(c.y + belt.vy * dt, TABLE.top + 30, TABLE.bottom - 30);
      }
      if (c.life <= 0) this.crates.splice(i, 1);
    }
  }

  _openCrate(idx, opener) {
    const c = this.crates[idx];
    if (!c) return;
    this.crates.splice(idx, 1);
    if (!opener || !opener.alive) return;

    // Pick power-up (if opener already owns it, roll a fresh one they don't own yet!)
    let pid = c.powerId;
    if (opener.powers.includes(pid)) {
      const fresh = POWERUPS.filter((pw) => !opener.powers.includes(pw.id));
      if (fresh.length > 0) pid = fresh[Math.floor(Math.random() * fresh.length)].id;
    }

    if (!opener.powers.includes(pid)) {
      if (opener.powers.length >= MAX_POWERS) {
        const dropped = opener.powers.shift();
        if (dropped === "multi") {
          opener.maxBlades = 1;
          opener.bladesHeld = Math.min(1, opener.bladesHeld);
        }
      }
      opener.powers.push(pid);
    }

    if (pid === "multi") {
      opener.maxBlades = 2;
      opener.bladesHeld = Math.min(2, opener.bladesHeld + 1);
    }

    opener.stats.powersPicked++;
    opener.pendingHaptic = "power";
    const info = POWERUP_MAP[pid];
    this.audio.powerup?.();
    this.fx.burst(c.x, c.y, info.color, 18, 220, 0.45);
    this.fx.shockwave(c.x, c.y, info.color, 58, 0.35);
    this.fx.callout(c.x, c.y - 24, `${info.icon} ${info.name.toUpperCase()}!`, info.color, 1.05, 1.1);
  }

  _stepFirePatches(dt) {
    for (let i = this.firePatches.length - 1; i >= 0; i--) {
      const f = this.firePatches[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.firePatches.splice(i, 1);
        continue;
      }
      const owner = this.players.get(f.ownerId);
      if (this.mode !== "coop") {
        for (const p of this.players.values()) {
          if (!p.alive || p.id === f.ownerId || p.dashTimer > 0 || p.invuln > 0) continue;
          if (Math.hypot(p.x - f.x, p.y - f.y) < f.r + PLAYER_R * 0.65) {
            this._slicePlayer(p, owner, Math.atan2(p.vy, p.vx), { label: "CHARGRILLED!" });
          }
        }
      } else {
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (e.hitCd <= 0 && Math.hypot(e.x - f.x, e.y - f.y) < f.r + e.r) {
            this._damageEnemy(e, owner, 1, 0);
            e.hitCd = 0.35;
          }
        }
      }
    }
  }

  _stepDecoys(dt) {
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      this.decoys[i].life -= dt;
      if (this.decoys[i].life <= 0) this.decoys.splice(i, 1);
    }
  }

  _triggerDecoy(idx, attacker) {
    const dc = this.decoys[idx];
    this.decoys.splice(idx, 1);
    const owner = this.players.get(dc.ownerId);
    this.audio.explosion?.();
    this.fx.shake(10);
    this.fx.shockwave(dc.x, dc.y, "#ff8866", 92, 0.32);
    this.fx.burst(dc.x, dc.y, "#ff9966", 18, 250, 0.45);
    this.fx.callout(dc.x, dc.y - 24, "DECOY TRAP!", "#ff8866", 1.1, 0.95);
    if (attacker && attacker.id !== dc.ownerId && this.mode !== "coop") {
      this._slicePlayer(attacker, owner, Math.atan2(attacker.y - dc.y, attacker.x - dc.x), { label: "BAMBOOZLED!" });
    }
  }

  _respawnSafe(p) {
    // Pick spawn farthest from enemies
    let bestSp = this.arena.spawns[p.slot % this.arena.spawns.length];
    let bestScore = -1;
    for (const sp of this.arena.spawns) {
      let minD = Infinity;
      for (const other of this.players.values()) {
        if (other.id === p.id || !other.alive) continue;
        minD = Math.min(minD, Math.hypot(sp.x - other.x, sp.y - other.y));
      }
      if (minD > bestScore) {
        bestScore = minD;
        bestSp = sp;
      }
    }
    p.x = bestSp.x;
    p.y = bestSp.y;
    p.vx = 0;
    p.vy = 0;
    p.alive = true;
    p.invuln = 1.45;
    p.frozenTimer = 0;
    p.bladesHeld = p.maxBlades;
    this.blades = this.blades.filter((b) => b.ownerId !== p.id);
    this.fx.shockwave(p.x, p.y, p.palette.light, 48, 0.32);
  }

  // --- Mode 1: Bento Brawl Rules ---

  _stepBrawlRules(dt) {
    // Sudden Death sizzling border if round drags on!
    if (this.roundTime >= BRAWL_SUDDEN_DEATH) {
      if (this.suddenDeathInset === 0) {
        this.audio.setIntensity?.({ inMatch: true, intense: true });
        this.audio.sizzle?.();
        this.fx.callout(TABLE.cx, TABLE.cy, "SUDDEN DEATH!", "#ff4757", 1.5, 1.3);
      }
      this.suddenDeathInset = Math.min(185, this.suddenDeathInset + dt * 16);
    }

    const alive = [...this.players.values()].filter((p) => p.alive);
    if (alive.length <= 1) {
      const winner = alive[0] || null;
      if (winner) {
        winner.score++;
        winner.stats.roundWins++;
        this.roundBanner = `${winner.name} TAKES THE PLATE!`;
        this.roundBannerColor = winner.palette.light;
        this.audio.roundWin?.();
      } else {
        this.roundBanner = "SIZZLING TIE!";
        this.roundBannerColor = "#ffc83d";
      }
      this.onHudChange();

      // Check match win!
      const sorted = [...this.players.values()].sort((a, b) => b.score - a.score || b.stats.slices - a.stats.slices);
      if (sorted[0] && sorted[0].score >= this.targetScore) {
        this._finishMatch(sorted[0]);
      } else {
        this.phase = "round_end";
        this.phaseTimer = 2.4;
        this._broadcastMeta();
        this.onPhaseChange(this.phase);
      }
    }
  }

  // --- Mode 2: Golden Dumpling Rules ---

  _stepDumplingMode(dt) {
    this.matchTime = Math.max(0, this.matchTime - dt);
    if (this.matchTime <= 15) {
      this.audio.setIntensity?.({ inMatch: true, intense: true });
    }

    const dp = this.dumpling;
    if (!dp) return;
    dp.bob += dt * 5;
    if (dp.pickupLock > 0) dp.pickupLock -= dt;

    if (dp.holderId) {
      const holder = this.players.get(dp.holderId);
      if (!holder || !holder.alive) {
        dp.holderId = null;
        dp.holdTime = 0;
      } else {
        dp.x = holder.x;
        dp.y = holder.y - 26;
        dp.holdTime += dt;
        dp.scoreTick += dt;
        const golden = dp.holdTime >= 5.0;
        const interval = golden ? 0.55 : 0.85;
        if (dp.scoreTick >= interval) {
          dp.scoreTick -= interval;
          holder.score++;
          holder.stats.dumplingPts++;
          this.audio.dumplingTick?.(golden);
          this.fx.burst(holder.x, holder.y - 26, "#ffc83d", 5, 85, 0.3);
          this.onHudChange();
          if (holder.score >= DUMPLING_TARGET) {
            this._finishMatch(holder);
            return;
          }
        }
      }
    } else {
      // Dropped dumpling bounces gently across table & rides conveyors!
      const belt = this._conveyorVel(dp.x, dp.y);
      if (belt) { dp.x += belt.vx * dt; dp.y += belt.vy * dt; }
      dp.x += dp.vx * dt;
      dp.y += dp.vy * dt;
      dp.vx *= Math.pow(0.18, dt);
      dp.vy *= Math.pow(0.18, dt);
      dp.x = clamp(dp.x, TABLE.left + 26, TABLE.right - 26);
      dp.y = clamp(dp.y, TABLE.top + 26, TABLE.bottom - 26);
      for (const r of this.getSolidWalls()) {
        const push = circleRectPush(dp.x, dp.y, 18, r);
        if (push) { dp.x += push.x; dp.y += push.y; dp.vx *= -0.6; dp.vy *= -0.6; }
      }

      if (dp.pickupLock <= 0) {
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          if (Math.hypot(p.x - dp.x, p.y - dp.y) <= PLAYER_R + 22) {
            dp.holderId = p.id;
            dp.holdTime = 0;
            dp.scoreTick = 0;
            this.audio.powerup?.();
            this.fx.shockwave(p.x, p.y, "#ffc83d", 58, 0.35);
            this.fx.callout(p.x, p.y - 30, `${p.name} HAS THE DUMPLING!`, "#ffc83d", 1.05, 0.95);
            break;
          }
        }
      }
    }

    if (this.matchTime <= 0) {
      const sorted = [...this.players.values()].sort((a, b) => b.score - a.score || b.stats.slices - a.stats.slices);
      this._finishMatch(sorted[0] || null);
    }
  }

  // --- Mode 3: Co-Op Chef's Rush ---

  _spawnCoopWave(waveNum) {
    this.wave = waveNum;
    this.waveBannerTimer = 2.2;
    this.enemyShots = [];
    this.telegraphs = [];
    const scale = Math.max(1, Math.floor(this.players.size / 2));

    const spawnAtEdge = (type, extra = {}) => {
      const side = Math.floor(Math.random() * 4);
      let x = TABLE.cx;
      let y = TABLE.top + 36;
      if (side === 0) { x = TABLE.left + 80 + Math.random() * (TABLE.w - 160); y = TABLE.top + 36; }
      else if (side === 1) { x = TABLE.left + 80 + Math.random() * (TABLE.w - 160); y = TABLE.bottom - 36; }
      else if (side === 2) { x = TABLE.left + 36; y = TABLE.top + 80 + Math.random() * (TABLE.h - 160); }
      else { x = TABLE.right - 36; y = TABLE.top + 80 + Math.random() * (TABLE.h - 160); }

      const e = {
        id: this.nextEnemyId++,
        type,
        x,
        y,
        vx: 0,
        vy: 0,
        r: type === "boss" ? 44 : type === "whisk" ? 21 : 18,
        hp: type === "boss" ? extra.hp : type === "whisk" ? 2 : 1,
        maxHp: type === "boss" ? extra.hp : type === "whisk" ? 2 : 1,
        facing: 0,
        timer: 0.9 + Math.random() * 0.9,
        state: "chase",
        stateTimer: 0,
        hitCd: 0,
        flash: 0,
        frozenTimer: 0,
        spin: 0,
        bossName: extra.bossName || "",
      };
      this.enemies.push(e);
      this.fx.shockwave(x, y, type === "boss" ? "#ff4757" : "#ffc83d", type === "boss" ? 90 : 42, 0.4);
      return e;
    };

    if (waveNum === 1) {
      for (let i = 0; i < 3 + scale; i++) spawnAtEdge("chopper");
      for (let i = 0; i < 2; i++) spawnAtEdge("pepper");
    } else if (waveNum === 2) {
      for (let i = 0; i < 4 + scale; i++) spawnAtEdge("chopper");
      for (let i = 0; i < 2; i++) spawnAtEdge("pepper");
      for (let i = 0; i < 2; i++) spawnAtEdge("whisk");
    } else if (waveNum === 3) {
      const b = spawnAtEdge("boss", { hp: 14 + this.players.size * 3, bossName: "IRON SKILLET" });
      b.x = TABLE.cx; b.y = TABLE.top + 78;
      this.boss = b;
      for (let i = 0; i < 2; i++) spawnAtEdge("chopper");
      spawnAtEdge("pepper");
      this.audio.bossAlarm?.();
      this.audio.setIntensity?.({ inMatch: true, intense: true });
    } else if (waveNum === 4) {
      for (let i = 0; i < 5 + scale; i++) spawnAtEdge("chopper");
      for (let i = 0; i < 3; i++) spawnAtEdge("pepper");
      for (let i = 0; i < 3; i++) spawnAtEdge("whisk");
    } else {
      const b = spawnAtEdge("boss", { hp: 20 + this.players.size * 4, bossName: "GRAND MASTER CLEAVER" });
      b.x = TABLE.cx; b.y = TABLE.top + 82;
      this.boss = b;
      for (let i = 0; i < 2; i++) spawnAtEdge("pepper");
      for (let i = 0; i < 2; i++) spawnAtEdge("whisk");
      this.audio.bossAlarm?.();
      this.audio.setIntensity?.({ inMatch: true, intense: true });
    }

    this.fx.callout(
      TABLE.cx,
      TABLE.cy - 40,
      this.boss ? `WAVE ${waveNum} · ${this.boss.bossName}!` : `WAVE ${waveNum} / ${this.maxWaves}`,
      this.boss ? "#ff5a6e" : "#ffc83d",
      1.35,
      1.5
    );
  }

  _stepCoopMode(dt) {
    if (this.waveBannerTimer > 0) this.waveBannerTimer -= dt;
    const alivePlayers = [...this.players.values()].filter((p) => p.alive);
    if (alivePlayers.length === 0) {
      this.coopVictory = false;
      const mvp = [...this.players.values()].sort((a, b) => b.score - a.score)[0] || null;
      this._finishMatch(mvp);
      return;
    }

    const walls = this.getSolidWalls();

    // Update telegraphed Boss Chop Lanes
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const lane = this.telegraphs[i];
      lane.timer -= dt;
      if (lane.timer <= 0) {
        // SLAM!
        this.audio.explosion?.();
        this.fx.shake(15);
        this.fx.flash("#ff5a6e", 0.22);
        for (const p of alivePlayers) {
          if (Math.abs(p.x - lane.cx) < lane.w / 2 + PLAYER_R * 0.6 && Math.abs(p.y - lane.cy) < lane.h / 2 + PLAYER_R * 0.6) {
            this._slicePlayer(p, null, 0, { reason: "CHOPPED!" });
          }
        }
        this.telegraphs.splice(i, 1);
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitCd > 0) e.hitCd -= dt;
      if (e.flash > 0) e.flash -= dt;
      e.spin += dt * (e.type === "whisk" && e.state === "charge" ? 26 : 8);

      if (e.frozenTimer > 0) {
        e.frozenTimer -= dt;
        continue;
      }

      // Nearest alive player
      let nearest = alivePlayers[0];
      let minD = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < minD) { minD = d; nearest = p; }
      }
      const ang = Math.atan2(nearest.y - e.y, nearest.x - e.x);
      e.facing = ang;

      if (e.type === "chopper") {
        e.timer -= dt;
        if (e.state === "windup") {
          e.stateTimer -= dt;
          e.vx *= 0.9; e.vy *= 0.9;
          if (e.stateTimer <= 0) {
            e.state = "lunge";
            e.stateTimer = 0.34;
            e.vx = Math.cos(ang) * 440;
            e.vy = Math.sin(ang) * 440;
          }
        } else if (e.state === "lunge") {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) { e.state = "chase"; e.timer = 1.4; }
        } else {
          e.vx += (Math.cos(ang) * 165 - e.vx) * Math.min(1, 6 * dt);
          e.vy += (Math.sin(ang) * 165 - e.vy) * Math.min(1, 6 * dt);
          if (minD < 185 && e.timer <= 0) {
            e.state = "windup";
            e.stateTimer = 0.38;
          }
        }
      } else if (e.type === "pepper") {
        const wantD = 255;
        const radial = minD < wantD ? -1 : 1;
        e.vx += (Math.cos(ang) * 115 * radial - Math.sin(ang) * 85 - e.vx) * Math.min(1, 5 * dt);
        e.vy += (Math.sin(ang) * 115 * radial + Math.cos(ang) * 85 - e.vy) * Math.min(1, 5 * dt);
        e.timer -= dt;
        if (e.timer <= 0) {
          e.timer = 2.1;
          this.enemyShots.push({
            x: e.x + Math.cos(ang) * 20,
            y: e.y + Math.sin(ang) * 20,
            vx: Math.cos(ang) * 340,
            vy: Math.sin(ang) * 340,
            r: 9,
            friendly: false,
            ownerId: null,
            color: "#ff9b42",
            life: 4.0,
          });
        }
      } else if (e.type === "whisk") {
        e.timer -= dt;
        if (e.state === "windup") {
          e.stateTimer -= dt;
          e.vx *= 0.88; e.vy *= 0.88;
          if (e.stateTimer <= 0) {
            e.state = "charge";
            e.stateTimer = 0.72;
            e.vx = Math.cos(ang) * 430;
            e.vy = Math.sin(ang) * 430;
          }
        } else if (e.state === "charge") {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) { e.state = "chase"; e.timer = 1.65; }
        } else {
          e.vx += (Math.cos(ang) * 135 - e.vx) * Math.min(1, 5 * dt);
          e.vy += (Math.sin(ang) * 135 - e.vy) * Math.min(1, 5 * dt);
          if (e.timer <= 0) {
            e.state = "windup";
            e.stateTimer = 0.52;
          }
        }
      } else if (e.type === "boss") {
        this._stepBoss(e, nearest, ang, dt);
      }

      e.x = clamp(e.x + e.vx * dt, TABLE.left + e.r, TABLE.right - e.r);
      e.y = clamp(e.y + e.vy * dt, TABLE.top + e.r, TABLE.bottom - e.r);
      if (e.type !== "boss") {
        for (const r of walls) {
          const push = circleRectPush(e.x, e.y, e.r, r);
          if (push) { e.x += push.x; e.y += push.y; }
        }
      }

      // Enemy contact damages players (unless stunned!)
      if (e.state !== "stunned") {
        for (const p of alivePlayers) {
          if (Math.hypot(p.x - e.x, p.y - e.y) < PLAYER_R + e.r - 3) {
            this._slicePlayer(p, null, ang, { reason: e.type === "boss" ? "CLEAVERED!" : "CHOPPED!" });
          }
        }
      }
    }

    // Update enemy projectiles (including player-parried peppercorns!)
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const s = this.enemyShots[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life <= 0 || s.x < TABLE.left || s.x > TABLE.right || s.y < TABLE.top || s.y > TABLE.bottom) {
        this.enemyShots.splice(i, 1);
        continue;
      }
      if (s.friendly) {
        const owner = this.players.get(s.ownerId);
        let hit = false;
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + s.r + 3) {
            if (e.type === "boss") {
              e.state = "stunned";
              e.stateTimer = 1.9;
              this.fx.callout(e.x, e.y - 54, "STUNNED! 3× DMG!", "#ffc83d", 1.25, 1.1);
            }
            this._damageEnemy(e, owner, 3, Math.atan2(s.vy, s.vx));
            hit = true;
            break;
          }
        }
        if (hit) this.enemyShots.splice(i, 1);
      } else {
        for (const p of alivePlayers) {
          if (Math.hypot(p.x - s.x, p.y - s.y) < PLAYER_R + s.r - 2) {
            this._slicePlayer(p, null, Math.atan2(s.vy, s.vx), { reason: "PEPPERED!" });
            this.enemyShots.splice(i, 1);
            break;
          }
        }
      }
    }

    // Check wave completion!
    if (this.enemies.length === 0) {
      // Auto Re-Plate any downed friends between waves!
      for (const p of this.players.values()) {
        if (!p.alive) this._reviveCoopTeammate(p, null);
      }
      if (this.wave >= this.maxWaves) {
        this.coopVictory = true;
        this.audio.roundWin?.();
        const mvp = [...this.players.values()].sort((a, b) => b.score - a.score)[0] || null;
        this._finishMatch(mvp);
      } else {
        this.audio.roundWin?.();
        this._spawnCrate();
        this._spawnCoopWave(this.wave + 1);
        this.onHudChange();
      }
    }
  }

  _stepBoss(b, target, ang, dt) {
    if (b.state === "stunned") {
      b.stateTimer -= dt;
      b.vx *= 0.85; b.vy *= 0.85;
      if (b.stateTimer <= 0) { b.state = "chase"; b.timer = 1.6; }
      return;
    }

    b.timer -= dt;
    if (b.state === "charge") {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) {
        b.state = "stunned";
        b.stateTimer = 1.35; // Brief opening window after charging!
      }
      return;
    }

    // Slow ominous hover chase
    b.vx += (Math.cos(ang) * 115 - b.vx) * Math.min(1, 3.5 * dt);
    b.vy += (Math.sin(ang) * 115 - b.vy) * Math.min(1, 3.5 * dt);

    if (b.timer <= 0) {
      const roll = Math.random();
      if (roll < 0.38) {
        // Telegraphed CHOP LANE!
        const horiz = Math.random() < 0.5;
        this.telegraphs.push({
          cx: horiz ? TABLE.cx : clamp(target.x, TABLE.left + 90, TABLE.right - 90),
          cy: horiz ? clamp(target.y, TABLE.top + 90, TABLE.bottom - 90) : TABLE.cy,
          w: horiz ? TABLE.w : 112,
          h: horiz ? 112 : TABLE.h,
          timer: 1.05,
          maxTimer: 1.05,
        });
        this.audio.bossAlarm?.();
        b.timer = 2.4;
      } else if (roll < 0.72) {
        // Parriable Peppercorn Ring!
        const count = this.wave >= 5 ? 8 : 6;
        for (let k = 0; k < count; k++) {
          const a = ang + (k / count) * Math.PI * 2;
          this.enemyShots.push({
            x: b.x + Math.cos(a) * 46,
            y: b.y + Math.sin(a) * 46,
            vx: Math.cos(a) * 290,
            vy: Math.sin(a) * 290,
            r: 10,
            friendly: false,
            ownerId: null,
            color: "#ffc83d",
            life: 4.5,
          });
        }
        b.timer = 2.3;
      } else {
        // Whirlwind Charge!
        b.state = "charge";
        b.stateTimer = 0.85;
        b.vx = Math.cos(ang) * 450;
        b.vy = Math.sin(ang) * 450;
        this.fx.callout(b.x, b.y - 52, "INCOMING!", "#ff5a6e", 1.05, 0.8);
        b.timer = 2.6;
      }
    }
  }

  _damageEnemy(e, attacker, dmg, hitAng) {
    e.hp -= dmg;
    e.flash = 0.16;
    if (attacker) {
      attacker.score += e.type === "boss" ? dmg * 10 : 0;
      if (e.type === "boss") attacker.stats.bossDamage += dmg;
      attacker.pendingHaptic = "slice";
    }
    this.audio.slice?.(e.type === "boss" ? 2 : 1);
    this.fx.burst(e.x, e.y, e.type === "boss" ? "#ffc83d" : "#d8e6f2", 10, 210, 0.35);

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) this.enemies.splice(idx, 1);
      if (this.boss === e) this.boss = null;
      if (attacker) {
        attacker.stats.slices++;
        attacker.score += e.type === "boss" ? 50 : 20;
      }
      this.fx.freeze(e.type === "boss" ? 0.08 : 0.032);
      this.fx.shake(e.type === "boss" ? 16 : 7);
      this.fx.shockwave(e.x, e.y, "#ffc83d", e.type === "boss" ? 120 : 48, 0.35);
      if (e.type === "boss") {
        this.audio.explosion?.();
        this.fx.callout(e.x, e.y - 30, `${e.bossName} SLICED!`, "#ffc83d", 1.4, 1.3);
      }
      this.onHudChange();
    } else {
      e.vx += Math.cos(hitAng) * 140;
      e.vy += Math.sin(hitAng) * 140;
      this.onHudChange();
    }
  }

  _reviveCoopTeammate(mate, rescuer) {
    mate.alive = true;
    mate.needsRevive = false;
    mate.reviveProg = 0;
    mate.invuln = 1.6;
    mate.bladesHeld = mate.maxBlades;
    this.slicedHalves = this.slicedHalves.filter((h) => h.ownerId !== mate.id);
    if (rescuer) {
      rescuer.stats.revives++;
      rescuer.score += 30;
      rescuer.pendingHaptic = "revive";
    }
    mate.pendingHaptic = "revive";
    this.audio.revive?.();
    this.fx.shockwave(mate.x, mate.y, "#4ef5a3", 68, 0.42);
    this.fx.burst(mate.x, mate.y, "#9bf7bf", 16, 210, 0.45);
    this.fx.callout(mate.x, mate.y - 26, "RE-PLATED!", "#4ef5a3", 1.2, 1.0);
    this.onHudChange();
  }

  // --- Match End & Dynamic Awards ---

  _finishMatch(winner) {
    this.phase = "match_end";
    this.paused = false;
    this.matchWinner = winner;
    this.awards = this._computeAwards();
    this.audio.setIntensity?.({ inMatch: false, intense: false });
    this.audio.roundWin?.();
    this._broadcastMeta();
    this.onPhaseChange(this.phase);
    this.onHudChange();
  }

  _computeAwards() {
    const list = [...this.players.values()];
    if (!list.length) return [];
    const awards = [];
    const bestBy = (fn) => [...list].sort((a, b) => fn(b) - fn(a))[0];

    const chef = bestBy((p) => p.stats.slices);
    if (chef && chef.stats.slices > 0) {
      awards.push({ icon: "🔪", title: "Master Chef", player: chef, detail: `${chef.stats.slices} crisp slices` });
    }

    const parrier = bestBy((p) => p.stats.parries);
    if (parrier && parrier.stats.parries > 0) {
      awards.push({ icon: "⚔️", title: "Steel Reflexes", player: parrier, detail: `${parrier.stats.parries} parries & clashes` });
    }

    const wizard = bestBy((p) => p.stats.recallSlices);
    if (wizard && wizard.stats.recallSlices > 0) {
      awards.push({ icon: "🧲", title: "Boomerang Wizard", player: wizard, detail: `${wizard.stats.recallSlices} recall backstabs` });
    }

    if (this.mode === "dumpling") {
      const monarch = bestBy((p) => p.stats.dumplingPts);
      if (monarch && monarch.stats.dumplingPts > 0) {
        awards.push({ icon: "🥟", title: "Dumpling Monarch", player: monarch, detail: `${monarch.stats.dumplingPts} golden pts` });
      }
    } else if (this.mode === "coop") {
      const sous = bestBy((p) => p.stats.revives);
      if (sous && sous.stats.revives > 0) {
        awards.push({ icon: "💚", title: "Head Sous-Chef", player: sous, detail: `${sous.stats.revives} teammates re-plated` });
      }
      const slayer = bestBy((p) => p.stats.bossDamage);
      if (slayer && slayer.stats.bossDamage > 0) {
        awards.push({ icon: "🍳", title: "Boss Carver", player: slayer, detail: `${slayer.stats.bossDamage} boss hits` });
      }
    }

    const greedy = bestBy((p) => p.stats.powersPicked);
    if (greedy && greedy.stats.powersPicked > 0 && awards.length < 4) {
      awards.push({ icon: "🌶️", title: "Spice Collector", player: greedy, detail: `${greedy.stats.powersPicked} power-ups stacked` });
    }

    const dodger = bestBy((p) => p.stats.closeCalls);
    if (dodger && dodger.stats.closeCalls > 0 && awards.length < 4) {
      awards.push({ icon: "💨", title: "Slippery Snack", player: dodger, detail: `${dodger.stats.closeCalls} close-call dashes` });
    }

    return awards.slice(0, 4);
  }

  // --- Network Sync to Phone Controllers ---

  _sendYou(p) {
    if (p.isBot || p.isKeyboard) return;
    this.onSendPlayer(p.id, {
      to: p.id,
      t: "you",
      id: p.id,
      name: p.name,
      colorIdx: p.colorIdx,
      charIdx: p.charIdx,
      ready: p.ready,
    });
  }

  _broadcastMeta() {
    const modeObj = GAME_MODES.find((m) => m.id === this.mode) || GAME_MODES[0];
    const arenaLabel = this.arenaMode === "rotate"
      ? "🎲 Rotate All"
      : `${ARENAS[this.arenaMode]?.name || this.arena.name}`;
    this.onBroadcast({
      to: "all",
      t: "meta",
      phase: this.phase,
      paused: this.paused,
      mode: this.mode,
      modeName: modeObj.name,
      arenaMode: this.arenaMode,
      arenaLabel,
      arenaName: this.arena.name,
      vipId: this.getVipId(),
      players: this.players.size,
      bots: [...this.players.values()].filter((p) => p.isBot).length,
      winnerName: this.matchWinner?.name || "",
      coopVictory: this.coopVictory,
    });
  }

  sendStatus() {
    for (const p of this.players.values()) {
      if (p.isBot || p.isKeyboard || !p.connected) continue;
      const outBlades = this.blades.filter((b) => b.ownerId === p.id);
      const canBomb = p.powers.includes("bomb") && outBlades.some((b) => (b.state === "fly" || b.state === "return") && !b.bombUsed);
      const maxCd = p.powers.includes("ghost") ? GHOST_DASH_CD : DASH_CD;
      const chargePct = p.charging ? clamp((p.chargeTime - CHARGE_THRESHOLD) / (CHARGE_FULL - CHARGE_THRESHOLD), 0, 1) : 0;

      this.onSendPlayer(p.id, {
        to: p.id,
        t: "st",
        phase: this.phase,
        paused: this.paused,
        mode: this.mode,
        alive: p.alive,
        needsRevive: p.needsRevive,
        score: p.score,
        targetScore: this.mode === "dumpling" ? DUMPLING_TARGET : this.targetScore,
        bladesHeld: p.bladesHeld,
        maxBlades: p.maxBlades,
        bladesOut: outBlades.length,
        canBomb,
        charging: p.charging,
        charge: Math.round(chargePct * 100) / 100,
        dashPct: Math.round((1 - clamp(p.dashCooldown / maxCd, 0, 1)) * 100) / 100,
        powers: p.powers,
        frozen: p.frozenTimer > 0,
        hasDumpling: this.dumpling?.holderId === p.id,
        dumplingGolden: this.dumpling?.holderId === p.id && this.dumpling.holdTime >= 5,
        clock: this.mode === "dumpling" ? Math.ceil(this.matchTime) : this.roundNum,
        wave: this.wave,
        haptic: p.pendingHaptic,
      });
      p.pendingHaptic = null;
    }
  }
}
