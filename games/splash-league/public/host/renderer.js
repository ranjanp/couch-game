import { clamp } from "/shared/math.js";
import { ball, crown, duck, swimmer } from "../shared/art.js";
import { DASH_TIME, MODES, TEAMS } from "../shared/constants.js";
import { WARMUP } from "./levels.js";
import { aim, pigment } from "./play.js";
import { backdrop, box, drawFeatures, glints, goals, lifeRing, oval } from "./pool.js";

const ink = "#0b3149";
const gold = "#ffde34";
const tau = Math.PI * 2;
const images = new Map();

function sprite(key, art) {
  if (!images.has(key)) {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art())}`;
    images.set(key, image);
  }
  return images.get(key);
}

const beachBall = sprite("ball", () => ball);
const goldCrown = sprite("crown", () => crown);
const duckling = sprite("duck", () => duck);
const float = (look, color) => sprite(`${look}-${color}`, () => swimmer(look, color));

function stamp(ctx, image, x, y, size, angle = 0, mirror = false) {
  if (!image.naturalWidth) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (mirror) ctx.scale(-1, 1);
  ctx.drawImage(image, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function label(ctx, value, x, y, size, color = "white", stroke = 0, limit = 800) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${size}px "Ubuntu", "Trebuchet MS", sans-serif`;
  if (stroke) {
    ctx.lineWidth = stroke;
    ctx.strokeStyle = ink;
    ctx.strokeText(value, x, y, limit);
  }
  ctx.fillStyle = color;
  ctx.fillText(value, x, y, limit);
}

function mascot(ctx, look, color, x, y, size, clock, direction) {
  const bob = Math.sin(clock * 2.3) * 5;
  oval(ctx, x, y + 75, size * 0.46, size * 0.115, "#075b8059");
  ctx.save();
  ctx.translate(x, y + 61 + bob);
  ctx.scale(direction * size / 220, size / 220);
  for (let index = 0; index < 3; index++) {
    const age = (clock * 0.52 + index / 3) % 1;
    ctx.globalAlpha = (1 - age) * 0.8;
    oval(ctx, 0, 11, 97 + age * 54, 20 + age * 23, null, "#eaffff", 5 - age * 3);
  }
  ctx.globalAlpha = 1;
  const wave = new Path2D("M-72 9Q-93 12 -112 4Q-160 -19 -123 -19C-176 -72 -131 -76 -108 -39Q-124 -100 -86 -67L-58 -18Z");
  ctx.fillStyle = "#9df4ff";
  ctx.strokeStyle = "#f7fff7";
  ctx.lineWidth = 6;
  ctx.fill(wave);
  ctx.stroke(wave);
  oval(ctx, -142, -88 - bob, 7, 10, "#fff");
  oval(ctx, -163, -52 + bob, 5, 5, "#fff");
  oval(ctx, 108, 4 - bob, 9, 4, "#fff");
  ctx.restore();
  stamp(ctx, float(look, color), x, y + bob, size, direction * (0.1 + Math.sin(clock * 1.8) * 0.048));
}

function attract(ctx, time, mode) {
  mascot(ctx, 0, 0, 228 + Math.sin(time) * 9, 433, 244, time, 1);
  mascot(ctx, 1, 1, 580 + Math.cos(time) * 9, 451, 225, time + 2.4, -1);
  const x = 408 + Math.sin(time * 1.35) * 36;
  const rise = Math.cos(time * 2.7);
  oval(ctx, x, 499, 46 - rise * 8, 9, "#0562814a");
  oval(ctx, x, 499, 54 - rise * 10, 14, null, "#ffffff99", 3);
  stamp(ctx, mode === 2 ? duckling : beachBall, x, 413 - rise * 24, 106, mode === 2 ? rise * 0.1 : time * 0.52);
  if (mode === 1) stamp(ctx, goldCrown, x + 13, 354 - rise * 24, 64, 0.18);
}

function drawAim(ctx, game, player) {
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(aim(game, player));
  const length = 102 + player.charge * 132;
  const color = player.charge > 0.95 ? gold : "#ffffff";
  for (let point = 68; point < length - 14; point += 17) {
    oval(ctx, point, 0, 4, 4, color, ink, 1.5);
  }
  ctx.beginPath();
  ctx.moveTo(length, 0);
  ctx.lineTo(length - 21, -13);
  ctx.lineTo(length - 17, 0);
  ctx.lineTo(length - 21, 13);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function swimmerWake(ctx, player, clock) {
  const { x, y, vx, vy } = player;
  const speed = Math.min(1, Math.hypot(vx, vy) / 400);
  if (speed > 0.1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(vy, vx));
    for (let index = 0; index < 6; index++) {
      const progress = (clock * 2.1 + index / 6) % 1;
      const length = player.dash ? 155 : 70;
      ctx.globalAlpha = (1 - progress) * speed;
      const wake = 19 + progress * 17;
      oval(ctx, -22 - progress * length, wake, 13, 4, "#fff");
      oval(ctx, -22 - progress * length, -wake, 13, 4, "#fff");
    }
    ctx.restore();
  }
  oval(ctx, x, y + 8, 35, 18, "#06365566");
  oval(ctx, x, y + 8, 39, 19, null, "#e7ffffaf", 2.5);
  if (player.grab || player.shield) {
    const radius = player.shield ? 54 : 76;
    oval(ctx, x, y, radius, radius, "#edffff42", player.shield ? gold : "#ffffffcc", 4);
  }
}

