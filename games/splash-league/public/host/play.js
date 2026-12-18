import { clamp } from "/shared/math.js";
import { CHARGE_TIME, COLORS, DASH_TIME, SHIELD_TIME } from "../shared/constants.js";
import { applyWater, BALL_RADIUS, bounceBuoy, RADIUS } from "./levels.js";

export const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);
export const pigment = player => COLORS[player.color].primary;
export const rivals = (game, first, second) => first !== second &&
  (game.mode === 1 || (game.mode === 0 && first.team !== second.team));

export function inputFor(player, input) {
  const horizontal = Number.isFinite(input.x) ? clamp(input.x, -1, 1) : 0;
  const vertical = Number.isFinite(input.y) ? clamp(input.y, -1, 1) : 0;
  const scale = Math.max(1, Math.hypot(horizontal, vertical));
  player.wantDash ||= !!input.dash && !player.input?.dash;
  player.wantAction ||= !!input.action && !player.input?.action;
  player.input = { x: horizontal / scale, y: vertical / scale, dash: !!input.dash, action: !!input.action };
}

export function positionPlayer(player, x, y) {
  Object.assign(player, {
    x, y, vx: 0, vy: 0, dx: player.team ? -1 : 1, dy: 0, item: null,
    dash: 0, dashCd: 0, stun: 0, guard: 0, shield: 0, shieldCd: 0, grab: 0, grabCd: 0,
    charge: 0, charging: false, held: 0, think: 0, wantAction: false, wantDash: false,
    input: { x: 0, y: 0, action: false, dash: false },
  });
}

export function makeItem(x, y) {
  return { x, y, vx: 0, vy: 0, angle: 0, owner: null, last: null, free: 0, banks: 0, power: 0 };
}

export function aim(game, player) {
  const { left, right, cy } = game.field;
  const target = game.mode === 2 ? game.nest : { x: player.team ? left : right, y: cy };
  const angle = Math.atan2(target.y - player.y, target.x - player.x);
  if (player.charge * CHARGE_TIME < 0.18 || Math.hypot(player.input.x, player.input.y) < 0.2) return angle;
  const manual = Math.atan2(player.dy, player.dx);
  const delta = Math.atan2(Math.sin(manual - angle), Math.cos(manual - angle));
  return Math.abs(delta) < 0.26 ? angle + delta * 0.25 : manual;
}

function collect(game, player, item) {
  const { last } = item;
  player.assist = null;
  if (last && last !== player && game.mode === 0) {
    if (last.team === player.team) {
      player.assist = last;
      last.passes++;
      game.fx.callout(player.x, player.y - 60, "PASS!", "#ffffff", 0.8);
    } else if (item.power > 0.38) {
      player.blocks++;
      game.fx.callout(player.x, player.y - 60, "BLOCK!", "#ffdf53", 0.85);
    }
  }
  player.item = item;
  player.held = 0;
  player.guard = 0.28;
  player.charge = 0;
  player.grab = 0;
  player.catches++;
  item.owner = player;
  item.last = null;
  item.vx = item.vy = item.power = 0;
  game.fx.shockwave(player.x, player.y, "#ffffff", 60, 0.26);
  game.audio.play("catch");
}

function throwItem(game, player) {
  const item = player.item;
  const angle = aim(game, player);
  const speed = 565 + 565 * player.charge;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  Object.assign(item, {
    x: player.x + dx * 37, y: player.y + dy * 37, vx: dx * speed, vy: dy * speed,
    owner: null, last: player, power: player.charge, banks: 0, free: 0,
  });
  game.fx.burst(item.x, item.y, "#ffffff", 9, 195, 0.32, { rectChance: 0 });
  if (item.power > 0.94) {
    game.fx.shake(3);
    game.fx.shockwave(item.x, item.y, "#ffeb60", 80, 0.3);
  }
  player.vx -= dx * 165 * player.charge;
  player.vy -= dy * 165 * player.charge;
  player.item = null;
  player.charging = false;
  player.charge = 0;
  game.audio.play("throw", item.power);
}

function movePlayer(game, player, dt) {
  const { input } = player;
  for (const timer of ["dash", "dashCd", "guard", "stun", "grab", "grabCd", "shield", "shieldCd"]) {
    player[timer] = Math.max(0, player[timer] - dt);
  }
  if (player.item) player.held += dt;
  if (!player.stun) {
    const length = Math.hypot(input.x, input.y);
    if (length > 0.15 && !player.dash) {
      player.dx = input.x / length;
      player.dy = input.y / length;
    }
    if (player.wantDash && !player.dashCd) {
      player.dash = 0.18;
      player.dashCd = DASH_TIME;
      player.boosts++;
      const speed = player.item ? 575 : 820;
      player.vx = player.dx * speed;
      player.vy = player.dy * speed;
      game.fx.burst(player.x, player.y, "#eaffff", 12, 180, 0.32, { rectChance: 0 });
      game.audio.play("dash");
    }
    if (player.wantAction) {
      if (!player.item && !player.grabCd) {
        player.grab = 0.2;
        player.grabCd = 0.68;
        game.fx.shockwave(player.x, player.y, "#ffffff", 104, 0.25);
        game.audio.play("scoop");
      } else if (player.item && game.mode === 1 && !player.shieldCd) {
        player.shield = 0.62;
        player.shieldCd = SHIELD_TIME;
        game.fx.shockwave(player.x, player.y, "#ffed6b", 72, 0.3);
        game.audio.play("shield");
      } else if (player.item && game.mode !== 1) {
        player.charging = true;
      }
    }
    if (player.charging) {
      player.charge = Math.min(1, player.charge + dt / CHARGE_TIME);
      if (!input.action) throwItem(game, player);
    }
  }
  player.wantDash = player.wantAction = false;
  if (!player.dash && !player.stun) {
    const speed = player.charging ? 115 : player.item ? 212 : 294;
    const response = 1 - Math.exp(-11 * dt);
    player.vx += (input.x * speed - player.vx) * response;
    player.vy += (input.y * speed - player.vy) * response;
  }
  applyWater(player, game.activePool, dt, false);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.travel += Math.hypot(player.vx, player.vy) * dt;
}

