import { FxManager } from "/shared/fx.js";
import { findVipId, nextFreeIndex, nextFreeSlot, sanitizeName } from "/shared/roster.js";
import { CHEERS, COLORS, LOOKS, MODES, POOLS, TEAMS } from "../shared/constants.js";
import { think } from "./ai.js";
import { FIELD, WARMUP } from "./levels.js";
import { advancePlay, distance, inputFor, makeItem, pigment, positionPlayer, rivals } from "./play.js";

const freshStats = () => ({
  goals: 0, assists: 0, assist: null, passes: 0, blocks: 0, steals: 0, catches: 0,
  possession: 0, rescues: 0, boosts: 0, travel: 0, banks: 0,
});
const validIndex = (index, list) => Number.isInteger(index) && index >= 0 && index < list.length;
export const KEYBOARD = "host-kb";

export class SplashGame {
  constructor(audio) {
    this.audio = audio;
    this.fx = new FxManager();
    this.players = new Map();
    this.swimmers = [];
    this.botId = 0;
    this.mode = this.pool = this.clock = 0;
    this.nest = {};
    this.returnToLobby();
  }

  get vip() { return findVipId(this.players); }
  get field() { return this.phase === "lobby" ? WARMUP : FIELD; }
  get activePool() { return this.phase === "lobby" ? 0 : this.pool; }
  get online() { return [...this.players.values()].filter(player => player.connected); }
  get bots() { return this.online.filter(player => player.isBot); }

  sync() {
    const vip = this.vip;
    const online = this.online;
    this.send?.({
      to: "all", t: "meta", phase: this.phase, paused: this.paused, mode: this.mode, pool: this.pool,
      count: online.length, bots: this.bots.length, target: this.target, result: this.result,
    });
    for (const player of online) {
      if (player.isBot || player.isKeyboard) continue;
      this.send?.({
        to: player.id, t: "you", name: player.name, color: player.color, look: player.look,
        team: player.team, ready: player.ready, active: player.active, vip: player.id === vip,
      });
    }
    this.onChange?.();
  }

  sendStatus() {
    const owner = this.items[0].owner;
    const canSteal = player => !!owner && !owner.shield && !owner.guard && !player.dashCd &&
      rivals(this, owner, player) && distance(owner, player) < 217;
    for (const player of this.swimmers) {
      if (player.isBot || player.isKeyboard || !player.connected) continue;
      this.send?.({
        to: player.id, t: "st", time: Math.ceil(this.seconds), score: this.score, saved: this.saved,
        steal: canSteal(player), pressure: player === owner && this.swimmers.some(canSteal),
        possession: Math.floor(player.possession), carry: !!player.item, dash: player.dashCd,
        grab: player.grabCd, shield: player.shieldCd, stun: player.stun, charge: player.charge,
        steals: player.steals, countdown: Math.ceil(this.timer), overtime: this.overtime,
      });
    }
  }

  addPlayer(id, { isKeyboard = false, isBot = false, auto = false } = {}) {
    if (this.players.has(id)) return;
    const inMatch = this.phase !== "lobby" && this.phase !== "match_end";
    const replace = !isBot && this.bots.at(-1);
    if (inMatch && replace) {
      this.players.delete(replace.id);
      Object.assign(replace, { id, isBot: false, auto: false, ready: true });
      inputFor(replace, {});
      this.players.set(id, replace);
    } else {
      if (this.online.length >= 8) {
        if (isKeyboard || isBot) return;
        if (replace && !inMatch) this.players.delete(replace.id);
        else if (this.phase === "lobby") this.players.delete(KEYBOARD);
      }
      const slot = nextFreeSlot(this.players);
      const look = nextFreeIndex(this.players, "look", LOOKS.length);
      const color = nextFreeIndex(this.players, "color", COLORS.length);
      const player = {
        id, slot, isKeyboard, isBot, auto, color, look, name: isKeyboard ? "KEYS" : LOOKS[look].toUpperCase(),
        connected: true, ready: isKeyboard || isBot, active: false, team: 0, lastReact: -1, ...freshStats(),
      };
      positionPlayer(player, 0, 0);
      this.players.set(id, player);
    }
    if (auto) return;
    this.audio.playerJoin();
    if (this.phase === "lobby") this.lineUp();
    this.sync();
  }

