import { clamp } from "/shared/math.js";
import { BUMPERS, RADIUS } from "./levels.js";
import { distance, inputFor, rivals } from "./play.js";

function intercept(player, target, field) {
  const lead = clamp(distance(player, target) / 860, 0.08, 0.41);
  return {
    x: clamp(target.x + target.vx * lead, field.left + RADIUS, field.right - RADIUS),
    y: clamp(target.y + target.vy * lead, field.top + RADIUS, field.bottom - RADIUS),
  };
}

function openWater(game, player) {
  const { left, right, top, bottom } = game.field;
  let best = -Infinity;
  let target = game.field;
  for (let index = 0; index < 12; index++) {
    const angle = index * Math.PI / 6;
    const point = {
      x: clamp(player.x + Math.cos(angle) * 165, left + 48, right - 48),
      y: clamp(player.y + Math.sin(angle) * 165, top + 48, bottom - 48),
    };
    let safety = 640;
    for (const rival of game.swimmers) {
      if (rival !== player) safety = Math.min(safety, distance(point, intercept(player, rival, game.field)));
    }
    safety += distance(player, point) * 0.4;
    if (safety > best) {
      best = safety;
      target = point;
    }
  }
  return target;
}

function findDuck(game, player) {
  let best = Infinity;
  let target = game.nest;
  for (const item of game.items) {
    if (item.owner || (item.last && item.free < 0.7)) continue;
    const gap = distance(player, item);
    const contested = game.swimmers.some(other => !other.item && distance(other, item) + 20 < gap);
    const cost = gap + (contested ? 340 : 0);
    if (cost < best) {
      best = cost;
      target = intercept(player, item, game.field);
    }
  }
  return target;
}

function detour(player, target) {
  const gap = distance(player, target) || 1;
  const dx = (target.x - player.x) / gap, dy = (target.y - player.y) / gap;
  for (const bumper of BUMPERS) {
    const relativeX = bumper.x - player.x, relativeY = bumper.y - player.y;
    const ahead = relativeX * dx + relativeY * dy;
    const offset = relativeX * dy - relativeY * dx;
    if (ahead < 0 || ahead > Math.min(178, gap) || Math.abs(offset) > 79) continue;
    const turn = (offset >= 0 ? 1 : -1) * 96;
    return { x: bumper.x - dy * turn, y: bumper.y + dx * turn };
  }
  return target;
}

export function think(game, player, dt) {
  player.think -= dt;
  if (player.think > 0) return;
  player.think = 0.095 + Math.random() * 0.055;
  const { field, swimmers, mode } = game;
  const item = game.items[0];
  const carrier = item?.owner;
  const goal = { x: player.team ? field.left : field.right, y: field.cy };
  let target, dash = false, action = false;
  if (mode === 2) {
    target = player.item ? game.nest : findDuck(game, player);
    const gap = distance(player, target);
    action = player.item ? gap < 230 && player.held > 0.22 : gap < 92;
    dash = gap > 275;
  } else if (player.item) {
    const underPressure = swimmers.some(other => rivals(game, player, other) && distance(player, other) < 156);
    if (mode === 1) {
      target = openWater(game, player);
      action = !player.shieldCd && underPressure;
      dash = underPressure && player.shieldCd > 0 && !player.shield;
    } else {
      const gap = distance(player, goal);
      const lane = player.slot % 4 < 2 ? -1 : 1;
      target = { x: goal.x, y: goal.y + lane * 82 };
      const teammate = swimmers.find(other => other.team === player.team && distance(other, goal) < gap - 130);
      if (gap > 480 && teammate && (underPressure || player.charging)) {
        target = intercept(player, teammate, field);
        action = player.charge < 0.44;
      } else if (player.charging || gap < 438 || (underPressure && gap < 640)) {
        action = player.charge < (underPressure ? 0.23 : 0.58);
      } else if (underPressure) dash = true;
    }
  } else if (item) {
    const focus = carrier || item;
    const teammates = swimmers.filter(other => other.team === player.team && other !== player);
    const gap = distance(player, focus);
    const cover = mode === 0 && teammates.some(other => distance(other, focus) < gap - 68);
    if (mode === 0 && carrier?.team === player.team) {
      target = { x: goal.x + (player.team ? 1 : -1) * 205, y: field.cy + (carrier.y > field.cy ? -138 : 138) };
    } else if (cover && gap > 230) {
      const home = player.team ? field.right : field.left;
      target = { x: home + (focus.x - home) * 0.36, y: field.cy + (focus.y - field.cy) * 0.54 };
    } else {
      target = intercept(player, focus, field);
      dash = carrier ? gap < 191 && !carrier.shield && !carrier.guard : gap > 305;
      action = !carrier && (gap < 90 || distance(player, target) < 75);
    }
  } else return;
  if (game.activePool === 1 && !player.charging) target = detour(player, target);
  const scale = Math.max(distance(player, target), 42);
  inputFor(player, {
    x: (target.x - player.x) / scale, y: (target.y - player.y) / scale,
    action: action && (player.item || !player.grabCd), dash: dash && !player.dashCd,
  });
}