function drawPlayer(ctx, player, game) {
  const { x, y, look, color } = player;
  const bob = Math.sin(game.clock * 4 + player.slot * 1.25) * 1.6;
  const tilt = player.stun ? Math.sin(game.clock * 40) * 0.23 : player.vx * 0.00035;
  stamp(ctx, float(look, color), x, y - 10 + bob, 76, tilt);
  if (player.dashCd) {
    box(ctx, x - 22, y + 23, 44, 6, 3, ink);
    box(ctx, x - 21, y + 24, 42 * (1 - player.dashCd / DASH_TIME), 4, 2, "#ffffff");
  }
  if ((player.input.x || player.input.y) && !player.charging) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(player.dy, player.dx));
    ctx.beginPath();
    ctx.moveTo(43, -6);
    ctx.lineTo(52, 0);
    ctx.lineTo(43, 6);
    ctx.closePath();
    ctx.fillStyle = player.item ? gold : "white";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.restore();
  }
}

function drawNames(ctx, game) {
  const taken = [];
  for (const player of game.swimmers) {
    const { field } = game;
    const score = game.mode === 1 ? ` ${Math.floor(player.possession)}s` : "";
    const name = player.name + score;
    const width = clamp(25 + name.length * 10, 70, 134);
    const x = clamp(player.x, field.left + 28, field.right - 28);
    const top = player.y - 61;
    const below = player.y + 50;
    let y = clamp(top, field.top, field.bottom);
    for (const candidate of [top, below, top - 29, below + 29]) {
      if (candidate < field.top - 8 || candidate > field.bottom + 9) continue;
      if (game.items.some(item => Math.abs(item.x - x) < width / 2 + 19 && Math.abs(item.y - candidate) < 33)) continue;
      if (taken.some(tag => Math.abs(tag.x - x) < (width + tag.width) / 2 && Math.abs(tag.y - candidate) < 29)) continue;
        if (game.swimmers.some(other => other !== player && Math.abs(other.x - x) < width / 2 + 30 &&
          candidate > other.y - 54 && candidate < other.y + 39)) continue;
      y = candidate;
      break;
    }
    taken.push({ x, y, width });
    const color = !game.mode ? TEAMS[player.team].ink : ink;
    box(ctx, x - width / 2, y - 12, width, 24, 9, color, player.item ? gold : "#ffffffd4", player.item ? 3 : 1.6);
    if (game.mode) oval(ctx, x - width / 2 + 9, y, 4, 4, pigment(player));
    label(ctx, name, x + (game.mode ? 4 : 0), y + 0.5, 15.5, "white", 0, width - 17);
  }
}