  setPlayerConnected(id, connected) {
    const player = this.players.get(id);
    if (!player) return;
    player.connected = connected;
    player.ready = false;
    inputFor(player, {});
    player.wantAction = player.wantDash = false;
    if (this.phase === "lobby") this.lineUp();
    this.sync();
  }

  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;
    this.players.delete(id);
    if (this.phase === "lobby") this.lineUp();
    else if (player.active) {
      Object.assign(player, { id: `bot-${++this.botId}`, isBot: true, connected: true, auto: true });
      this.players.set(player.id, player);
    }
    this.sync();
  }

  addBot() {
    if (this.phase === "lobby") this.addPlayer(`bot-${++this.botId}`, { isBot: true });
  }

  removeBot() {
    if (this.phase === "lobby" && this.bots.length) this.removePlayer(this.bots.at(-1).id);
  }

  select(option, index) {
    if (this.phase !== "lobby") return;
    if (option === "mode" && validIndex(index, MODES)) {
      this.mode = index;
      this.lineUp();
    } else if (option === "pool" && validIndex(index, POOLS)) this.pool = index;
    else return;
    this.audio.uiClick();
    this.sync();
  }

  handlePlayerMessage(id, data) {
    const player = this.players.get(id);
    if (!player?.connected || !data) return;
    if (data.t === "in" && player.active) inputFor(player, data);
    if (data.t === "custom" && this.phase === "lobby") {
      if (validIndex(data.look, LOOKS)) {
        if (player.name === LOOKS[player.look].toUpperCase()) player.name = LOOKS[data.look].toUpperCase();
        player.look = data.look;
      }
      if (validIndex(data.color, COLORS)) player.color = data.color;
      player.name = sanitizeName(data.name, 9) || player.name;
      if (typeof data.ready === "boolean") player.ready = data.ready;
      this.sync();
    }
    if (data.t === "react" && CHEERS.includes(data.emoji) && this.clock - player.lastReact > 0.6) {
      this.fx.reaction(player.name, pigment(player), data.emoji);
      player.lastReact = this.clock;
    }
    if (data.t !== "vip" || id !== this.vip) return;
    switch (data.cmd) {
      case "mode": case "pool": this.select(data.cmd, data.value); break;
      case "add": this.addBot(); break;
      case "remove": this.removeBot(); break;
      case "start": this.startMatch(); break;
      case "pause": this.togglePause(); break;
      case "lobby": if (this.paused || this.phase === "match_end") this.returnToLobby(); break;
    }
  }

  lineUp() {
    const online = this.online.sort((first, second) => Number(first.isBot) - Number(second.isBot));
    if (online.length > 8) {
      const extra = this.bots.at(-1)?.id ?? KEYBOARD;
      this.players.delete(extra);
      return this.lineUp();
    }
    this.swimmers = online;
    for (const player of this.players.values()) player.active = player.connected;
    this.swimmers.forEach((player, index) => {
      Object.assign(player, freshStats(), { team: index % 2 });
    });
    this.target = MODES[this.mode].target ?? (7 + this.swimmers.length * 9);
    this.resetField();
  }

  resetField() {
    const { left, right, cx, cy } = this.field;
    const lobby = this.phase === "lobby";
    this.fx.clearAll();
    this.swimmers.forEach((player, index) => {
      const count = Math.ceil((this.swimmers.length - player.team) / 2);
      const seat = Math.floor(index / 2);
      const row = lobby ? seat % 2 : seat;
      const rows = lobby ? Math.min(2, count - (seat - row)) : count;
      const offset = (row - (rows - 1) / 2) * (lobby ? 106 : 116);
      const inset = lobby ? (count <= 2 ? 139 : seat < 2 ? 76 : 218) : 238 - (row % 2) * 82;
      const heldInput = player.input;
      positionPlayer(player, player.team ? right - inset : left + inset, cy + offset);
      player.input = heldInput;
      player.assist = null;
    });
    this.nest = { x: cx, y: cy };
    this.items = this.mode === 2
      ? Array.from({ length: lobby ? 3 : Math.min(9, this.swimmers.length + 3) }, (_, index) => this.duck(index))
      : [makeItem(cx, cy)];
  }

  duck(index) {
    const { left, top, right, bottom } = this.field;
    const inset = 40 + Math.random() * (this.phase === "lobby" ? 80 : 180);
    const x = index % 2 ? left + inset : right - inset;
    const y = top + 38 + Math.random() * (bottom - top - 76);
    return { ...makeItem(x, y), vx: (Math.random() - 0.5) * 180, vy: (Math.random() - 0.5) * 190 };
  }

  returnToLobby() {
    for (const player of this.players.values()) {
      if (player.auto) this.players.delete(player.id);
      player.ready = player.isKeyboard || player.isBot;
    }
    this.phase = "lobby";
    this.result = this.banner = "";
    this.timer = this.saved = this.seconds = 0;
    this.paused = this.overtime = this.audio.finale = false;
    this.score = [0, 0];
    this.lineUp();
    this.sync();
  }

  startMatch() {
    if (this.phase !== "lobby" && this.phase !== "match_end") return;
    for (const player of this.players.values()) {
      if (player.auto) this.players.delete(player.id);
    }
    const count = Math.min(8, this.online.length);
    if (!count) this.addPlayer(KEYBOARD, { isKeyboard: true });
    const size = Math.max(1, count);
    const desired = size === 1 ? (this.mode === 2 ? 2 : 4) : size + (this.mode === 0 ? size % 2 : 0);
    while (this.online.length < desired) this.addPlayer(`bot-${++this.botId}`, { isBot: true, auto: true });
    this.phase = "countdown";
    this.result = this.banner = "";
    this.paused = this.overtime = this.audio.finale = false;
    this.timer = 3;
    this.saved = 0;
    this.score = [0, 0];
    this.seconds = MODES[this.mode].time;
    this.lineUp();
    this.audio.play("tick");
    this.sync();
  }

  togglePause() {
    if (this.phase === "lobby" || this.phase === "match_end") return;
    this.paused = !this.paused;
    this.sync();
  }

  goal(team, item) {
    const player = item.last;
    this.fx.flash(TEAMS[team].color, 0.21);
    this.fx.shake(7);
    this.fx.freeze(0.055);
    this.fx.burst(item.x, item.y, TEAMS[team].color, 58, 430, 1.2);
    this.fx.shockwave(item.x, item.y, "#fff", 200, 0.55);
    this.audio.play("goal");
    if (this.phase === "lobby") {
      this.fx.callout(item.x, item.y - 48, "GOAL!", "#ffeb52");
      Object.assign(item, makeItem(this.field.cx, this.field.cy));
      return;
    }
    this.score[team]++;
    if (player.team === team) {
      player.goals++;
      if (item.banks) player.banks++;
      if (player.assist) player.assist.assists++;
    }
    this.banner = player.team !== team ? "Own goal!" : item.banks ? "Bank shot!" : `${player.name} scores!`;
    this.scored = team;
    this.phase = "round_end";
    this.timer = 2;
    this.sync();
  }

  rescue(item, player) {
    if (this.phase === "playing" && this.saved >= this.target) return;
    if (item.owner) {
      player.item = null;
      player.charging = false;
      player.charge = 0;
    }
    player.rescues++;
    this.saved++;
    this.fx.shockwave(this.nest.x, this.nest.y, "#ffea5c", 88, 0.38);
    this.fx.burst(item.x, item.y, "#fff184", 12, 180, 0.42);
    this.fx.callout(this.nest.x, this.nest.y - 64, "+1", "#ffef72");
    this.audio.play("rescue");
    Object.assign(item, this.duck(this.saved));
  }

  finish() {
    this.phase = "match_end";
    this.paused = this.audio.finale = false;
    this.winningTeam = this.score[0] > this.score[1] ? 0 : 1;
    const points = player => this.mode === 2 ? player.rescues : this.mode === 1 ? player.possession :
      (player.team === this.winningTeam ? 1000 : 0) + player.goals * 5 + player.assists * 3 + player.steals + player.blocks;
    this.ranking = [...this.swimmers].sort((first, second) => points(second) - points(first));
    this.result = this.mode === 0 ? `${TEAMS[this.winningTeam].name} wins!` : this.mode === 1 ?
      `${this.ranking[0].name} wins!` : this.saved >= this.target ? "All rescued!" : "Time's up!";
    this.awards = this.getAwards();
    this.audio.play(this.mode === 2 && this.saved < this.target ? "end" : "win");
    this.sync();
  }

  getAwards() {
    const stats = [
      ["rescues", "Lifeguard", "rescues", "\ud83e\udd86"], ["banks", "Off the wall", "bank shots", "\ud83c\udfaf"],
      ["goals", "Golden fin", "goals", "\u2b50"], ["possession", "Ball magnet", "seconds", "\ud83d\udc51"],
      ["assists", "Team spirit", "assists", "\ud83e\udd1d"], ["steals", "Pickpocket", "steals", "\ud83e\udde4"],
      ["blocks", "Brick wall", "blocks", "\ud83e\uddf1"], ["boosts", "Speedster", "dashes", "\u26a1"],
      ["catches", "Safe hands", "catches", "\ud83d\udc50"], ["travel", "Marathon", "metres", "\ud83c\udf0a"],
    ];
    const awards = [];
    for (const [key, title, unit, icon] of stats) {
      const player = this.ranking.reduce((best, current) => current[key] > best[key] ? current : best);
      const value = Math.floor(player[key] / (key === "travel" ? 36 : 1));
      const label = value === 1 ? unit.replace(/(sh|ch)es$|s$/, "$1") : unit;
      if (value) awards.push({ title, player, detail: `${value} ${label}`, icon });
      if (awards.length === 3) break;
    }
    return awards;
  }

  step(dt) {
    if (this.paused) return;
    this.clock += dt;
    const fx = this.fx;
    fx.updateCamera(dt);
    fx.updateReactions(dt, this.clock);
    if (fx.tickHitStop(dt)) return;
    fx.update(dt);
    if (this.phase === "match_end") {
      fx.confetti(COLORS.map(color => color.primary), 58, dt);
      return;
    }
    if (this.phase === "round_end") {
      this.timer -= dt;
      if (this.timer > 0) return;
      if (this.overtime || Math.max(...this.score) >= this.target) return this.finish();
      this.phase = "countdown";
      this.timer = 1;
      this.resetField();
      this.audio.play("tick");
      this.sync();
      return;
    }
    if (this.phase === "countdown") {
      const previous = Math.ceil(this.timer);
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = "playing";
        this.timer = 0;
        this.audio.play("go");
        fx.callout(FIELD.cx, 252, "GO!", "#fff052", 1.8, 0.7);
        this.sync();
      } else if (Math.ceil(this.timer) !== previous) this.audio.play("tick");
      return;
    }
    if (!this.swimmers.length) return;
    if (this.mode === 2 && this.phase !== "lobby") {
      const elapsed = MODES[this.mode].time - this.seconds;
      this.nest.x = FIELD.cx + Math.sin(elapsed * 0.56) * 82;
      this.nest.y = FIELD.cy + Math.sin(elapsed * 0.83) * 132;
    }
    for (const player of this.swimmers) {
      if (player.isBot || !player.connected) think(this, player, dt);
    }
    advancePlay(this, dt);
    if (this.phase !== "playing") return;
    if (this.mode === 1 && this.items[0].owner) {
      const player = this.items[0].owner;
      player.possession += dt;
      if (player.possession >= this.target) return this.finish();
    }
    if (this.mode === 2 && this.saved >= this.target) return this.finish();
    const before = Math.ceil(this.seconds);
    this.seconds = Math.max(0, this.seconds - dt);
    this.audio.finale = this.seconds <= 15;
    if (before <= 5 && Math.ceil(this.seconds) !== before) this.audio.play("alert");
    if (this.seconds > 0) return;
    if (this.mode !== 0 || this.score[0] !== this.score[1]) return this.finish();
    if (!this.overtime) {
      this.overtime = true;
      fx.callout(FIELD.cx, 240, "GOLDEN GOAL!", "#ffed70", 1.4, 1.5);
      this.audio.play("go");
    }
  }
}