function bump(game, first, second) {
  const gap = distance(first, second);
  if (gap > RADIUS * 2) return;
  const nx = gap ? (second.x - first.x) / gap : 1;
  const ny = gap ? (second.y - first.y) / gap : 0;
  const shift = (RADIUS * 2 - gap) / 2;
  first.x -= nx * shift;
  first.y -= ny * shift;
  second.x += nx * shift;
  second.y += ny * shift;
  const closing = (first.vx - second.vx) * nx + (first.vy - second.vy) * ny;
  if (closing <= 0) return;
  const kick = closing * 0.69;
  first.vx -= nx * kick;
  first.vy -= ny * kick;
  second.vx += nx * kick;
  second.vy += ny * kick;
  if (!rivals(game, first, second)) return;
  const runner = first.item ? first : second;
  const chaser = first.item ? second : first;
  if (!runner.item || runner.guard || !chaser.dash) return;
  chaser.dash = 0;
  if (runner.shield) {
    chaser.stun = 0.22;
    runner.blocks++;
    game.fx.callout(runner.x, runner.y - 60, "BUBBLE!", "#ffef79");
    game.audio.play("bounce");
  } else {
    collect(game, chaser, runner.item);
    chaser.steals++;
    runner.stun = 0.18;
    runner.dash = runner.charge = 0;
    runner.item = runner.assist = null;
    runner.charging = false;
    game.fx.callout(chaser.x, chaser.y - 60, "STEAL!", "#ffed66");
    game.audio.play("steal");
  }
  game.fx.burst(runner.x, runner.y, "#ffffff", 16, 240, 0.39, { rectChance: 0 });
  game.fx.freeze(0.035);
  game.fx.shake(4);
}

function bound(game, body, radius) {
  const { left, right, top, bottom } = game.field;
  const x = clamp(body.x, left + radius, right - radius);
  const y = clamp(body.y, top + radius, bottom - radius);
  const speed = Math.hypot(body.vx, body.vy);
  const hit = body.x !== x || body.y !== y;
  if (x !== body.x) body.vx *= -0.89;
  if (y !== body.y) body.vy *= -0.89;
  body.x = x;
  body.y = y;
  const bumper = game.activePool === 1 && bounceBuoy(body, radius);
  if (!hit && !bumper) return;
  if (bumper || speed > 390) {
    game.fx.shockwave(body.x, body.y, "#ffffff", 48, 0.22);
    game.audio.play("bounce");
  }
  if (radius === BALL_RADIUS) body.banks++;
  else if (bumper || body.dash) {
    body.dash = 0;
    body.stun = 0.09;
  }
}

function moveItem(game, item, dt) {
  if (item.owner) {
    const player = item.owner;
    const direction = player.charging ? aim(game, player) : Math.atan2(player.dy, player.dx);
    item.x = player.x + Math.cos(direction) * 38;
    item.y = player.y + Math.sin(direction) * 38;
  } else {
    item.free += dt;
    applyWater(item, game.activePool, dt, true);
    const drag = Math.exp(-(game.mode === 2 && !item.last ? 0.29 : 0.79) * dt);
    item.vx *= drag;
    item.vy *= drag;
    item.x += item.vx * dt;
    item.y += item.vy * dt;
    item.angle += item.vx * dt / 48;
    const { left, right, cy, goal } = game.field;
    if (game.mode === 0 && item.last && Math.abs(item.y - cy) < goal &&
        (item.x < left + BALL_RADIUS || item.x > right - BALL_RADIUS)) {
      game.goal(item.x < left + BALL_RADIUS ? 1 : 0, item);
      return;
    }
    bound(game, item, BALL_RADIUS);
    let nearest = null;
    let best = Infinity;
    for (const player of game.swimmers) {
      if (player.item || player.stun || (item.last === player && item.free < 0.32)) continue;
      const gap = distance(item, player);
      const fast = Math.hypot(item.vx, item.vy) > 690;
      const reach = player.grab ? (fast ? 71 : 104) : (fast ? 32 : 47);
      if (gap < reach && gap < best) {
        best = gap;
        nearest = player;
      }
    }
    if (nearest) collect(game, nearest, item);
  }
  if (game.mode === 2 && distance(item, game.nest) < 59 && (item.owner || item.last)) {
    game.rescue(item, item.owner || item.last);
  }
}

export function advancePlay(game, dt) {
  const { swimmers } = game;
  for (const player of swimmers) movePlayer(game, player, dt);
  for (let index = 0; index < swimmers.length; index++) {
    const player = swimmers[index];
    for (let next = index + 1; next < swimmers.length; next++) bump(game, player, swimmers[next]);
    bound(game, player, RADIUS);
  }
  for (const item of game.items) moveItem(game, item, dt);
}