function drawNest(ctx, game) {
  const { x, y } = game.nest;
  const pulse = Math.sin(game.clock * 5);
  oval(ctx, x, y, 55, 55, "#08715e", "#ffffff", 4);
  lifeRing(ctx, x, y, 66, "#55ef8a", game.clock);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#fffdee";
  ctx.fill(new Path2D("M-25 -3L0 -24L25 -3L20 3L17 0V18H6V2H-6V18H-17V0L-20 3Z"));
  for (let index = 0; index < 4; index++) {
    ctx.rotate(Math.PI / 2);
    const edge = 76 + pulse * 4;
    ctx.beginPath();
    ctx.moveTo(edge + 10, -10);
    ctx.lineTo(edge, 0);
    ctx.lineTo(edge + 10, 10);
    ctx.strokeStyle = "#fffde9";
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawObjects(ctx, game) {
  for (const item of game.items) {
    const { x, y, vx, vy } = item;
    const speed = Math.hypot(vx, vy);
    const rescue = game.mode === 2;
    const keep = game.mode === 1;
    const size = rescue ? 48 : 47;
    if (speed > 190) {
      for (let index = 6; index > 0; index--) {
        const radius = (7 - index) * 3;
        oval(ctx, x - vx * 0.017 * index, y - vy * 0.017 * index, radius, radius, item.power > 0.8 ? "#ffe637ac" : "#ffffff9c");
      }
    }
    oval(ctx, x, y + 14, 21, 11, "#07466a5e");
    if (keep || item.owner) oval(ctx, x, y, 26, 26, "#fff2827d", gold, 3);
    if (rescue) stamp(ctx, duckling, x, y, size, Math.sin(game.clock * 4 + x) * 0.07, vx < 0);
    else stamp(ctx, beachBall, x, y, size, item.angle);
    if (keep) stamp(ctx, goldCrown, x + 7, y - 25, 34, 0.2);
  }
}

function drawHud(ctx, game) {
  const seconds = Math.ceil(game.seconds);
  const clock = game.overtime ? "OT" : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const timeColor = seconds <= 15 ? "#ffbd52" : "white";
  box(ctx, 410, 9, 460, 59, 24, ink);
  if (!game.mode) {
    for (const [side, team] of TEAMS.entries()) {
      const sign = side ? 1 : -1;
      box(ctx, side ? 708 : 416, 15, 156, 47, 18, team.ink);
      label(ctx, team.name.toUpperCase(), 640 + sign * 168, 39, 21);
      label(ctx, game.score[side], 640 + sign * 95, 38, 38);
    }
    label(ctx, clock, 640, 38, 32, timeColor);
  } else {
    const rescue = game.mode === 2;
    stamp(ctx, rescue ? duckling : goldCrown, 449, 37, 42);
    const lead = Math.floor(Math.max(...game.swimmers.map(player => player.possession)));
    label(ctx, MODES[game.mode].name, 543, 39, 22);
    label(ctx, rescue ? `${game.saved} / ${game.target}` : `${lead} / 20s`, 675, 39, 24, gold);
    label(ctx, clock, 804, 39, 31, timeColor);
  }
  if (game.phase === "countdown") {
    const size = 94 + (game.timer % 1) * 24;
    label(ctx, Math.ceil(game.timer), 640, 341, size, gold, 14);
    label(ctx, MODES[game.mode].goal, 640, 437, 32, "white", 8);
  } else if (game.phase === "round_end") {
    const team = TEAMS[game.scored];
    label(ctx, game.banner, 640, 330, 71, "#fff", 14);
    box(ctx, 519, 391, 242, 63, 19, team.ink, ink, 5);
    label(ctx, `${team.name} +1`, 640, 423, 35);
  }
}

export class PoolRenderer {
  constructor(canvas, lobbyArea) {
    this.canvas = canvas;
    this.lobbyArea = lobbyArea;
    this.ctx = canvas.getContext("2d");
    this.background = document.createElement("canvas");
    const observer = new ResizeObserver(() => { this.cacheKey = null; });
    observer.observe(canvas);
    observer.observe(lobbyArea);
  }

  layout(game) {
    const rect = this.canvas.getBoundingClientRect();
    const lobby = game.phase === "lobby";
    const area = lobby ? this.lobbyArea.getBoundingClientRect() : rect;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = this.canvas.width = this.background.width = Math.round(rect.width * ratio);
    const height = this.canvas.height = this.background.height = Math.round(rect.height * ratio);
    const scale = lobby ? area.width * ratio / 800 : Math.min(width / 1280, height / 720);
    const x = lobby ? (area.left - rect.left) * ratio : (width - 1280 * scale) / 2;
    const y = lobby ? (area.top - rect.top) * ratio : (height - 720 * scale) / 2;
    this.origin = { x, y, scale };
    this.extent = { left: -x / scale, top: -y / scale, right: (width - x) / scale, bottom: (height - y) / scale };
    backdrop(this.background, game, this.origin);
  }

  draw(game) {
    const lobby = game.phase === "lobby";
    const key = `${lobby}-${game.pool}-${game.mode}`;
    if (this.cacheKey !== key) {
      this.layout(game);
      this.cacheKey = key;
    }
    const ctx = this.ctx;
    const { x, y, scale } = this.origin;
    ctx.drawImage(this.background, 0, 0);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, x, y);
    ctx.lineJoin = ctx.lineCap = "round";
    glints(ctx, game.clock, lobby, this.extent);
    if (lobby && !game.swimmers.length) {
      attract(ctx, game.clock, game.mode);
    } else {
      ctx.save();
      const shake = game.fx.camShake;
      if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      if (lobby && game.mode === 0) goals(ctx, WARMUP, true);
      drawFeatures(ctx, game);
      if (game.mode === 2) drawNest(ctx, game);
      for (const player of game.swimmers) swimmerWake(ctx, player, game.clock);
      for (const player of game.swimmers) if (player.charging) drawAim(ctx, game, player);
      for (const player of game.swimmers) drawPlayer(ctx, player, game);
      drawNames(ctx, game);
      drawObjects(ctx, game);
      game.fx.drawWorldFx(ctx);
      ctx.restore();
      if (!lobby) drawHud(ctx, game);
    }
    game.fx.drawScreenFx(ctx);
    ctx.restore();
  }
}